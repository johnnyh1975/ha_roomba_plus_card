/**
 * health-zone.ts — the Care tab's blocks that are not maintenance: the last
 * error, the anomaly banner, the health score, overdue rooms and the details
 * (battery health, coverage, energy, mop settings, dock counters, dirt
 * correlation, navigation).
 *
 * v3.3: parts, care tasks and the station moved to care-zone.ts, on the
 * integration's maintenance model. Gone with it: the card's own traffic light
 * for consumables, its Prime parts list, the wheel/contact/bin "calendar"
 * with its Developer Tools hint, and the battery charge bar (the header shows
 * the charge).
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, RobotCapabilities } from '../types.js';
import { robot } from '../registry.js';
import { timeSince, formatState } from '../utils.js';
import { roomsOverdueId } from '../entity-ids.js';
import { t, resolveLang } from '../i18n/index.js';
import { errorRole } from '../robot-model.js';

type Part = TemplateResult | typeof nothing;

export interface HealthZoneState {
  openPopover: string | null;
  resetting: string | null;
  resetError: string | null;
  /** v3.0.3 (C18): a reset key waiting for its confirming second tap. */
  confirmPending?: string | null;
  /** True once the user has seen the wear-arrow legend — shown only once per session */
  legendShown: boolean;
  /** v2.0 C1-HEALTH: component bars collapsed by default, user can expand.
   *  Session-only — resets between sessions, not persisted. */
  healthDetailsExpanded: boolean;
  /** v2.0 C2-MAINT: which maintenance calendar row's info popover is open. */
  openMaintPopover: string | null;
  /** A1 (v2.1.0): navigation health detail expanded. Session-only. */
  navDetailsExpanded: boolean;
}

// ── v2.0 C1-HEALTH — robot health score ──────────────────────────────────────
//
// sensor.*_robot_health_score (L8). Entity key corrected against v2.8.6
// source — earlier plan drafts referenced the wrong key (robot_health).
// Distinct from the unrelated sensor.*_integration_health (INTEG-HEALTH),
// which has its own internal healthy/degraded/critical band system used for
// a different HA event; robot_health_score has NO native band of its own —
// the colour triage below is a card-side design decision only.
//
// Calibration state pattern: native_value returns None (renders as HA
// `unknown`) when fewer than 20 missions exist in the last 30 days, or
// fewer than 3 of the 5 component signals are available. This is the
// canonical "Calibrating…" placeholder pattern for the card — never zero,
// never an error state.
function healthScoreColour(score: number): string {
  if (score >= 80) return 'var(--rpc-green)';
  if (score >= 60) return 'var(--rpc-amber)';
  return 'var(--rpc-red)';
}

function healthScoreBand(score: number, lang: string): string {
  if (score >= 80) return t(lang, 'health.bandGood');
  if (score >= 60) return t(lang, 'health.bandFair');
  return t(lang, 'health.bandNeedsAttention');
}

function renderHealthScore(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  n: string,
  expanded: boolean,
): Part {
  if (!caps.hasRobotHealthScore) return nothing;

  const entity = robot(hass, n).st('sensor', 'robot_health_score');
  if (!entity) return nothing;

  const lang = resolveLang(hass.language);
  const isCalibrating = entity.state === 'unknown' || entity.state === 'unavailable';
  if (isCalibrating) {
    return html`
      <div class="rpc-health-score rpc-health-score--calibrating">
        <span class="rpc-health-score-label">${t(lang, 'health.robotHealthLabel')}</span>
        <span class="rpc-health-score-calibrating">${t(lang, 'health.calibrating')}</span>
      </div>
      <button class="rpc-health-details-toggle" data-health-details-toggle aria-expanded="${expanded}">
        ${expanded ? t(lang, 'health.hideDetails') : t(lang, 'health.showDetails')}
      </button>
    `;
  }

  const score = Math.round(parseFloat(entity.state));
  if (isNaN(score)) return nothing;
  const colour = healthScoreColour(score);
  const band   = healthScoreBand(score, lang);

  // v2.2.0 F2 (PLAIN-STATUS, integration ≥ 3.1.0) — the integration derives
  // a plain-language status_text/recommendation from the score breakdown's
  // weakest signal, ALREADY LOCALISED server-side (7 languages, keyed off
  // HA's configured language). The card displays, never interprets —
  // presence-based gating, absent attrs on ≤ 3.0.x simply render nothing.
  const statusText = entity.attributes?.status_text as string | undefined;
  const recommendation = entity.attributes?.recommendation as string | null | undefined;
  const plainStatusHtml = statusText
    ? html`<div class="rpc-health-plain-status">${statusText}${
        recommendation ? html`<div class="rpc-health-recommendation">${recommendation}</div>` : nothing
      }</div>`
    : nothing;

  return html`
    <div class="rpc-health-score" aria-label="${t(lang, 'health.robotHealthAriaLabel', { score, band })}">
      <span class="rpc-health-score-label">${t(lang, 'health.robotHealthLabel')}</span>
      <span class="rpc-health-score-value" style="color:${colour}">${score}</span>
      <span class="rpc-health-score-band" style="color:${colour}">● ${band}</span>
      ${renderHealthTrend(hass, n)}
    </div>
    ${plainStatusHtml}
    <button class="rpc-health-details-toggle" data-health-details-toggle aria-expanded="${expanded}">
      ${expanded ? t(lang, 'health.hideDetails') : t(lang, 'health.showDetails')}
    </button>
  `;
}

