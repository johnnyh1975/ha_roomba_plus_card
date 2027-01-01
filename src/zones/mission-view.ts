/**
 * mission-view.ts — v3.5: one mission, as the last run (top of History) and
 * as a row of a day show it: what came out of it, the rooms with how much of
 * each was covered, then Why? / Route / Map and the technical rest.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { guard } from 'lit-html/directives/guard.js';
import { HomeAssistant, CardConfig, DaySummary, MissionRecord, MissionExplain, MissionPath, MissionMapPayload, RoomCoverage } from '../types.js';
import { robot } from '../registry.js';
import { renderSparkline, normalisedWifiPct, wifiQualityFromHistogram, missionResultText } from '../heatmap.js';
import { renderMissionMapSvg } from '../mission-map.js';
import { capital, pastText, timeText } from '../utils.js';
import { roomIcon } from '../icons.js';
import { t } from '../i18n/index.js';

type Part = TemplateResult | typeof nothing;

/** Where a mission's panel is open: the last run and a day can show the same
 *  mission, and the panel belongs to the button that was tapped. */
export type PanelPlace = 'last' | 'day';
export interface OpenPanels {
  /** v2.2.0 F1 — "Why?". data null while loading; error when the fetch
   *  failed or the endpoint is absent (≤ 3.1.x). */
  explain?: { missionId: string; data: MissionExplain | null; error?: boolean; at?: PanelPlace } | null;
  /** v2.2.0 F4 — the route, same life cycle. */
  replay?: { nMssn: number; data: MissionPath | null; error?: boolean; at?: PanelPlace } | null;
  /** v2.3.0 — where it cleaned. status is undefined while loading; 'absent'
   *  = honest 404 (no map for this mission); 'error' = 409/502/network. */
  map?: { recordId: string; data: MissionMapPayload | null; status?: 'absent' | 'error'; at?: PanelPlace } | null;
}

export interface MissionViewContext {
  hass: HomeAssistant;
  config: CardConfig;
  lang: string;
  useMetric: boolean;
  /** Room name → `mdi:` icon (the zone select's `region_icons`). */
  icons: Record<string, string>;
  panels: OpenPanels;
  /** v3.5 (V2): the left-out rooms can be cleaned now — the robot rests; what
   *  stops or warns (as in the clean dialog), and whether it is being sent.
   *  Null: not now. */
  retry?: RetryState | null;
}

export interface RetryState { block: string | null; warn: string[]; pending: boolean; busy: boolean }

/**
 * Three tiers, not success or failure (v2.0.2): "did it end" and "was it a
 * clean success" are two questions.
 *   success ✓ — completed, stuck_and_resumed (it carried on and finished;
 *               the integration counts it as completed too)
 *   failure ✗ — stuck and never recovered, or never started
 *   caution ⚠ — it ended, with something worth a look (cancelled, error_*,
 *               and results the card does not know)
 */
export type MissionTier = 'success' | 'caution' | 'failure';
export function missionTier(result: string): MissionTier {
  if (result === 'completed' || result === 'stuck_and_resumed') return 'success';
  if (result === 'stuck' || result === 'stuck_and_abandoned' || result === NEVER_STARTED) return 'failure';
  return 'caution';
}
/** A start that waited for a blocking sensor until its time ran out: the
 *  integration records it as a mission of no minutes. */
const NEVER_STARTED = 'blocked_timeout';
const TIER_ICON: Record<MissionTier, string> = { success: '✓', caution: '⚠', failure: '✗' };
const TIER_CLASS: Record<MissionTier, string> = { success: 'rpc-day-ok', caution: 'rpc-day-caution', failure: 'rpc-day-err' };

export function formatArea(sqft: number, useMetric: boolean): string {
  return useMetric ? `${Math.round(sqft * 0.0929)} m²` : `${Math.round(sqft)} ft²`;
}

const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
const minutes = (v: unknown): number | null => { const n = num(v); return n === null ? null : Math.round(n); };

// ── the rooms ────────────────────────────────────────────────────────────

export interface RoomLine { name: string; pct: number | null }

/** The rooms of a mission, each once: in the order given, then those only
 *  the coverage knows. */
