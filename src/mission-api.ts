import { HomeAssistant, CardConfig, DaySummary, MissionRecord, HazardRecord, HouseholdSummary, MissionExplain, MissionPath, MissionMapResult } from './types.js';

/** v3.3 (M7): the header every Roomba+ REST answer carries since
 *  integration 4.6 (api_views.py `API_VERSION_HEADER`). */
export const API_VERSION_HEADER = 'X-Roomba-Plus-Api-Version';

/** The REST API version the integration last answered with, or undefined:
 *  no answer yet, or only answers without the header — an integration
 *  before 4.6, or an error that did not come from the integration (a proxy,
 *  Home Assistant's own 401). Those leave a version already seen as it is.
 *  One integration per Home Assistant, so one value for every card. */
let seenApiVersion: number | undefined;

export function apiVersionSeen(): number | undefined {
  return seenApiVersion;
}

/** Test hook. */
export function _resetApiVersionSeen(): void {
  seenApiVersion = undefined;
}

function noteApiVersion(resp: Response): void {
  const raw = resp.headers?.get?.(API_VERSION_HEADER);
  const v = raw != null ? Number.parseInt(raw, 10) : NaN;
  if (Number.isFinite(v)) seenApiVersion = v;
}

export class MissionApiClient {
  private entryId: string | null = null;
  /** The vacuum entity ID this client resolves against (F3: may differ from config.entity) */
  private readonly entityId: string;

  /**
   * @param entityId  Explicit vacuum entity ID to resolve entry_id for.
   *                  Defaults to config.entity for single-robot backward compat.
   */
  constructor(private hass: HomeAssistant, config: CardConfig, entityId?: string) {
    this.entityId = entityId ?? config.entity;
  }

  /** v3.1 (B3): a history load can be cancelled (robot switch, time-out).
   *  Every request goes through here, so each answer tells its API version. */
  private async get(url: string, signal?: AbortSignal): Promise<Response> {
    const resp = await (signal ? this.hass.fetchWithAuth(url, { signal }) : this.hass.fetchWithAuth(url));
    noteApiVersion(resp);
    return resp;
  }

  /** Update the hass reference without discarding cached entryId */
  updateHass(hass: HomeAssistant): void {
    this.hass = hass;
  }