// ── v2.2.0 F3 — health score trend (integration ≥ 3.2.0, L10) ────────────────
//
// sensor.*_health_score_trend classifies the recent trend against the robot's
// OWN learned baseline (self-calibration, same philosophy as L9-BATTERY):
// state is 'improving' | 'stable' | 'declining', or unknown while the 44-day
// baseline is still building. The v3.2.0 UX fix exposes `days_until_ready`
// precisely so the learning period is visible instead of a silent blank —
// this renders that countdown. Calibration-state invariant applies: unknown
// state is NEVER shown as zero or as an error.
//
// Scope note: layout_change_detected's missions_until_first_ready countdown
// was deliberately NOT given an always-visible line here — a permanent
// "learning…" row for a feature most users never triggered is noise. Layout
// change surfaces as an alert when it actually fires (alert-zone.ts).
function renderHealthTrend(hass: HomeAssistant, n: string): Part {
  const trend = robot(hass, n).st('sensor', 'health_score_trend');
  if (!trend) return nothing;
  const lang = resolveLang(hass.language);

  if (trend.state === 'improving' || trend.state === 'stable' || trend.state === 'declining') {
    const map = {
      improving: { icon: '↗', colour: 'var(--rpc-green, #4ade80)', label: t(lang, 'health.trendImproving') },
      stable:    { icon: '→', colour: 'var(--secondary-text-color)', label: t(lang, 'health.trendStable') },
      declining: { icon: '↘', colour: '#d97706', label: t(lang, 'health.trendDeclining') },
    } as const;
    const tr = map[trend.state];
    return html`<span class="rpc-health-trend" style="color:${tr.colour}" aria-label="${t(lang, 'health.trendAriaLabel', { label: tr.label })}">${tr.icon} ${tr.label}</span>`;
  }

  // Calibrating — show the countdown the integration exposes for exactly
  // this purpose. days_until_ready is the TREND baseline's readiness (44-day
  // horizon), distinct from the score's own calibration; only rendered here,
  // attached to the trend, never mixed into the score's calibrating text.
  const daysLeft = trend.attributes?.days_until_ready;
  if (typeof daysLeft === 'number' && daysLeft > 0) {
    return html`<span class="rpc-health-trend rpc-health-trend--calibrating">${t(lang, 'health.trendCalibrating', { days: daysLeft })}</span>`;
  }
  return nothing;
}

// ── v2.0 C5-ANOMALY — mission anomaly banner ─────────────────────────────────
//
// Activated against integration 3.0.0: a dedicated sensor
// `sensor.*_consecutive_mission_anomalies` exposes MissionStore's internal
// `consecutive_anomalous` count as its STATE (a MEASUREMENT number), not as an
// attribute on last_mission_result (the old, never-shipped shape this code
// previously assumed).
//
// Threshold is ≥3, per the integration author's explicit intent ("two
// consecutive anomalies can be coincidence; three are a pattern").
//
// Caveat: the sensor is entity_registry_enabled_default=False — disabled until
// the user enables it. When disabled the entity is absent and this returns ''
// (no banner), which is the correct graceful behaviour.
function renderAnomalyBanner(hass: HomeAssistant, n: string): Part {
  const entity = robot(hass, n).st('sensor', 'consecutive_mission_anomalies');
  if (!entity) return nothing;
  const consecutive = Number(entity.state);
  if (!Number.isFinite(consecutive) || consecutive < 3) return nothing;
  const lang = resolveLang(hass.language);

  return html`
    <div class="rpc-anomaly-banner" role="status">
      ${t(lang, 'health.anomalyBanner', { count: consecutive })}
    </div>
  `;
}