export function roomLines(names: string[], coverage: RoomCoverage | null | undefined): RoomLine[] {
  const cov = coverage && typeof coverage === 'object' ? coverage : {};
  return [...new Set([...names, ...Object.keys(cov)])]
    .map(name => ({ name, pct: num(cov[name]) === null ? null : Math.round(cov[name] * 100) }));
}

/** With a share: a bar each. Without any: the names, with arrows where
 *  their order is known. */
export function renderRooms(rooms: RoomLine[], ordered: boolean, c: Pick<MissionViewContext, 'icons'>): Part {
  if (!rooms.length) return nothing;
  if (rooms.every(r => r.pct === null)) {
    return html`<div class="rpc-mission-rooms">${rooms.map((r, i) => html`${i ? html`<span class="rpc-trav-sep">${ordered ? '→' : '·'}</span>` : nothing}<span class="rpc-trav-room">${roomIcon(c.icons[r.name])}${r.name}</span>`)}</div>`;
  }
  return html`<ul class="rpc-room-bars">${rooms.map(r => html`<li>
    <span class="rpc-room-bar-name">${roomIcon(c.icons[r.name])}${r.name}</span>
    ${r.pct === null ? nothing : html`<span class="rpc-room-bar" aria-hidden="true"><span class="rpc-room-bar-fill ${covClass(r.pct)}" style="width:${Math.max(0, Math.min(100, r.pct))}%"></span></span>
    <span class="rpc-room-bar-pct ${covClass(r.pct)}">${r.pct} %</span>`}
  </li>`)}</ul>`;
}

const covClass = (pct: number): string => pct >= 80 ? 'rpc-cov-green' : pct >= 60 ? 'rpc-cov-amber' : 'rpc-cov-red';

// ── Why?, Route, Map ─────────────────────────────────────────────────────

// anomaly_reason machine keys → translation keys (the integration's
// MissionStore._ANOMALY_RECOMMENDATIONS). An unknown key is shown as it is,
// underscores as spaces, so a new reason is never dropped.
const EXPLAIN_REASON_KEYS: Record<string, Parameters<typeof t>[1]> = {
  obstacle_or_blockage: 'history.explainReasonObstacle',
  excessive_recharge:   'history.explainReasonRecharge',
  dirt_spike:           'history.explainReasonDirt',
  incomplete_coverage:  'history.explainReasonIncomplete',
};

export function renderExplainPanel(data: MissionExplain, lang = 'en'): TemplateResult {
  if (!data.is_anomalous) return muted('rpc-explain-panel', t(lang, 'history.explainNothingUnusual'));
  const key = data.anomaly_reason ? EXPLAIN_REASON_KEYS[data.anomaly_reason] : undefined;
  const reason = !data.anomaly_reason ? t(lang, 'history.explainAnomalousMission')
    : key ? t(lang, key) : data.anomaly_reason.replace(/_/g, ' ');
  // v2.5.0 F12: `pick_events` (integration ≥ 4.x) — the counter it reads
  // (bbrun.nPicks) moves around dock contact and was found NOT to mean the
  // robot was lifted, so the integration renamed it and kept `robot_lifted`
  // only as an alias. Say what was measured rather than what was guessed.
  const picks = data.pick_events ?? data.robot_lifted ?? false;
  return html`
    <div class="rpc-explain-panel">
      <div class="rpc-explain-reason">${reason}</div>
      ${picks ? html`<div class="rpc-explain-lifted">${t(lang, 'history.explainPickEvents')}</div>` : nothing}
      ${data.recommended_action ? html`<div class="rpc-explain-rec">${data.recommended_action}</div>` : nothing}
    </div>`;
}

export function renderReplayPanel(data: MissionPath, locale: string, lang = 'en', timeZone?: string): TemplateResult {
  if (!data.path.length) return muted('rpc-replay-panel', t(lang, 'history.replayNoPath'));
  return html`<div class="rpc-replay-panel">${data.path.map((step, i) => html`${i ? html`<span class="rpc-trav-sep">→</span>` : nothing}<span class="rpc-replay-step"><span class="rpc-replay-time">${timeText(new Date(step.time), locale, timeZone)}</span> ${step.room}</span>`)}</div>`;
}