  /** Fetch format=summary — used for heatmap calendar and history zone */
  async fetchSummary(days: number, signal?: AbortSignal): Promise<DaySummary[]> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/mission_history?format=summary&days=${days}`;
    const resp = await this.get(url, signal);
    if (!resp.ok) throw new Error(`${resp.status}`);
    return resp.json();
  }

  /**
   * F4: Fetch format=records — per-mission detail with cloud fields.
   * Returns empty array (not throws) when endpoint unavailable.
   */
  async fetchRecords(days: number, signal?: AbortSignal): Promise<MissionRecord[]> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/mission_history?format=records&days=${days}`;
    const resp = await this.get(url, signal);
    if (!resp.ok) return [];
    return resp.json();
  }

  /**
   * v2.2.0 F1: Fetch the plain-language anomaly explanation for one mission
   * (integration ≥ 3.2.0 ANOMALY-EXPLAIN). Returns null on any non-OK
   * response — 404 covers both "endpoint doesn't exist yet" (≤ 3.1.x) and
   * "mission not found"; the card renders the same graceful fallback for
   * both rather than distinguishing cases it can't act on differently.
   */
  async fetchExplain(missionId: string): Promise<MissionExplain | null> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/mission/${encodeURIComponent(missionId)}/explain`;
    const resp = await this.get(url);
    if (!resp.ok) return null;
    return resp.json();
  }

  /**
   * v2.2.0 F4: Fetch the room-granular path timeline for one mission
   * (integration ≥ 3.2.0 MISSION-REPLAY). Keyed by nMssn, not record id.
   * Returns null on any non-OK response.
   */
  async fetchPath(nMssn: number): Promise<MissionPath | null> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/mission/${nMssn}/path`;
    const resp = await this.get(url);
    if (!resp.ok) return null;
    return resp.json();
  }

  /**
   * v2.3.0 MISSION-MAP: fetch per-mission coverage data (integration ≥ 3.3.0
   * MISSION-MAP). Three-way result, unlike fetchExplain/fetchPath's
   * null-on-any-non-OK: the integration's 404 ("no coverage layer for this
   * mission" — known-open lewis/i-series case) is a real, calm answer and
   * must read differently from a 409 (map/mission mismatch — integration
   * refuses to serve the wrong map) or 502 (cloud transport failure). Both
   * 409 and 502, and any other non-OK/parse failure, collapse to 'error' —
   * the card has nothing more specific to say about either to the user.
   */
  async fetchMissionMap(recordId: string): Promise<MissionMapResult> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/missions/${encodeURIComponent(recordId)}/map.json`;
    let resp: Response;
    try {
      resp = await this.get(url);
    } catch {
      return { status: 'error' };
    }
    if (resp.status === 404) return { status: 'absent' };
    if (!resp.ok) return { status: 'error' };
    try {
      const data = await resp.json();
      return { status: 'ok', data };
    } catch {
      return { status: 'error' };
    }
  }

  /** v2.1.0 A5: public accessor for the resolved config_entry_id, used by the   *  card to filter roomba_plus_mission_completed events to this robot. */
  async getEntryId(): Promise<string> {
    return this.resolveEntryId();
  }

  private async resolveEntryId(): Promise<string> {
    if (this.entryId) return this.entryId;
    const result = await this.hass.callWS({
      type: 'config/entity_registry/get',
      entity_id: this.entityId,
    }) as { config_entry_id: string };
    this.entryId = result.config_entry_id;
    return this.entryId;
  }

  /**
   * Fetch hazard pins for the active robot (integration ≥ v2.2.0).
   * Returns [] on any non-200 response — graceful degradation for older
   * integrations (pre-v2.2 returns 400 for unknown format), network errors,
   * or robots with no GridStore data yet accumulated.
   */
  async fetchHazards(signal?: AbortSignal): Promise<HazardRecord[]> {
    const entryId = await this.resolveEntryId();
    const url = `/api/roomba_plus/${entryId}/mission_history?format=hazards`;
    const resp = await this.get(url, signal);
    if (!resp.ok) return [];
    return resp.json();
  }

  /**
   * Fetch household summary — global endpoint, no entry_id (integration ≥ v2.3 F10b).
   * Returns null on non-200: graceful degradation for single-robot installs,
   * integration < v2.3, or network errors.
   */
  async fetchHousehold(days: number, signal?: AbortSignal): Promise<HouseholdSummary | null> {
    const url = `/api/roomba_plus/household?days=${days}`;
    const resp = await this.get(url, signal);
    if (!resp.ok) return null;
    // v3.0.3 (C7): an answer of another shape is no household summary.
    const data = await resp.json() as HouseholdSummary | null;
    return data && typeof data === 'object' && Array.isArray((data as { robots?: unknown }).robots) ? data : null;
  }

  /**
   * v3.4: the robot's plans as data (Roomba+ 4.9, card request I27).
   * `undefined` when the integration has no such endpoint (404: older than
   * 4.9) or has not read the plans yet (503: starting, or Prime before its
   * first read — review P5); the card then falls back to the schedule
   * calendar and asks again on the next change. Throws on any other
   * failure, so the Plan tab can offer a retry.
   */
  async fetchSchedules(signal?: AbortSignal): Promise<unknown | undefined> {
    const entryId = await this.resolveEntryId();
    const resp = await this.get(`/api/roomba_plus/${entryId}/schedules`, signal);
    if (resp.status === 404 || resp.status === 503) return undefined;
    if (!resp.ok) throw new Error(`schedules: HTTP ${resp.status}`);
    return resp.json();
  }

  /** v3.4: a calendar's events between two instants (Home Assistant's own
   *  `/api/calendars/<id>`); the Plan tab's source before Roomba+ 4.9. */
  async fetchCalendarEvents(entityId: string, start: Date, end: Date, signal?: AbortSignal): Promise<unknown[]> {
    const q = `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
    const resp = await this.get(`/api/calendars/${encodeURIComponent(entityId)}?${q}`, signal);
    if (!resp.ok) throw new Error(`calendar: HTTP ${resp.status}`);
    const data = await resp.json() as unknown;
    return Array.isArray(data) ? data : [];
  }
}