// ── A1 (v2.1.0) — Navigation health detail ───────────────────────────────────
//
// Verified against integration 3.0.0. All five nav_* sensors are DIAGNOSTIC and
// disabled-by-default, so this whole element is absent unless the user enables
// them (gated on caps.hasNavStats = nav_panics OR nav_landmark_quality present).
//
// Design (signed off): the nav_quality score gets the same 0-100 ampel as the
// robot health score (it shares the 80/60 thresholds). The contributing factors
// — panics, landmark quality, good landmarks — are shown as honest labelled raw
// values, NOT graded ampels, because the good/bad thresholds for aMtrack etc.
// are not reliably known. nav_orientations is deliberately omitted (a counter
// with no actionable user interpretation). Collapsed by default.
function renderNavHealth(
  hass: HomeAssistant,
  caps: RobotCapabilities,
  n: string,
  expanded: boolean,
): Part {
  if (!caps.hasNavStats) return nothing;
  const lang = resolveLang(hass.language);

  const numOrNull = (key: string): number | null => {
    const e = robot(hass, n).st('sensor', key);
    if (!e || e.state === 'unknown' || e.state === 'unavailable') return null;
    const v = Number(e.state);
    return Number.isFinite(v) ? v : null;
  };

  const score     = numOrNull('nav_quality');
  const panics    = numOrNull('nav_panics');
  const landmarkQ = numOrNull('nav_landmark_quality');
  const goodLmks  = numOrNull('nav_good_landmarks');

  // If nothing resolved (all unavailable), render nothing.
  if (score === null && panics === null && landmarkQ === null && goodLmks === null) return nothing;

  const scoreHtml = score !== null
    ? html`<span class="rpc-nav-score-value" style="color:${healthScoreColour(score)}">${Math.round(score)}</span><span class="rpc-nav-score-max">/100</span>`
    : html`<span class="rpc-nav-score-value rpc-nav-score--na">—</span>`;

  const factors: TemplateResult[] = [];
  if (panics !== null) {
    factors.push(html`<div class="rpc-nav-factor">
        <span class="rpc-nav-factor-label">${t(lang, 'health.navPanicsLabel')}</span>
        <span class="rpc-nav-factor-value">${panics}</span>
        <span class="rpc-nav-factor-why">${t(lang, 'health.navPanicsTitle')}</span>
      </div>`);
  }
  if (landmarkQ !== null) {
    factors.push(html`<div class="rpc-nav-factor">
        <span class="rpc-nav-factor-label">${t(lang, 'health.navLandmarkLabel')}</span>
        <span class="rpc-nav-factor-value">${landmarkQ}</span>
        <span class="rpc-nav-factor-why">${t(lang, 'health.navLandmarkTitle')}</span>
      </div>`);
  }
  if (goodLmks !== null) {
    factors.push(html`<div class="rpc-nav-factor">
        <span class="rpc-nav-factor-label">${t(lang, 'health.navGoodLandmarksLabel')}</span>
        <span class="rpc-nav-factor-value">${goodLmks}</span>
        <span class="rpc-nav-factor-why">${t(lang, 'health.navGoodLandmarksTitle')}</span>
      </div>`);
  }

  return html`
    <div class="rpc-nav-health">
      <div class="rpc-nav-header">
        <span class="rpc-nav-label">${t(lang, 'health.navHeader')}</span>
        <span class="rpc-nav-score">${scoreHtml}</span>
        <button class="rpc-nav-toggle" data-nav-details-toggle aria-expanded="${expanded}">
          ${expanded ? t(lang, 'health.navHide') : t(lang, 'health.navDetails')}
        </button>
      </div>
      ${expanded && factors.length > 0 ? html`<div class="rpc-nav-factors">${factors}</div>` : nothing}
    </div>
  `;
}
// ── v2.2.0 A3 — dock counters ───────────────────────────────────────────────
//
// dock_knockoffs / dock_charge_aborts / dock_contact_chatters are
// entity_registry_enabled_default=False diagnostics (bbchg counters,
// integration DOCK-HEALTH v2.8.0); whatever subset exists is shown, nothing
// when none does. v3.3: the tank level and the Prime station moved to the
// Station block (care-zone.ts).
function renderDockHealth(hass: HomeAssistant, n: string): Part {
  const lang = resolveLang(hass.language);
  const read = (id: string): number | null => {
    const e = hass.states[id];
    if (!e || e.state === 'unknown' || e.state === 'unavailable') return null;
    const v = parseFloat(e.state);
    return isNaN(v) ? null : v;
  };
  const knockoffs = read((robot(hass, n).id('sensor', 'dock_knockoffs') ?? ''));
  const aborts    = read((robot(hass, n).id('sensor', 'dock_charge_aborts') ?? ''));
  const chatters  = read((robot(hass, n).id('sensor', 'dock_contact_chatters') ?? ''));
  const counterParts = [
    knockoffs !== null ? t(lang, 'health.dockKnockoffs', { count: knockoffs }) : '',
    aborts    !== null ? t(lang, 'health.dockChargeAborts', { count: aborts }) : '',
    chatters  !== null ? t(lang, 'health.dockContactChatters', { count: chatters }) : '',
  ].filter(Boolean);
  if (counterParts.length === 0) return nothing;
  return html`
    <div class="rpc-health-divider"></div>
    <div class="rpc-dock-health">
      <div class="rpc-dock-label">${t(lang, 'health.dockLabel')}</div>
      <div class="rpc-dock-counters">${counterParts.join(' · ')} <span class="rpc-dock-lifetime-note">${t(lang, 'health.dockLifetimeNote')}</span></div>
    </div>
  `;
}