const muted = (cls: string, text: string): TemplateResult => html`<div class="${cls} rpc-explain-panel--muted">${text}</div>`;

/**
 * The buttons in one row, then what they opened.
 *
 * Why? asks for any id, local or cloud (`c_<ts>`, integration ≥ 3.3); "not
 * anomalous" is an answer too, and an integration without the endpoint shows
 * a calm line after the tap. Route and Map need `n_mssn` (integration ≥
 * 3.2.1; local rows get it with the cloud's report); a mission without a map
 * answers 404, which is an answer as well.
 */
function renderActions(m: MissionRecord, place: PanelPlace, c: MissionViewContext): Part {
  const { lang, panels, hass, config } = c;
  const why = missionTier(m.result) !== 'success';
  const cloud = m.n_mssn != null;
  if (!why && !cloud) return nothing;
  const here = <T extends { at?: PanelPlace }>(p: T | null | undefined, mine: boolean): T | null =>
    p && mine && (p.at ?? 'day') === place ? p : null;
  const explain = why ? here(panels.explain, panels.explain?.missionId === m.id) : null;
  const replay = cloud ? here(panels.replay, panels.replay?.nMssn === m.n_mssn) : null;
  const map = cloud ? here(panels.map, panels.map?.recordId === m.id) : null;
  const rotate = config.mission_map_rotate ?? 0;
  return html`
    <div class="rpc-mission-actions">
      ${why ? html`<button class="rpc-explain-btn" data-explain=${m.id} data-place=${place} aria-expanded=${explain ? 'true' : 'false'}>${t(lang, 'history.whyButton')}</button>` : nothing}
      ${cloud ? html`<button class="rpc-explain-btn" data-replay=${String(m.n_mssn)} data-place=${place} aria-expanded=${replay ? 'true' : 'false'}>${t(lang, 'history.routeButton')}</button>
      <button class="rpc-explain-btn" data-map=${m.id} data-place=${place} aria-expanded=${map ? 'true' : 'false'}>${t(lang, 'history.mapButton')}</button>` : nothing}
    </div>
    ${!explain ? nothing
      : explain.error ? muted('rpc-explain-panel', t(lang, 'history.explainNotAvailable'))
      : explain.data === null ? muted('rpc-explain-panel', t(lang, 'history.analysing'))
      : renderExplainPanel(explain.data, lang)}
    ${!replay ? nothing
      : replay.error ? muted('rpc-replay-panel', t(lang, 'history.pathNotAvailable'))
      : replay.data === null ? muted('rpc-replay-panel', t(lang, 'history.loading'))
      : renderReplayPanel(replay.data, hass.language, lang, hass.config?.time_zone)}
    ${!map ? nothing
      : map.status === 'absent' ? muted('rpc-map-panel', t(lang, 'history.noCoverageMap'))
      : map.status === 'error' ? muted('rpc-map-panel', t(lang, 'history.couldntLoadMap'))
      : map.data === null ? muted('rpc-map-panel', t(lang, 'history.loading'))
      // Thousands of points: worked out once per map, not on every state.
      : html`${guard([map.data, rotate, lang], () => renderMissionMapSvg(map.data!, rotate, lang))}`}`;
}

/** Wi-Fi and how well the map matched — one tap away. */
function renderDetails(m: MissionRecord, lang: string): Part {
  let wifi: Part = nothing;
  if (m.wifi_signal && m.wifi_signal.length > 0) {
    // v2.0.1: five values are a histogram of readings per signal step —
    // a mean, no minimum. Other lengths are the older series of readings.
    const bars = normalisedWifiPct(m.wifi_signal);
    const low = Math.min(...bars);
    const mean = m.wifi_signal.length === 5 ? wifiQualityFromHistogram(m.wifi_signal) : null;
    const text = m.wifi_signal.length !== 5
      ? { label: t(lang, 'history.wifiMinLabel', { pct: low }), shown: t(lang, 'history.wifiMin', { pct: low }) }
      : mean !== null ? { label: t(lang, 'history.wifiQualityLabel', { pct: mean }), shown: t(lang, 'history.wifiAvg', { pct: mean }) } : null;
    if (text) wifi = html`<div class="rpc-day-wifi" role="img" aria-label=${text.label}><span aria-hidden="true">📶</span>${renderSparkline(bars, mean ?? low)}<span>${text.shown}</span></div>`;
  }
  const align = m.alignment_confidence != null && m.alignment_confidence < 0.85
    ? html`<div class="rpc-alignment-note">${t(lang, 'history.alignmentNote', { pct: Math.round(m.alignment_confidence * 100) })}</div>` : nothing;
  if (wifi === nothing && align === nothing) return nothing;
  return html`<details class="rpc-mission-details"><summary>${t(lang, 'history.details')}</summary>${wifi}${align}</details>`;
}

