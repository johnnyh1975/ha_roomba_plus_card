/**
 * version-check.ts — v2.5.0: the card's minimum versions, checked at runtime.
 *
 * Since 2.5.0 the card reads the integration's status SLUGS (readiness,
 * phase, Clean Base, mop pad — sent since integration 4.1.8) and its 4.x
 * entity layout (cloud zone selects, `max_hours`, `coverage_pct`, …). On an
 * older integration it does not break loudly — it shows wrong texts
 * ("Robot not ready: Ready"). HACS enforces only the Home Assistant minimum
 * (hacs.json); nothing enforced the integration minimum. So the card asks.
 *
 * - Home Assistant: `hass.config.version`.
 * - Integration: websocket `manifest/get` for `roomba_plus` — allowed for
 *   non-admin users too (no require_admin in HA core), returns the installed
 *   manifest including `version`.
 *
 * Quiet by design: anything unknown (no version, unparsable, request fails)
 * produces no notice — a false alarm would be worse than none.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { t } from './i18n/index.js';

export const MIN_HA_VERSION = '2025.5.0';
export const MIN_INTEGRATION_VERSION = '4.5.0';
/** v3.3: integration 4.8 takes Prime zones in `clean_room` and names each
 *  Prime zone's room (card plan I19, I20). */
export const PRIME_MIXED_RUNS_FROM = '4.8.0b1';
/** v3.3: integration 4.8.0b2 can put off a check the robot asked for
 *  (`snoozed_until` on `check.*`), so the card offers "Later" there too. */
export const CHECK_SNOOZE_FROM = '4.8.0b2';
/** v3.4 b4 (#67): from 4.8.0 the Prime suction select is a pick the next
 *  start carries and ends; before, it wrote the robot's stored setting.
 *  The card offers suction for a run only from here (review b4-2 S2). */
export const SUCTION_PICK_FROM = '4.8.0';
/** v3.4 b4 (I33): from 4.9.0b5 `clean_room` and `clean_zone` take
 *  `suction_level`, so the suction goes with the start and the select is
 *  not touched; a room that only mops gets none. Older versions refuse
 *  the field as an unknown key. */
export const SUCTION_WITH_START_FROM = '4.9.0b5';
/** v3.5 (I37): from 4.9.1b6 Prime robots have the integration's
 *  `skip_room` button, and one without it cannot skip. Before, the card
 *  sends the command itself. */
export const PRIME_SKIP_BUTTON_FROM = '4.9.1b6';
/** v3.5 (I38): from 4.9.1b7 `skip` with a room's name leaves out that room of
 *  the run. Before, Roomba+ looked the name up on the active map, where the
 *  same name can be another room, and its button took the room it tracked,
 *  which can be another than the one shown: no Skip on Classic there. On
 *  Prime the room shown is the one the robot reports only from here on. */
export const SKIP_ROOM_CERTAIN_FROM = '4.9.1b7';
/** v3.3 (M7): the newest Roomba+ REST API version this card reads
 *  (integration api_views.py `ROOMBA_PLUS_API_VERSION`; 2 since 4.2.19).
 *  A higher one changed something a reader can trip over. */
export const KNOWN_API_VERSION = 2;

interface ParsedVersion {
  nums: number[];
  pre: boolean;
  /** Pre-release order: dev 0, a 1, b 2, rc 3; the release itself 4. */
  preRank: number;
  /** The pre-release's number ("b2" → 2); 0 without one. */
  preNum: number;
}

const PRE_RANK: Record<string, number> = { dev: 0, a: 1, b: 2, rc: 3 };

/** "2025.5.0", "4.3.0b6", "2025.10.0.dev20251001", "4.2", "3.3.0-b2" →
 *  parsed, else null. A pre-release sorts before its release, and
 *  pre-releases sort among themselves: dev < a < b < rc, then by number. */
export function parseVersion(v: unknown): ParsedVersion | null {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?(.*)$/);
  if (!m) return null;
  const pre = /^[.-]?(dev|a|b|rc)(\d*)/i.exec(m[4] ?? '');
  return {
    nums: [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)],
    pre: !!pre,
    preRank: pre ? PRE_RANK[pre[1].toLowerCase()] : 4,
    preNum: pre && pre[2] ? Number(pre[2]) : 0,
  };
}

/** -1 / 0 / 1, or null when either side is unparsable. v3.3: betas compare
 *  among themselves — 4.8.0b1 is before 4.8.0b2 (a feature "from b2" must
 *  not switch on for b1). */
export function compareVersions(a: unknown, b: unknown): number | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i++) {
    if (pa.nums[i] !== pb.nums[i]) return pa.nums[i] < pb.nums[i] ? -1 : 1;
  }
  if (pa.preRank !== pb.preRank) return pa.preRank < pb.preRank ? -1 : 1;
  if (pa.preNum !== pb.preNum) return pa.preNum < pb.preNum ? -1 : 1;
  return 0;
}

/** Whether `have` is `from` or later; no while it is not known. */
export const atLeast = (have: unknown, from: string): boolean => (compareVersions(have, from) ?? -1) >= 0;

export interface VersionProblem {
  component: 'ha' | 'integration';
  have: string;
  need: string;
}

/** Components installed below the card's minimum. Unknown versions are not
 *  reported. */
export function checkMinimums(haVersion: unknown, integrationVersion: unknown): VersionProblem[] {
  const out: VersionProblem[] = [];
  if (compareVersions(haVersion, MIN_HA_VERSION) === -1) {
    out.push({ component: 'ha', have: String(haVersion), need: MIN_HA_VERSION });
  }
  if (compareVersions(integrationVersion, MIN_INTEGRATION_VERSION) === -1) {
    out.push({ component: 'integration', have: String(integrationVersion), need: MIN_INTEGRATION_VERSION });
  }
  return out;
}

/** "4.2.0" → "4.2" for display. */
function shortVersion(v: string): string {
  return v.replace(/^(\d+\.\d+)\.0$/, '$1');
}

/** Compact notice at the top of the card; nothing when all is new enough. */
export function renderVersionNotice(problems: VersionProblem[], lang: string): TemplateResult | typeof nothing {
  if (problems.length === 0) return nothing;
  const lines = problems.map(p => t(lang,
    p.component === 'ha' ? 'card.versionNoticeHa' : 'card.versionNoticeIntegration',
    { need: shortVersion(p.need), have: p.have }));
  return html`<div class="rpc-version-notice" role="status">⚠ ${lines.map((l, i) => html`${i ? html`<br>` : nothing}${l}`)}</div>`;
}

/** Minimal websocket surface this module needs. */
interface WsCaller { callWS(msg: Record<string, unknown>): Promise<unknown> }

let integrationVersionPromise: Promise<string | null> | null = null;

/**
 * Installed integration version via `manifest/get`, fetched once per page
 * load and shared by every card instance. null when unavailable.
 */
export function fetchIntegrationVersion(hass: WsCaller): Promise<string | null> {
  if (!integrationVersionPromise) {
    integrationVersionPromise = hass
      .callWS({ type: 'manifest/get', integration: 'roomba_plus' })
      .then(res => {
        const v = (res as { version?: unknown } | null)?.version;
        return typeof v === 'string' ? v : null;
      })
      .catch(() => null);
  }
  return integrationVersionPromise;
}

/** Test hook: forget the cached request. */
export function _resetIntegrationVersionCache(): void {
  integrationVersionPromise = null;
}