// ── v2.3.0 — Rooms-Overdue widget (integration v3.3.0 ROOM-SCHED) ────────────
//
// Reads sensor.*_rooms_overdue directly (state = overdue count, attributes
// carry the per-room merged rule result — see MissionStore.rooms_overdue_merged
// in the integration). Zero overdue is a real, calm answer ("All rooms in
// rhythm") and is shown, not hidden — distinct from DOCK's "render nothing"
// rule, which is for genuinely absent data, not a meaningful zero value.
// v1 deliberately does not surface the configured/learned source distinction
// per room (adds visual noise for a difference most users won't act on
// differently) — revisit if field feedback wants it.
//
// v2.4.0 additions to the same block/entity (bundled together deliberately —
// same widget, same release item, precedent set by v2.3.0's Rooms-Overdue +
// Overdue-Clean pairing): the full suggested_interval_days dict (previously
// only its daily_suggested subset was surfaced) and a second trigger button
// for roomba_plus.auto_clean_dirty_rooms (SMART-ORDER) — a different signal
// (dirt index) than Clean overdue's rooms_overdue, hence its own button
// rather than folding into the existing one.
function renderRoomsOverdue(hass: HomeAssistant, caps: RobotCapabilities, n: string, _state: HealthZoneState): Part {
  if (!caps.hasRoomsOverdue) return nothing;

  const entity = hass.states[roomsOverdueId(hass, n) ?? ''];
  if (!entity) return nothing;
  // Bug-hunt round 1: an unavailable/unknown sensor must not read as "0
  // overdue" — HA clears attributes on unavailable entities, and this
  // function has no way to distinguish that from a genuine empty
  // overdue_rooms list without this explicit check. Matches the
  // established unavailable/unknown guard pattern used throughout this
  // file (renderDockHealth, maintenance calendar, health score).
  if (entity.state === 'unknown' || entity.state === 'unavailable') return nothing;

  const lang = resolveLang(hass.language);
  const attrs = entity.attributes ?? {};
  const rooms = (attrs['rooms'] ?? {}) as Record<string, {
    days_since_last: number; expected_interval_days: number | null;
    source: string; status: string; overdue_factor: number | null;
  }>;
  const overdueRooms = Array.isArray(attrs['overdue_rooms']) ? attrs['overdue_rooms'] as string[] : [];
  const dailySuggested = Array.isArray(attrs['daily_suggested']) ? attrs['daily_suggested'] as string[] : [];

  let bodyHtml: Part | Part[];
  if (overdueRooms.length === 0) {
    bodyHtml = html`<div class="rpc-rooms-overdue-row rpc-rooms-overdue-row--muted">${t(lang, 'health.allRoomsInRhythm')}</div>`;
  } else {
    // overdue_rooms arrives pre-sorted worst-first (overdue_factor desc) —
    // rendered in that order as-is, not re-sorted here.
    bodyHtml = overdueRooms.map(name => {
      const info = rooms[name];
      if (!info) return nothing;   // defensive: name in overdue_rooms but missing from rooms dict
      // v3.0.3 (U29): no number, no row — not "NaN d".
      if (typeof info.days_since_last !== 'number' || !Number.isFinite(info.days_since_last)) return nothing;
      const days = Math.round(info.days_since_last);
      const expected = info.expected_interval_days != null ? Math.round(info.expected_interval_days) : null;
      const expectedStr = expected != null ? t(lang, 'health.expectedInterval', { days: expected }) : '';
      return html`<div class="rpc-rooms-overdue-row">${t(lang, 'health.roomOverdueRow', { name: name, days, expected: expectedStr })}</div>`;
    });
  }

  const dailyHtml = dailySuggested.length > 0
    ? html`<div class="rpc-rooms-overdue-daily">${t(lang, 'health.dailySuggested', { names: dailySuggested.join(', ') })}</div>`
    : nothing;

  // v2.4.0 — Suggested cleaning intervals (RobotProfileStore DIRT-VEL).
  // suggested_interval_days is present only once the integration has
  // enough dirt-velocity data per room — absent/empty otherwise, same
  // gate daily_suggested already assumes; was previously read only for
  // that daily_suggested subset, the full per-room dict was unused.
  // Sorted ascending (shortest suggested interval — the most actionable
  // room — first), since unlike overdue_rooms this dict carries no
  // ordering guarantee from the integration. Defensive: a malformed/
  // non-finite value is skipped rather than rendered as "every NaNd"
  // (same guard-against-malformed-cloud-data discipline used throughout
  // this project, e.g. calibration.ts's anchor-point validation).
  const suggestedIntervals = (attrs['suggested_interval_days'] ?? {}) as Record<string, unknown>;
  const suggestedEntries = Object.entries(suggestedIntervals)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && isFinite(entry[1]))
    .sort((a, b) => a[1] - b[1]);
  const suggestedHtml = suggestedEntries.length > 0
    ? html`<div class="rpc-rooms-suggested">${suggestedEntries.map(([name, days]) =>
        html`<div class="rpc-rooms-suggested-row">${t(lang, 'health.suggestedInterval', { name: name, days: days.toFixed(1) })}</div>`
      )}</div>`
    : nothing;

  // v3.2 (R1): the two start buttons ("Clean overdue", "Auto-clean dirty
  // rooms") moved into the clean dialog's suggestions, where the rooms can
  // also be taken over into the selection. One way in from here.
  const suggestionsHtml = html`
    <button class="rpc-btn rpc-btn-secondary rpc-rooms-overdue-btn" data-clean-open="suggestions" aria-haspopup="dialog">
      ${t(lang, 'clean.careOpen')}
    </button>`;

  return html`
    <div class="rpc-health-divider"></div>
    <div class="rpc-rooms-overdue">
      <div class="rpc-dock-label">${t(lang, 'health.roomsLabel')}</div>
      ${bodyHtml}
      ${dailyHtml}
      ${suggestedHtml}
      ${suggestionsHtml}
    </div>
  `;
}