/** What else a mission has to say, each only where the record has it. */
function facts(m: { dirt_events?: unknown; recharges?: unknown; evacuations?: unknown; initiator?: unknown }, c: MissionViewContext): string[] {
  const { lang, config } = c;
  const count = (v: unknown) => { const n = num(v); return n !== null && n > 0 ? n : null; };
  const dirt = config.show_dirt_events ? count(m.dirt_events) : null;
  const recharges = count(m.recharges);
  const evacuations = count(m.evacuations);
  return [
    recharges !== null ? t(lang, 'history.factRecharges', { count: recharges }) : '',
    evacuations !== null ? t(lang, 'history.factEvacuations', { count: evacuations }) : '',
    dirt !== null ? t(lang, 'history.dirtEvents', { count: dirt }) : '',
    m.initiator === 'schedule' ? t(lang, 'history.factSchedule') : '',
  ].filter(Boolean);
}

// ── a day's mission ──────────────────────────────────────────────────────

export interface DayMissionExtras {
  /** The rooms in the order driven — known for today's last mission only
   *  (the vacuum's live `last_cleaned_rooms`). */
  order?: string[];
  destination?: string | null;
}

export function renderDayMission(m: MissionRecord, c: MissionViewContext, extras: DayMissionExtras = {}): TemplateResult {
  const { lang, hass } = c;
  const tier = missionTier(m.result);
  const min = minutes(m.duration_min);
  const more = facts(m, c);
  const ordered = !!extras.order?.length;
  const result = missionResultText(m.result, lang);
  return html`
    <div class="rpc-day-mission">
      <div class="rpc-mission-head">
        <span class="rpc-day-icon ${TIER_CLASS[tier]}" aria-hidden="true">${TIER_ICON[tier]}</span>
        <span class="rpc-day-time">${timeText(new Date(m.started_at), hass.language, hass.config?.time_zone)}</span>
        <span class="rpc-day-result ${TIER_CLASS[tier]}">${result}</span>
        <span class="rpc-day-dur">${min !== null && m.result !== NEVER_STARTED ? `${min} min` : '—'}</span>
        ${m.area_sqft != null ? html`<span class="rpc-day-area">${formatArea(m.area_sqft, c.useMetric)}</span>` : nothing}
        ${m.initiator === 'demand' ? html`<span class="rpc-initiator-badge">${t(lang, 'history.demandBadge')}</span>` : nothing}
        ${m.ended_by === 'low_battery' ? html`<span class="rpc-initiator-badge">${t(lang, 'history.endedLowBattery')}</span>` : nothing}
      </div>
      ${more.length ? html`<div class="rpc-mission-facts">${more.join(' · ')}</div>` : nothing}
      ${renderRooms(roomLines(ordered ? extras.order! : m.zones ?? [], m.room_coverage), ordered, c)}
      ${Array.isArray(m.rooms_to_retry) && m.rooms_to_retry.length ? html`<div class="rpc-mission-facts">${t(lang, 'history.leftOut', { rooms: m.rooms_to_retry.join(', ') })}</div>` : nothing}
      ${ordered && extras.destination ? html`<div class="rpc-mission-dest-popover">${t(lang, 'history.finalDest', { dest: extras.destination })}</div>` : nothing}
      ${renderActions(m, 'day', c)}
      ${renderDetails(m, lang)}
    </div>`;
}

// ── the last run (V1) ────────────────────────────────────────────────────

/** Two reports of one start may differ by this much: iRobot's cloud and the
 *  robot each write their own time. */
const SAME_START_MS = 3 * 60 * 1000;