// ── v2.3.0 — Dirt/sensor correlation widget (integration v3.3.0 CROSS-CORR) ──
//
// Reads sensor.*_dirt_weather_correlation directly. State is the strongest
// passing Pearson r (|r| > 0.3, n >= 30) or unknown/null below that. The
// integration supplies no interpretive prose for this sensor (unlike F2's
// plain-language health status) — only raw r/n per configured entity — so
// the card shows the numbers as-is rather than inventing directional
// language ("collects more dirt when X is high") it can't fully justify
// from a bare correlation coefficient alone. That framing is deliberately
// left to the integration's own Repair Issue, a separate HA-native surface.
function renderDirtCorrelation(hass: HomeAssistant, caps: RobotCapabilities, n: string): Part {
  if (!caps.hasDirtCorrelation) return nothing;

  const entity = robot(hass, n).st('sensor', 'dirt_weather_correlation');
  if (!entity) return nothing;
  // Bug-hunt round 1 (self-correction): unlike rooms_overdue, this
  // sensor's native_value legitimately returns None — HA state "unknown"
  // — whenever nothing passes the correlation threshold yet. That's the
  // NORMAL, expected "still collecting data" case this function's
  // progress display exists for, not a broken/unavailable entity. Only
  // 'unavailable' (verified against source: RoombaDirtCorrelationSensor
  // always returns a real int/float or None, never anything HA would
  // report as unavailable except a genuinely dead entity) means hide.
  if (entity.state === 'unavailable') return nothing;

  const lang = resolveLang(hass.language);
  const attrs = entity.attributes ?? {};
  const byEntity = (attrs['by_entity'] ?? {}) as Record<string, { r: number | null; n: number }>;
  const strongestEntity = (attrs['strongest_entity'] ?? null) as string | null;

  const friendlyName = (eid: string): string =>
    (hass.states[eid]?.attributes?.friendly_name as string | undefined) ?? eid;

  let bodyHtml: Part | Part[];
  const strongestInfo = strongestEntity ? byEntity[strongestEntity] : undefined;
  if (strongestEntity && strongestInfo?.r != null) {
    bodyHtml = html`<div class="rpc-dirt-corr-row">${t(lang, 'health.strongestLink', { name: friendlyName(strongestEntity), r: strongestInfo.r.toFixed(2) })}</div>`;
  } else {
    const entries = Object.entries(byEntity);
    if (entries.length === 0) {
      bodyHtml = html`<div class="rpc-dirt-corr-row rpc-dirt-corr-row--muted">${t(lang, 'health.collectingData')}</div>`;
    } else {
      // v3.3.0 CROSS-CORR — _CORR_MIN_SAMPLES threshold (verified against
      // source): correlation is only computed from 30 samples onwards;
      // below that, show progress toward it rather than nothing.
      bodyHtml = entries.map(([eid, info]) => {
        const nCount = typeof info?.n === 'number' ? info.n : 0;
        return html`<div class="rpc-dirt-corr-row rpc-dirt-corr-row--muted">${t(lang, 'health.corrProgress', { name: friendlyName(eid), count: nCount })}</div>`;
      });
    }
  }

  return html`
    <div class="rpc-health-divider"></div>
    <div class="rpc-dirt-corr">
      <div class="rpc-dock-label">${t(lang, 'health.dirtCorrelationLabel')}</div>
      ${bodyHtml}
    </div>
  `;
}

/** The last error (resolved), the anomaly banner and the health score line
 *  with its details toggle — the top of the Care tab. */
export function renderHealthTop(
  hass: HomeAssistant, config: CardConfig, caps: RobotCapabilities, robotName: string, state: HealthZoneState,
): Part {
  if (config.show_health === false) return nothing;
  const n = robotName;
  const lang = resolveLang(hass.language);
  let lastErrorHtml: Part = nothing;
  {
    // v3.0: live-error test shared with header and alert (robot-model.ts).
    const activeError = errorRole(hass, n).active;
    const errSensor = robot(hass, n).st('sensor', 'last_error_code');
    if (!activeError
        && errSensor
        && errSensor.state !== '0'
        && errSensor.state !== ''
        && errSensor.state !== 'unknown'
        && errSensor.state !== 'unavailable') {
      // The same name as the header and the note while it was active
      // (errorRole): last_error_code's `label` from Roomba+ 4.8.0b4, else
      // its `description`.
      const { label: lbl, description: desc } = errSensor.attributes;
      const name = typeof lbl === 'string' && lbl.trim() ? lbl
        : typeof desc === 'string' && desc ? desc : t(lang, 'alert.errorFallback', { code: errSensor.state });
      const label = name;
      const atState = robot(hass, n).st('sensor', 'last_error_at')?.state;
      const ago = (atState && atState !== 'unknown' && atState !== 'unavailable')
        ? timeSince(atState, hass.language)
        : '';
      const agoSuffix = ago ? t(lang, 'health.lastErrorAgoSuffix', { ago: ago }) : '';
      lastErrorHtml = html`
        <div class="rpc-last-error-info">${t(lang, 'health.lastError', { label, agoSuffix })}</div>
      `;
    }
  }
  return html`${renderAnomalyBanner(hass, n)}${lastErrorHtml}${renderHealthScore(hass, caps, n, state.healthDetailsExpanded)}`;
}

/** Overdue rooms, with the way into the clean dialog. */
export function renderHealthRooms(
  hass: HomeAssistant, config: CardConfig, caps: RobotCapabilities, robotName: string, state: HealthZoneState,
): Part {
  if (config.show_health === false) return nothing;
  return renderRoomsOverdue(hass, caps, robotName, state);
}

/**
 * The details: battery health, coverage, energy, mop settings, dock
 * counters, dirt correlation, navigation. Behind "Show details" where the
 * robot has a health score (decision D6: one line over the parts), shown
 * as they are where it has none.
 */