export interface LastRun {
  startedAt: Date;
  result: string;
  endedBy: string | null;
  errorCode: number | null;
  minutes: number | null;
  areaSqft: number | null;
  battery: [start: number, end: number] | null;
  rooms: RoomLine[];
  ordered: boolean;
  /** Nothing watched the rooms: these are the ones it was sent to. */
  requested: boolean;
  recharges: number | null;
  evacuations: number | null;
  dirtEvents: number | null;
  initiator: string | null;
  /** v3.5 (I35): the id `retry_missed_rooms` takes and the rooms it would
   *  clean, in the order asked for; null where Roomba+ does not say. */
  missionId: string | null;
  leftOut: string[] | null;
  /** The history's record — with it Why?, Route and Map. */
  record: MissionRecord | null;
}

/**
 * The robot's last mission from both places that know it: the history the
 * card loaded and `sensor.*_last_mission_summary`, which is there at once and
 * alone knows the battery. Whichever is newer counts; about the same mission
 * the sensor's values come first, the record adds what it lacks.
 */
export function lastRun(hass: HomeAssistant, n: string, days: DaySummary[] | null): LastRun | null {
  let record: MissionRecord | null = null;
  let recordAt = NaN;
  for (const d of days ?? []) for (const m of d.missions ?? []) {
    const at = Date.parse(m.started_at);
    if (!Number.isNaN(at) && !(at <= recordAt)) { record = m; recordAt = at; }
  }
  const s = robot(hass, n).st('sensor', 'last_mission_summary');
  let a = (s?.attributes ?? {}) as Record<string, unknown>;
  const sensorAt = typeof a.started_at === 'string' ? Date.parse(a.started_at) : NaN;
  const known = !Number.isNaN(sensorAt) && typeof a.result === 'string';
  if (!known && !record) return null;
  if (!known || (record && recordAt > sensorAt + SAME_START_MS)) a = {};
  else if (record && sensorAt > recordAt + SAME_START_MS) record = null;
  const fromSensor = typeof a.result === 'string';

  // `[]`: Roomba+ knows that none was cleaned. Without a word from the
  // sensor, a Classic record's `zones` are the rooms the run was SENT to
  // (written at its start); a Prime record's are the ones it cleaned.
  const told = Array.isArray(a.cleaned_rooms);
  const cleaned = Array.isArray(a.cleaned_rooms) ? (a.cleaned_rooms as unknown[]).map(String).filter(Boolean) : [];
  const coverage = (a.room_coverage && typeof a.room_coverage === 'object' ? a.room_coverage : record?.room_coverage) as RoomCoverage | undefined;
  const fallback = told ? [] : record?.zones ?? [];
  const requested = a.cleaned_rooms_source === 'requested' || (fallback.length > 0 && robot(hass, n).generation !== 'prime');
  const start = num(a.battery_start_pct), end = num(a.battery_end_pct);
  const pick = (key: keyof MissionRecord & string) => a[key] ?? record?.[key] ?? null;
  const text = (v: unknown) => typeof v === 'string' && v ? v : null;
  return {
    startedAt: new Date(fromSensor ? sensorAt : recordAt),
    result: String(fromSensor ? a.result : record!.result),
    endedBy: text(pick('ended_by')),
    errorCode: num(pick('error_code')) || null,
    minutes: minutes(pick('duration_min')),
    areaSqft: num(pick('area_sqft')),
    battery: start !== null && end !== null ? [Math.round(start), Math.round(end)] : null,
    rooms: roomLines(told ? cleaned : fallback, coverage),
    ordered: cleaned.length > 1 && !requested,
    requested,
    recharges: num(pick('recharges')),
    evacuations: num(pick('evacuations')),
    dirtEvents: num(pick('dirt_events')),
    initiator: text(pick('initiator')),
    missionId: text(a.mission_id),
    leftOut: Array.isArray(a.rooms_to_retry) ? (a.rooms_to_retry as unknown[]).map(String).filter(Boolean) : null,
    record,
  };
}