export function renderHealthDetails(
  hass: HomeAssistant, config: CardConfig, caps: RobotCapabilities, robotName: string, state: HealthZoneState,
): Part {
  if (config.show_health === false) return nothing;
  if (caps.hasRobotHealthScore && robot(hass, robotName).st('sensor', 'robot_health_score') && !state.healthDetailsExpanded) return nothing;
  const n = robotName;
  const lang = resolveLang(hass.language);
  // F6a — Battery capacity retention bar (v2.1+, no reset button — it's a health indicator)
  // Separated from the consumable/battery bars above by a thin divider.
  // Separator is only emitted if at least one of the two new bars actually renders.
  let retentionBarHtml: Part = nothing;
  if (caps.hasBatteryRetention) {
    const retEntity = robot(hass, n).st('sensor', 'battery_capacity_retention');
    if (retEntity && retEntity.state !== 'unavailable' && retEntity.state !== 'unknown') {
      const retPct = Math.round(parseFloat(retEntity.state));
      if (!isNaN(retPct)) {
        const colour = retPct > 85 ? 'var(--rpc-green)' : retPct > 70 ? 'var(--rpc-amber)' : 'var(--rpc-red)';
        const cyclesEntity = robot(hass, n).st('sensor', 'battery_cycles');
        const cyclesVal    = cyclesEntity ? parseInt(cyclesEntity.state, 10) : NaN;
        const cycleText    = !isNaN(cyclesVal) ? t(lang, 'health.chargeCycles', { count: cyclesVal }) : '';

        let eolHtml: Part = nothing;
        if (caps.hasBatteryEol) {
          const eolEntity = robot(hass, n).st('sensor', 'estimated_battery_eol');
          if (eolEntity && eolEntity.state !== 'unavailable' && eolEntity.state !== 'unknown') {
            const eolDays = parseInt(eolEntity.state, 10);
            if (!isNaN(eolDays)) {
              eolHtml = eolDays > 0
                ? html`<div class="rpc-retention-eol">${t(lang, 'health.batteryLifeRemaining', { days: eolDays })}</div>`
                : html`<div class="rpc-retention-eol rpc-retention-eol--warn">${t(lang, 'health.batteryEol')}</div>`;
            }
          }
        }

        const isOpen = state.openPopover === 'retention';
        const popover = isOpen ? html`
          <div class="rpc-popover">
            <div class="rpc-popover-header">
              <span>${t(lang, 'health.batteryHealthTitle')}</span>
              <button class="rpc-popover-close" data-close="retention" aria-label="${t(lang, 'history.close')}">×</button>
            </div>
            <div class="rpc-popover-divider"></div>
            <div class="rpc-popover-body">
              <div>${t(lang, 'health.originalCapacity', { pct: retPct })}</div>
              ${cycleText ? html`<div class="rpc-popover-sub">${cycleText}</div>` : nothing}
              ${eolHtml}
            </div>
            <div class="rpc-popover-sub">${t(lang, 'health.batteryReplacedInParts')}</div>
          </div>` : nothing;

        // v2.0.2 bug fix (UX report): this row previously omitted the
        // rpc-bar-hours placeholder that Filter/Brush always include
        // (their "Xh" remaining text), so its flex-1 track expanded wider
        // than theirs and the percentage column landed in a different
        // horizontal position — even though the percentage itself was
        // correctly computed. An empty span with the same class reserves
        // the identical 30px slot regardless of content, aligning the
        // track width and percent column with every other bar in this tab.
        retentionBarHtml = html`
          <div class="rpc-bar-row" data-bar="retention" role="button" aria-expanded="${isOpen}" tabindex="0"
               aria-label="${t(lang, 'health.batHealthAriaLabel', { pct: retPct })}">
            <span class="rpc-bar-label">${t(lang, 'health.batHealthLabel')}</span>
            <div class="rpc-bar-track"><div class="rpc-bar-fill" style="width:${retPct}%;background:${colour}"></div></div>
            <span class="rpc-bar-pct" style="color:${colour}">${retPct}%</span>
            <span class="rpc-bar-hours"></span>
          </div>
          ${popover}`;
      }
    }
  }

  // F6a — Coverage percentage bar (v2.1+)
  let coverageBarHtml: Part = nothing;
  if (caps.hasCoveragePct) {
    // v2.5.0 F5: `coverage_pct` attribute on cleaning_performance (the
    // standalone recent_coverage_pct sensor was removed in integration v3.0).
    // It is the last mission's area against the 60-day typical (p75), so it
    // can exceed 100 — the bar is clamped, the number is not.
    const perfEntity = robot(hass, n).st('sensor', 'cleaning_performance');
    const covRaw = perfEntity?.attributes?.coverage_pct;
    if (perfEntity && typeof covRaw === 'number' && Number.isFinite(covRaw)) {
      const missionCountEntity = robot(hass, n).st('sensor', 'missions_last_30d');
      const missionCount       = missionCountEntity ? parseInt(missionCountEntity.state, 10) : NaN;
      if (isNaN(missionCount) || missionCount < 10) {
        coverageBarHtml = html`
          <div class="rpc-bar-row rpc-bar-row--static">
            <span class="rpc-bar-label">${t(lang, 'health.coverageLabel')}</span>
            <span class="rpc-coverage-building">${t(lang, 'health.buildingHistory')}</span>
          </div>`;
      } else {
        const covPct = Math.max(0, Math.round(covRaw));
        const covBar = Math.min(100, covPct);
        {
          const colour  = covPct >= 85 ? 'var(--rpc-green)' : covPct >= 65 ? 'var(--rpc-amber)' : 'var(--rpc-red)';
          const isOpen  = state.openPopover === 'coverage';
          const missionText = !isNaN(missionCount)
            ? t(lang, 'health.basedOnMissions', { count: missionCount })
            : '';
          const popover = isOpen ? html`
            <div class="rpc-popover">
              <div class="rpc-popover-header">
                <span>${t(lang, 'health.floorCoverageTitle')}</span>
                <button class="rpc-popover-close" data-close="coverage" aria-label="${t(lang, 'history.close')}">×</button>
              </div>
              <div class="rpc-popover-divider"></div>
              <div class="rpc-popover-body">
                <div>${t(lang, 'health.floorAreaCovered', { pct: covPct })}</div>
                ${missionText ? html`<div class="rpc-popover-sub">${missionText}</div>` : nothing}
                <div class="rpc-popover-sub">${t(lang, 'health.lowCoverageNote')}</div>
              </div>
            </div>` : nothing;
          coverageBarHtml = html`
            <div class="rpc-bar-row" data-bar="coverage" role="button" aria-expanded="${isOpen}" tabindex="0"
                 aria-label="${t(lang, 'health.coverageAriaLabel', { pct: covPct })}">
              <span class="rpc-bar-label">${t(lang, 'health.coverageLabel')}</span>
              <div class="rpc-bar-track"><div class="rpc-bar-fill" style="width:${covBar}%;background:${colour}"></div></div>
              <span class="rpc-bar-pct" style="color:${colour}">${covPct}%</span>
              <span class="rpc-bar-hours">${t(lang, 'health.lastMissionText')}</span>
            </div>
            ${popover}`;
        }
      }
    }
  }

  // Only emit the separator when at least one new bar rendered
  const retentionHtml = (retentionBarHtml !== nothing || coverageBarHtml !== nothing)
    ? html`<div class="rpc-health-battery-sep"></div>${retentionBarHtml}${coverageBarHtml}`
    : nothing;

  // F14 — Lifetime energy consumption (integration v2.4 F12e)
  let energyHtml: Part = nothing;
  if (caps.hasEnergyConsumption) {
    const energyEntity = robot(hass, n).st('sensor', 'total_energy_consumed');
    if (energyEntity && energyEntity.state !== 'unavailable' && energyEntity.state !== 'unknown') {
      const kwh = parseFloat(energyEntity.state);
      if (!isNaN(kwh)) {
        const cyclesEntity = robot(hass, n).st('sensor', 'battery_cycles');
        const cyclesVal    = cyclesEntity ? parseInt(cyclesEntity.state, 10) : NaN;
        const isOpen = state.openPopover === 'energy';
        const cyclesSuffix = !isNaN(cyclesVal) ? t(lang, 'health.energyCyclesSuffix', { cycles: cyclesVal }) : '';
        const popover = isOpen ? html`
          <div class="rpc-popover">
            <div class="rpc-popover-header">
              <span>${t(lang, 'health.energyTitle')}</span>
              <button class="rpc-popover-close" data-close="energy" aria-label="${t(lang, 'history.close')}">×</button>
            </div>
            <div class="rpc-popover-divider"></div>
            <div class="rpc-popover-body">
              <div>${t(lang, 'health.energyUsed', { kwh: kwh.toFixed(1), cyclesSuffix })}</div>
              <div class="rpc-popover-sub">${t(lang, 'health.energyEstimateNote')}</div>
              <div class="rpc-popover-sub">${t(lang, 'health.energyDashboardNote')}</div>
            </div>
          </div>` : nothing;
        energyHtml = html`
          <div class="rpc-bar-row" data-bar="energy" role="button" aria-expanded="${isOpen}" tabindex="0"
               aria-label="${t(lang, 'health.energyAriaLabel', { kwh: kwh.toFixed(1) })}">
            <span class="rpc-bar-label">${t(lang, 'health.energyLabel')}</span>
            <span class="rpc-energy-val">${t(lang, 'health.energyLifetime', { kwh: kwh.toFixed(1) })}</span>
          </div>
          ${popover}`;
      }
    }
  }

  // Wave A4 — Braava pad type + intensity row
  let mopConfigHtml: Part = nothing;
  if (caps.isMop) {
    const padType   = robot(hass, n).st('sensor', 'mop_pad');
    const mopBehav  = caps.hasMopBehavior ? robot(hass, n).st('sensor', 'mop_behavior') : null;
    const parts: string[] = [];
    // v2.5.0 F6: slugs (`reusable_wet`, `standard`) — integration's text.
    if (padType  && padType.state  !== 'unknown' && padType.state  !== 'unavailable') parts.push(formatState(hass, (robot(hass, n).id('sensor', 'mop_pad') ?? '')));
    if (mopBehav && mopBehav.state !== 'unknown' && mopBehav.state !== 'unavailable') parts.push(t(lang, 'health.mopIntensity', { state: formatState(hass, (robot(hass, n).id('sensor', 'mop_behavior') ?? '')) }));
    if (parts.length) {
      mopConfigHtml = html`
        <div class="rpc-health-divider"></div>
        <div class="rpc-mop-config">${parts.join(' · ')}</div>
      `;
    }
  }

  const parts = [retentionHtml, energyHtml, mopConfigHtml, renderDockHealth(hass, n),
    renderDirtCorrelation(hass, caps, n), renderNavHealth(hass, caps, n, state.navDetailsExpanded)].filter(x => x !== nothing);
  return parts.length ? html`<div class="rpc-care-details">${parts}</div>` : nothing;
}

/** Everything of this file in the Care tab's order — for tests and for a
 *  reader that wants the non-maintenance part at once. */
export function renderHealthZone(
  hass: HomeAssistant, config: CardConfig, caps: RobotCapabilities, robotName: string, state: HealthZoneState,
): TemplateResult {
  return html`${renderHealthTop(hass, config, caps, robotName, state)}${renderHealthRooms(hass, config, caps, robotName, state)}${renderHealthDetails(hass, config, caps, robotName, state)}`;
}