/** "Cleaned 4 rooms in 42 min", "Got stuck after 12 min" … */
export function lastRunSentence(r: LastRun, lang: string): string {
  const min = r.minutes;
  const plain = capital(missionResultText(r.result, lang), lang);
  if (r.result === NEVER_STARTED) return plain;
  if (min === null) return r.endedBy === 'low_battery' ? capital(t(lang, 'history.endedLowBattery'), lang) : plain;
  if (r.endedBy === 'low_battery') return t(lang, 'history.sentLowBattery', { min });
  const tier = missionTier(r.result);
  if (tier === 'success') {
    const count = r.requested ? 0 : r.rooms.length;
    return count > 0 ? t(lang, 'history.sentCleanedRooms', { count, min }) : t(lang, 'history.sentCleaned', { min });
  }
  if (tier === 'failure') return t(lang, 'history.sentStuck', { min });
  if (r.result === 'cancelled' || r.result === 'cancelled_by_user') return t(lang, 'history.sentCancelled', { min });
  if (r.result === 'error' || r.result.startsWith('error_')) return t(lang, 'history.sentError', { min });
  return `${plain} · ${min} min`;
}

/** v3.5 (V2): what the run left out, with the way to do it now. */
function renderLeftOut(r: LastRun, c: MissionViewContext): Part {
  const { lang, retry } = c;
  if (!r.leftOut?.length) return nothing;
  const why = retry ? (retry.block ? [retry.block] : retry.warn) : [];
  return html`<div class="rpc-left-out">
    <div>${t(lang, 'history.leftOut', { rooms: r.leftOut.join(', ') })}</div>
    ${retry && r.missionId ? html`<button class="rpc-btn${retry.busy ? ' rpc-btn-loading' : ''}" data-retry-rooms=${r.missionId}
        ?disabled=${retry.pending || !!retry.block} aria-busy=${retry.busy ? 'true' : 'false'}>${r.leftOut.length === 1
          ? t(lang, 'history.retryRoom', { room: r.leftOut[0] }) : t(lang, 'history.retryRooms', { count: r.leftOut.length })}</button>
      ${why.map(w => html`<div class="rpc-mission-facts" role="status">${w}</div>`)}` : nothing}
  </div>`;
}

export function renderLastRun(r: LastRun, c: MissionViewContext, now = Date.now()): TemplateResult {
  const { lang, hass } = c;
  const tier = missionTier(r.result);
  const line = [
    r.errorCode !== null && tier !== 'success' ? t(lang, 'history.factErrorCode', { code: String(r.errorCode) }) : '',
    r.areaSqft !== null ? formatArea(r.areaSqft, c.useMetric) : '',
    r.battery ? t(lang, 'history.factBattery', { start: r.battery[0], end: r.battery[1] }) : '',
    ...facts({ dirt_events: r.dirtEvents, recharges: r.recharges, evacuations: r.evacuations, initiator: r.initiator }, c),
    r.initiator === 'demand' ? t(lang, 'history.demandBadge') : '',
  ].filter(Boolean);
  return html`
    <section class="rpc-last-run" aria-labelledby="rpc-last-run-title">
      <div class="rpc-last-run-when"><span id="rpc-last-run-title">${t(lang, 'history.lastRun')}</span> · ${pastText(r.startedAt, hass.language, hass.config?.time_zone, now)}</div>
      <div class="rpc-last-run-sentence"><span class="rpc-day-icon ${TIER_CLASS[tier]}" aria-hidden="true">${TIER_ICON[tier]}</span>${lastRunSentence(r, lang)}</div>
      ${r.result === 'stuck_and_resumed' ? html`<div class="rpc-mission-facts">${t(lang, 'history.stuckResumed')}</div>` : nothing}
      ${line.length ? html`<div class="rpc-mission-facts">${line.join(' · ')}</div>` : nothing}
      ${r.requested && r.rooms.every(x => x.pct === null)
        ? r.rooms.length ? html`<div class="rpc-mission-facts">${t(lang, 'history.sentTo', { rooms: r.rooms.map(x => x.name).join(', ') })}</div>` : nothing
        : renderRooms(r.rooms, r.ordered, c)}
      ${renderLeftOut(r, c)}
      ${r.record ? renderActions(r.record, 'last', c) : nothing}
      ${r.record ? renderDetails(r.record, lang) : nothing}
    </section>`;
}
