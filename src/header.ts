/**
 * header.ts — the persistent header (v2.0), honest since v3.1 (J1).
 *
 * The header answers "is everything fine, and what is it doing?" in one
 * sentence, then gives the one or two actions that make sense now.
 *
 * v3.1 (U1–U7, U21, U33): the sentence follows the P6 ranking
 *
 *   problem > blocked > offline > active > station > ready
 *
 * Up to 3.0.3 the header read only the vacuum state: a Classic robot with a
 * full bin showed a green "✓ Docked" while its start would fail, and the
 * Prime start block stood beneath the green check. Now:
 *
 * - **problem** — an error: its title, what to do, where (once), and
 *   "Locate" beside "Retry"; none of the mission context lines.
 * - **blocked** — the robot rests and a start would not go: bin full or
 *   missing, a Prime fault, a Classic start waiting for blocking sensors.
 * - **offline** — the integration has not heard from the robot.
 * - **active / station** — cleaning, returning, paused, recharging; the
 *   dock emptying the bin or washing the pad.
 * - **ready** — the only state with the green check.
 *
 * The battery level is always beside the name. A chip "⚠ n" counts what the
 * Care tab has to say and opens it. The remaining time is an estimate and
 * says so ("about"), the progress bar follows the integration's
 * `mission_progress` where it exists — one number, not two. The area shows
 * once. The rooms last cleaned are a line of text, not chips that looked
 * selectable. The firmware note is quiet. The sentence is a live region.
 *
 * Split into `headerModel()` (pure, what to say) and `renderHeader()`
 * (lit-html, how it looks): the model is tested without a DOM.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { robot } from './registry.js';
import { statusRole, errorRole, readinessRole, connectivityRole, batteryRole } from './robot-model.js';
import { HomeAssistant, CardConfig, RobotCapabilities, DaySummary } from './types.js';
import { timeSince, formatState, areaSqftFromEntity, isMetricSystem, whenText } from './utils.js';
import { PHASE, STATION_PHASES } from './slugs.js';
import { trackerId, zoneSelectId } from './entity-ids.js';
import { schedulePause } from './schedules.js';
import { t, resolveLang } from './i18n/index.js';

type Lang = string;
import { icon, batteryMdi } from './icons.js';

type VacuumState = 'cleaning' | 'paused' | 'returning' | 'docked' | 'idle' | 'error' | 'unavailable';

/** What the header needs to know about running service calls. */
export interface OpsView {
  pending(key: string): boolean;
  busy(key: string): boolean;
  slow(key: string): boolean;
  anyPending(keys?: string[]): boolean;
  error(): { key: string; message: string } | null;
}

/** Operation keys the header's buttons run under. */
export const HEADER_OPS = ['start', 'pause', 'resume', 'return_home', 'stop', 'locate', 'retry', 'clean-run', 'cancel-waiting', 'skip-room', 'retry-rooms'];

export interface HeaderProps {
  hass: HomeAssistant;
  config: CardConfig;
  caps: RobotCapabilities;
  robotName: string;
  todayMissionCount: number | null;
  missionData: DaySummary[] | null;
  /** v3.2 (R1, E1): the robot has rooms to choose from — "Choose…" opens
   *  the clean dialog beside "Whole home". */
  canChoose: boolean;
  /** v2.1.0: the robot shown (multi-robot); falls back to config.entity. */
  activeRobot?: string;
  ops: OpsView;
  /** v3.1: what the Care tab has to say (`collectAlerts`, category health). */
  attentionCount: number;
  /** v3.2 (R4): the rooms the card sent, in order, while that run lasts
   *  (active-room-run.ts) — shown until the integration reports its own. */
  sentRun?: string[] | null;
  /** v3.5 (S1): the room whose "Skip" waits for its second tap. */
  skipArmed?: string | null;
  /** v3.5: a Prime robot without the skip button takes the command itself —
   *  only with a Roomba+ that did not have the button for Prime yet. */
  skipByCommand?: boolean;
  /** v3.5 (I38): Roomba+ finds a room to skip by name on the run's own map. */
  skipNameOnRunMap?: boolean;
  /** v3.5: a skip was just sent; the robot needs a moment to move on. */
  skipLocked?: boolean;
}

export type RunStepState = 'sent' | 'completed' | 'operating' | 'pending' | 'skipped';
export interface RunLine {
  /** `sent`: the order as sent; `observed`: as the integration follows it. */
  source: 'sent' | 'observed';
  steps: { room: string; state: RunStepState }[];
}

export type Rank = 'unavailable' | 'problem' | 'blocked' | 'offline' | 'active' | 'station' | 'ready';
export type Tone = 'error' | 'warn' | 'active' | 'ok' | 'muted';

export interface HeaderAction {
  action: string;
  label: string;
  mdi: string;
  emoji: string;
  primary?: boolean;
  /** v3.2: "Choose…" opens a dialog. */
  haspopup?: boolean;
}

export interface HeaderModel {
  name: string;
  isMop: boolean;
  vacState: VacuumState;
  rank: Rank;
  tone: Tone;
  sentence: string;
  /** Lines under the sentence that belong to it (error what-to-do, the
   *  modes still possible, what a start waits for). */
  details: string[];
  /** At most two lines of context (where it cleans, last cleaned, next run). */
  context: string[];
  progressPct: number | null;
  /** v3.2 (R4): the room order of the run. */
  run: RunLine | null;
  /** v3.5 (S1): the room that can be skipped now. `named`: the button may
   *  say which; `by`: how it is sent; `note`: said before the second tap. */
  skip: { room: string; by: 'button' | 'name' | 'command'; named: boolean; note: 'last' | 'estimate' | null } | null;
  metrics: string[];
  battery: { level: number; charging: boolean; low: boolean } | null;
  attention: number;
  firmware: string | null;
  cloudOffline: boolean;
  actions: HeaderAction[];
}

function st(hass: HomeAssistant, entityId: string): string {
  return hass.states[entityId]?.state ?? 'unavailable';
}

const known = (s: string | undefined): s is string => !!s && s !== 'unavailable' && s !== 'unknown';

function formatArea(sqft: number, unit: 'auto' | 'sqft' | 'm2', isMetric: boolean, locale: string): string {
  const useMetric = unit === 'm2' || (unit === 'auto' && isMetric);
  const n = useMetric ? Math.round(sqft * 0.0929) : Math.round(sqft);
  return `${formatNumber(n, locale)} ${useMetric ? 'm²' : 'ft²'}`;
}

function formatNumber(n: number, locale: string): string {
  try { return new Intl.NumberFormat(locale).format(n); } catch { return String(n); }
}

/**
 * Whether a mission cleaned: every completed one, and one with another
 * result that ran — at least a minute, and a cleaned area that is not
 * zero where the record has one (v3.0.2, #40).
 */
export function missionCleaned(m: { result: string; duration_min: number | null; run_min?: number | null; area_sqft?: number | null }): boolean {
  if (m.result === 'completed') return true;
  const mins = typeof m.run_min === 'number' ? m.run_min : m.duration_min;
  if (typeof mins !== 'number' || !Number.isFinite(mins) || mins < 1) return false;
  return !(typeof m.area_sqft === 'number' && m.area_sqft <= 0);
}

/** F1: "X ago" for the most recent mission that cleaned. */
export function lastCleanedAgo(missionData: DaySummary[] | null, locale: string): string | null {
  if (!missionData) return null;
  for (let i = missionData.length - 1; i >= 0; i--) {
    const day = missionData[i];
    if (day.missions && day.missions.length > 0) {
      for (let j = day.missions.length - 1; j >= 0; j--) {
        const m = day.missions[j];
        if (missionCleaned(m)) return timeSince(m.started_at, locale);
      }
    } else if (day.completed > 0) {
      // Older integrations: days without mission detail. Noon of that day.
      return timeSince(day.date + 'T12:00:00', locale);
    }
  }
  return null;
}

/** v3.0.3 (C9): the ordinal for `header.missionToday`. English writes the
 *  suffix ("2nd"); every other language's text carries its own marker after
 *  the bare number ("{ordinal}. Mission", "{ordinal}e mission"). */
export function ordinal(n: number, lang = 'en'): string {
  if (lang !== 'en') return String(n);
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

/** The next scheduled run: Classic `next_clean` (timestamp), else the
 *  schedule calendar's next event (both generations). */
export function nextRun(hass: HomeAssistant, n: string, locale: string, now = Date.now()): string | null {
  // v3.4 (review P2): a paused schedule has no next run — `next_clean`
  // does not know the pause, the Plan tab says "Paused".
  if (schedulePause(hass, n).held) return null;
  const R = robot(hass, n);
  const nextSensor = R.st('sensor', 'next_clean');
  // Roomba+ 4.9.0b2: `next_clean` is `unknown` while the schedule is held,
  // with `held: true` — then the calendar's next event is no run either.
  if (nextSensor?.attributes?.held === true) return null;
  const next = nextSensor?.state;
  let when: Date | null = known(next) ? new Date(next) : null;
  // The sensor is an instant: shown in HA's time zone. The calendar's
  // `start_time` is HA's local wall time without offset ("YYYY-MM-DD
  // HH:MM:SS"): read and shown as wall time, no zone either way.
  let timeZone: string | undefined = hass.config?.time_zone;
  if (!when || Number.isNaN(when.getTime())) {
    const cal = R.st('calendar', 'schedule');
    const start = cal?.state === 'off' ? cal.attributes?.start_time : undefined;
    when = typeof start === 'string' ? new Date(start.replace(' ', 'T')) : null;
    timeZone = undefined;
  }
  if (!when || Number.isNaN(when.getTime()) || when.getTime() < now) return null;
  // v3.4: "Tomorrow, 08:30" — the same words as the Plan tab.
  try {
    return whenText(when, locale, timeZone, now);
  } catch {
    return when.toLocaleString();
  }
}

/** What the header says, without markup. */
export function headerModel(props: HeaderProps): HeaderModel {
  const { hass, config, caps, robotName: n, todayMissionCount } = props;
  const lang = resolveLang(hass.language);
  const locale = hass.language || 'en';
  const entityId = props.activeRobot ?? config.entity;
  // v3.0.3 (C13): `unknown` is shown and handled as unavailable.
  const rawState = st(hass, entityId);
  const vacState = (rawState === 'unknown' ? 'unavailable' : rawState) as VacuumState;
  const attrs = hass.states[entityId]?.attributes ?? {};
  const isMetric = isMetricSystem(hass);
  const unit = config.area_unit ?? 'auto';
  const unavailable = vacState === 'unavailable';

  const R = robot(hass, n);
  const status = statusRole(hass, n, R);
  const err = errorRole(hass, n, R);
  const ready = readinessRole(hass, n, R);
  const conn = connectivityRole(hass, n, R);
  const battery = batteryRole(hass, n, R);

  // A Prime dock working while the phase still reads `charging` reports it
  // on the vacuum (`dock_activity`) — used as the phase then.
  const rawPhase = status.phase;
  const phase = (STATION_PHASES.has(rawPhase) || rawPhase === PHASE.EMPTYING_BIN || !status.dockActivityPhase)
    ? rawPhase : status.dockActivityPhase;
  const isStation = STATION_PHASES.has(phase);
  const isEmptyingBin = phase === PHASE.EMPTYING_BIN;
  const missionActive = R.st('binary_sensor', 'mission_active')?.state === 'on';

  const expireRaw = R.st('sensor', 'mission_expire_time')?.state ?? '';
  const expire = known(expireRaw) ? new Date(expireRaw) : null;
  const hasETA = !!expire && !Number.isNaN(expire.getTime()) && expire > new Date();
  const resumeMin = hasETA ? Math.max(1, Math.round((expire!.getTime() - Date.now()) / 60000)) : null;

  // A robot charging in the middle of a mission reports `paused` (both
  // generations) or `docked` (older Classic).
  const onDock = vacState === 'docked' || vacState === 'paused';
  let recharging = false;
  if (phase === PHASE.CHARGING_MID_MISSION && onDock) recharging = true;
  else if (caps.hasMissionActive) recharging = missionActive && (vacState === 'docked' || (vacState === 'paused' && phase === PHASE.CHARGING));
  else {
    const recharge = st(hass, R.id('sensor', 'mission_recharge_time') ?? '');
    recharging = vacState === 'docked' && known(recharge) && known(expireRaw) && hasETA;
  }

  const resting = (vacState === 'docked' || vacState === 'idle') && !recharging && !isEmptyingBin && !isStation;
  const isError = vacState === 'error' || err.active;

  // ── rank and sentence ──
  let rank: Rank;
  let tone: Tone;
  let sentence = '';
  let waitShown = false;
  // I34: a start with `min_battery` waits for the battery (`battery`) or,
  // once the battery covers it, for the robot (`ready`, Roomba+ 4.9.0rc4).
  const waitsWithBattery = ready.waitingStart?.waitingFor === 'battery' || ready.waitingStart?.waitingFor === 'ready';
  const details: string[] = [];

  if (unavailable) {
    rank = 'unavailable'; tone = 'muted'; sentence = t(lang, 'header.stateUnavailable');
  } else if (isError && vacState !== 'error' && err.partiallyOperable && (err.title || err.code)) {
    // Prime: a fault that leaves one mode working (a mop pad problem, the
    // robot can still vacuum) — a start is limited, nothing is broken.
    rank = 'blocked'; tone = 'warn';
    sentence = err.title ?? t(lang, 'header.errorLabel', { code: err.code ?? '', desc: t(lang, 'header.unknownError') });
    const modes = modesLine(err.availableModes, lang);
    if (modes) details.push(modes);
  } else if (isError) {
    rank = 'problem'; tone = 'error';
    if (err.title || err.code) {
      sentence = err.title
        ? (err.code ? t(lang, 'header.errorLabel', { code: err.code, desc: err.title }) : err.title)
        : t(lang, 'header.errorLabel', { code: err.code ?? '', desc: t(lang, 'header.unknownError') });
      if (err.description) details.push(err.description);
      if (err.action) details.push(err.action);
      const modes = modesLine(err.partiallyOperable ? err.availableModes : [], lang);
      if (modes) details.push(modes);
    } else {
      sentence = t(lang, 'header.robotErrorCheckApp');
    }
    // Where it happened — once (U7: up to 3.0.3 twice, as "Zone:" and 📍).
    const zone = st(hass, R.id('sensor', 'last_error_zone') ?? '');
    if (known(zone)) details.push(t(lang, 'header.errorWhere', { zone }));
  } else if (resting && (ready.bin || ready.startBlock || ready.startQueued || ready.handoff || waitsWithBattery)) {
    rank = 'blocked'; tone = 'warn';
    if (ready.startBlock) {
      sentence = ready.startBlock.reason ?? t(lang, 'header.startBlocked');
      details.push(ready.startBlock.availableModes.length === 0
        ? t(lang, 'header.noModePossible') : modesLine(ready.startBlock.availableModes, lang));
    } else if (ready.bin === 'missing') {
      sentence = t(lang, 'header.binMissing');
    } else if (ready.bin === 'full') {
      sentence = t(lang, 'header.binFull');
    } else if (waitsWithBattery && ready.waitingStart) {
      // I34: a start waits until the battery covers it. Nothing is wrong;
      // it goes by itself, or the user cancels it.
      const w = ready.waitingStart;
      tone = 'active';
      waitShown = true;
      // Roomba+ also waits for the robot (map work, not ready) and for a
      // mission to end; with the battery already enough, that is what it
      // waits for.
      // Since 4.9.0rc4 Roomba+ says `ready` for that itself; before, it said
      // `battery` there too.
      sentence = w.waitingFor === 'ready' || (w.neededBattery !== null && battery && battery.level >= w.neededBattery)
        ? t(lang, 'header.startWaitsReady')
        : w.neededBattery !== null && battery
          ? t(lang, 'header.startWaitsBattery', { needed: w.neededBattery, battery: battery.level })
          : t(lang, 'header.startWaitsBatteryPlain');
      if (w.rooms.length) details.push(w.rooms.join(', '));
      const until = w.until ? new Date(w.until) : null;
      if (until && !Number.isNaN(until.getTime())) {
        let when: string;
        try { when = whenText(until, locale, hass.config?.time_zone); } catch { when = until.toLocaleString(); }
        details.push(t(lang, 'header.waitsUntil', { time: when }));
      }
    } else if (!ready.startQueued && ready.handoff === 'robot') {
      // The robot's own reason, in the integration's words where the
      // readiness sensor has one.
      sentence = ready.notReady ? formatState(hass, ready.notReady.entityId, ready.notReady.slug) : t(lang, 'header.robotNotReady');
    } else if (!ready.startQueued) {
      // The map after a mission, or the last seconds of the hold: a start
      // now would be dropped. Not a problem, it passes by itself.
      tone = 'active';
      sentence = t(lang, ready.handoff === 'map' ? 'header.savingMap' : 'header.readySoon');
    } else {
      const ids = R.st('binary_sensor', 'start_blocked')?.attributes?.blocking_entities;
      const names = Array.isArray(ids)
        ? ids.map(id => String(hass.states[String(id)]?.attributes?.friendly_name ?? id)).join(', ') : '';
      sentence = names ? t(lang, 'header.startQueued', { names }) : t(lang, 'header.startQueuedNoNames');
    }
  } else if (conn.state === 'no_contact' || conn.state === 'robot_offline') {
    rank = 'offline'; tone = 'muted';
    sentence = conn.state === 'no_contact' ? t(lang, 'header.stateNoContact') : t(lang, 'header.connectivityRobotOffline');
  } else if (isEmptyingBin || (isStation && vacState !== 'cleaning')) {
    rank = 'station'; tone = 'active';
    sentence = isEmptyingBin ? t(lang, 'header.stateEmptyingBin')
      : (status.phaseId ? formatState(hass, status.phaseId, phase) : phase);
  } else if (recharging) {
    rank = 'active'; tone = 'active';
    sentence = resumeMin !== null
      ? t(lang, 'header.stateRechargingResuming', { min: resumeMin })
      : t(lang, 'header.stateRechargingContinues');
  } else if (vacState === 'cleaning') {
    rank = 'active'; tone = 'active';
    sentence = status.cleaningMode && status.cleaningModeId
      ? formatState(hass, status.cleaningModeId, status.cleaningMode)
      : (status.cleaningMode === 'mopping' || (!status.cleaningMode && caps.isMop))
        ? t(lang, 'header.stateMopping') : t(lang, 'header.stateCleaning');
  } else if (vacState === 'paused') {
    rank = 'active'; tone = 'active'; sentence = t(lang, 'header.statePaused');
  } else if (vacState === 'returning') {
    rank = 'active'; tone = 'active'; sentence = t(lang, 'header.stateReturning');
  } else {
    rank = 'ready'; tone = 'ok';
    sentence = vacState === 'docked' ? t(lang, 'header.stateDocked') : t(lang, 'header.stateIdle');
  }

  // ── context (never in a problem: the error says what matters) ──
  const context: string[] = [];
  const metrics: string[] = [];
  let progressPct: number | null = null;
  if (rank === 'active' && (vacState === 'cleaning' || recharging)) {
    const mp = caps.hasMissionProgressSensor ? R.st('sensor', 'mission_progress') : undefined;
    const pct = mp && known(mp.state) ? parseFloat(mp.state) : NaN;
    const parts: string[] = [];
    const room = (mp?.attributes?.current_room as string | undefined) ?? trackerRoom(hass, n, caps);
    if (room) parts.push(room);
    else if (!mp && typeof attrs.mission_destination === 'string' && attrs.mission_destination) {
      parts.push(t(lang, 'header.targeting', { room: attrs.mission_destination }));
    }
    if (!Number.isNaN(pct)) parts.push(`${Math.round(pct)} %`);
    const total = todayMissionCount !== null ? todayMissionCount + 1 : null;
    if (total !== null && total > 1) parts.push(t(lang, 'header.missionToday', { ordinal: ordinal(total, lang) }));
    if (parts.length) context.push(parts.join(' · '));
    const durationMin = mp?.attributes?.mission_duration_min;
    const rechargeMin = mp?.attributes?.recharge_min;
    if (typeof durationMin === 'number' && typeof rechargeMin === 'number' && rechargeMin > 0) {
      context.push(t(lang, 'header.durationWithRecharge', { duration: Math.round(durationMin), recharge: Math.round(rechargeMin) }));
    }

    if (vacState === 'cleaning') {
      const elapsed = typeof attrs.mission_elapsed_min === 'number' ? attrs.mission_elapsed_min : null;
      const avgRaw = parseFloat(st(hass, R.id('sensor', 'average_mission_time') ?? ''));
      const estimate = Number.isNaN(avgRaw) || avgRaw <= 0 ? null : avgRaw;
      if (!Number.isNaN(pct)) progressPct = Math.max(0, Math.min(100, pct));
      else if (elapsed !== null && estimate !== null) progressPct = Math.min((elapsed / estimate) * 100, 95);
      // v3.2: the time left from one source. With `mission_progress`, the
      // integration's own estimate — the one its percentage and the
      // `estimated_end_time` sensor come from (per room where it has the
      // rooms' times, else its mean) — and none while it has none. Only
      // without that sensor the card's own (average mission − elapsed).
      const intRemaining = mp?.attributes?.estimated_remaining_min;
      if (mp) {
        if (typeof intRemaining === 'number' && Number.isFinite(intRemaining) && intRemaining > 0) {
          const endSt = R.st('sensor', 'estimated_end_time')?.state;
          const end = known(endSt) ? new Date(endSt) : null;
          let endText: string | null = null;
          if (end && !Number.isNaN(end.getTime())) {
            try {
              endText = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', ...(hass.config?.time_zone ? { timeZone: hass.config.time_zone } : {}) }).format(end);
            } catch { endText = null; }
          }
          metrics.push(endText
            ? t(lang, 'header.remainingUntil', { min: Math.round(intRemaining), time: endText })
            : t(lang, 'header.remainingApprox', { min: Math.round(intRemaining) }));
        }
      } else if (elapsed !== null && estimate !== null && estimate > elapsed) {
        metrics.push(t(lang, 'header.remainingApprox', { min: Math.round(estimate - elapsed) }));
      }
      const area = typeof attrs.mission_area_sqft === 'number' ? attrs.mission_area_sqft : null;
      if (caps.hasArea && area !== null && area > 0) {
        metrics.push(t(lang, 'header.areaCleaned', { area: formatArea(area, unit, isMetric, locale) }));
      } else if (caps.hasArea) {
        const today = areaSqftFromEntity(hass.states[R.id('sensor', 'area_cleaned_today') ?? '']);
        if (!Number.isNaN(today) && today > 0) metrics.push(t(lang, 'header.areaToday', { area: formatArea(today, unit, isMetric, locale) }));
      }
    }
  } else if (rank === 'ready' || rank === 'blocked') {
    const ago = lastCleanedAgo(props.missionData, locale);
    const rooms = caps.hasCleanedRooms && Array.isArray(attrs.last_cleaned_rooms)
      ? (attrs.last_cleaned_rooms as unknown[]).map(String).filter(Boolean) : [];
    if (ago && rooms.length) context.push(t(lang, 'header.lastCleanedRooms', { time: ago, rooms: rooms.join(', ') }));
    else if (ago) context.push(t(lang, 'header.lastCleaned', { time: ago }));
    else if (rooms.length) context.push(t(lang, 'header.lastCleaned', { time: rooms.join(', ') }));
    else {
      // v3.0.3 (C11): the integration's last-mission time, not the
      // vacuum's `last_changed` (reset on every restart).
      const last = R.st('sensor', 'last_mission')?.state;
      if (last && !Number.isNaN(new Date(last).getTime())) context.push(t(lang, 'header.lastMission', { time: timeSince(last, locale) }));
    }
    const next = nextRun(hass, n, locale);
    if (next) context.push(t(lang, 'header.nextRun', { time: next }));
    if (caps.hasDemandBlocked && R.st('binary_sensor', 'demand_clean_blocked')?.state === 'on') {
      details.push(t(lang, 'header.demandBlocked'));
    }
    // I34: a waiting start Roomba+ gave up on, for ten minutes.
    if (ready.startGaveUp && !ready.waitingStart) {
      details.push(t(lang, ready.startGaveUp === 'max_wait' ? 'header.startGaveUpTime' : 'header.startGaveUpRobot'));
    }
  }

  // I34: a start waiting for the battery while the header says something
  // else (a mission, the bin): one line, so it is not forgotten.
  if (!waitShown && ready.waitingStart?.waitingFor === 'ready') {
    details.push(t(lang, 'header.startWaitsReady'));
  } else if (!waitShown && ready.waitingStart?.waitingFor === 'battery') {
    const need = ready.waitingStart.neededBattery;
    details.push(need !== null ? t(lang, 'header.startAlsoWaits', { needed: need }) : t(lang, 'header.startWaitsBatteryPlain'));
  }

  // ── firmware: 24 h after an update (v3.0.1, #32), quiet (U6) ──
  let firmware: string | null = null;
  if (caps.hasFirmware && R.st('binary_sensor', 'firmware_updated')?.state === 'on') {
    const ver = R.st('sensor', 'firmware_version')?.state;
    if (known(ver)) firmware = ver;
  }

  // ── v3.2 (R4): the run's order — observed (`current_room`'s room_states,
  // integration ≥ 4.6) while it runs, else what the card sent.
  let run: RunLine | null = null;
  const STEP: ReadonlySet<string> = new Set(['completed', 'operating', 'pending', 'skipped']);
  const observed = rank === 'active' ? R.st('sensor', 'current_room')?.attributes?.room_states : undefined;
  const steps = Array.isArray(observed)
    ? (observed as unknown[]).flatMap(x => {
        const o = x as { room?: unknown; state?: unknown };
        return typeof o?.room === 'string' && typeof o.state === 'string' && STEP.has(o.state)
          ? [{ room: o.room, state: o.state as RunStepState }] : [];
      })
    : [];
  if (steps.length) run = { source: 'observed', steps };
  else if (props.sentRun?.length && rank !== 'problem' && rank !== 'unavailable') {
    run = { source: 'sent', steps: props.sentRun.map(room => ({ room, state: 'sent' as const })) };
  }

  // v3.5 (S1): Roomba+'s own button, where the robot offers skipping and
  // while it cleans (`skip_room`); with an older Roomba+ a Prime robot takes
  // the command itself (confirmed on a Roomba Mini). Only with the run's order
  // known: the button is there on a whole-home run too, and refuses.
  const here = steps.findIndex(s => s.state === 'operating');
  const skipState = R.st('button', 'skip_room')?.state;
  // `current_room` is the integration's estimate from the clock unless the
  // robot's position gave it.
  // - Prime skips the room it is really in: named only where it was seen.
  // - Classic, seen: the button skips the room Roomba+ tracks, the one shown.
  // - Classic, estimated: by name, so that the room confirmed is the one left
  //   out: Roomba+ works the estimate out anew at the press, and the button
  //   could mean the next room already (before 4.9.1b7 also an earlier one).
  //   Two rooms of one name in the run: a name would not say which.
  //   Before 4.9.1b7 the name was looked up on the active map first, and ids
  //   repeat across maps — so only when that map has every room of the run.
  // Not on Classic in the last room, where Roomba+ sends the robot home
  // instead (Return to dock does that), nor without a next room: a run that
  // only collects the rooms it passes has none, and refuses.
  const cr = R.st('sensor', 'current_room')?.attributes;
  const seen = cr?.current_room_source === 'position';
  const last = here === steps.length - 1;
  const oneOfItsName = steps.filter(s => s.room === steps[here]?.room).length === 1;
  const onActiveMap = () => {
    const sel = zoneSelectId(hass, n);
    const names = sel ? hass.states[sel]?.attributes?.options : null;
    return Array.isArray(names) && steps.every(s => names.includes(s.room));
  };
  let skip: HeaderModel['skip'] = null;
  if (rank === 'active' && vacState === 'cleaning' && here >= 0 && skipState !== 'unavailable') {
    const room = steps[here].room;
    if (R.generation === 'prime') {
      if (skipState !== undefined || props.skipByCommand) {
        skip = { room, by: skipState !== undefined ? 'button' : 'command', named: seen, note: seen && last ? 'last' : null };
      }
    } else if (skipState !== undefined && !last && typeof cr?.next_room === 'string' && cr.next_room !== '' && (seen || (oneOfItsName && (props.skipNameOnRunMap || onActiveMap())))) {
      skip = { room, by: seen ? 'button' : 'name', named: true, note: seen ? null : 'estimate' };
    }
  }

  return {
    name: String(attrs.friendly_name ?? entityId),
    isMop: caps.isMop,
    vacState,
    rank,
    tone,
    sentence,
    details: details.filter(Boolean),
    context: context.slice(0, 2),
    progressPct,
    run,
    skip,
    metrics,
    battery: battery ? { ...battery, low: battery.level < 20 } : null,
    attention: props.attentionCount,
    firmware,
    cloudOffline: conn.state === 'cloud_offline',
    actions: headerActions({ props, lang, vacState, rank, recharging, isEmptyingBin, unavailable, waiting: !!ready.waitingStart }),
  };
}

const STEP_GLYPH: Record<Exclude<RunStepState, 'sent'>, string> = {
  completed: '✓', operating: '●', pending: '○', skipped: '⤼',
};
const STEP_WORD: Record<Exclude<RunStepState, 'sent'>, Parameters<typeof t>[1]> = {
  completed: 'header.runCompleted', operating: 'header.runOperating', pending: 'header.runPending', skipped: 'header.runSkipped',
};

/** "Sent: ① Kitchen → ② Hall" / "Order: ✓ Kitchen → ● Hall → ○ Bath". */
function renderRunLine(run: RunLine, lang: Lang): TemplateResult {
  return html`
    <div class="rpc-run-line">
      <span class="rpc-run-label" id="rpc-run-label">${t(lang, run.source === 'sent' ? 'header.runSent' : 'header.runOrder')}</span>
      <ol class="rpc-run" aria-labelledby="rpc-run-label">
        ${run.steps.map((s, i) => html`<li class="rpc-run-step rpc-run-step--${s.state}">${s.state === 'sent'
          ? html`<span class="rpc-room-num" aria-hidden="true">${i + 1}</span>`
          : html`<span class="rpc-run-glyph" aria-hidden="true">${STEP_GLYPH[s.state]}</span><span class="rpc-visually-hidden">${t(lang, STEP_WORD[s.state])}: </span>`}${s.room}</li>`)}
      </ol>
    </div>`;
}

/** "Skip Kitchen" — a skip cannot be taken back, so the second tap sends. */
function renderSkip(skip: NonNullable<HeaderModel['skip']>, armed: boolean, disabled: boolean, busy: boolean, lang: Lang): TemplateResult {
  const { room } = skip;
  const label = skip.named ? t(lang, armed ? 'header.skipConfirm' : 'header.skipRoom', { room })
    : t(lang, armed ? 'header.skipThisConfirm' : 'header.skipThis');
  const note = !armed || !skip.note ? '' : t(lang, skip.note === 'last' ? 'header.skipLastRoom' : 'header.skipEstimate');
  return html`
    <div class="rpc-skip-row">
      <button class="rpc-explain-btn${armed ? ' rpc-skip-armed' : ''}" data-skip-room=${room} data-skip-by=${skip.by} ?disabled=${disabled} aria-busy=${busy ? 'true' : 'false'} aria-live="polite">
        ${busy ? spinner() : icon('mdi:debug-step-over', '⤼')}<span>${label}</span></button>
      <span class="rpc-skip-note" role="status">${note}</span>
    </div>`;
}

function modesLine(modes: string[], lang: Lang): string {
  if (modes.length === 0 || (modes.includes('vacuum') && modes.includes('mop'))) return '';
  return t(lang, modes.includes('vacuum') ? 'header.onlyVacuumPossible' : 'header.onlyMopPossible');
}

/** The room the tracker reports while a mission runs (structured `room`
 *  attribute, integration ≥ 4.1); the state is a display text and is read
 *  only on old installs with a user-renamed `_position` tracker. */
function trackerRoom(hass: HomeAssistant, n: string, caps: RobotCapabilities): string | null {
  const tracker = caps.hasPositionTracker ? trackerId(hass, n) : null;
  if (!tracker) return null;
  const s = hass.states[tracker];
  const room = s?.attributes?.room;
  if (typeof room === 'string' && room.trim() !== '') return room;
  if (room === undefined && tracker.endsWith('_position')) {
    const legacy = s?.state;
    const sentinels = new Set(['Docked', 'Angedockt', 'Cleaning', 'Unterwegs', 'unknown', 'unavailable']);
    return legacy && !sentinels.has(legacy) ? legacy : null;
  }
  return null;
}

function supportsLocate(hass: HomeAssistant, entityId: string): boolean {
  const f = hass.states[entityId]?.attributes?.supported_features;
  return typeof f !== 'number' || (f & 512) !== 0;   // VacuumEntityFeature.LOCATE
}

function headerActions(a: {
  props: HeaderProps; lang: Lang; vacState: VacuumState; rank: Rank; recharging: boolean;
  isEmptyingBin: boolean; unavailable: boolean;
  /** I34: a start waits — Cancel comes first. */
  waiting?: boolean;
}): HeaderAction[] {
  const { props, lang, vacState, rank } = a;
  const { hass, config, caps } = props;
  const entityId = props.activeRobot ?? config.entity;
  const act = (action: string, key: Parameters<typeof t>[1], mdi: string, emoji: string, primary = false): HeaderAction =>
    ({ action, label: t(lang, key), mdi, emoji, primary });
  if (a.unavailable) return [];
  // A Classic dock can empty the bin in the middle of a mission while the
  // vacuum still reports cleaning: Pause stays. Otherwise no action means
  // anything while the dock works (10–20 s).
  if (a.isEmptyingBin && vacState !== 'cleaning') return [];
  if (rank === 'problem') {
    const out = [act('retry', 'header.retry', 'mdi:play', '▶', true)];
    if (supportsLocate(hass, entityId)) out.push(act('locate', 'header.locate', 'mdi:map-marker-radius', '📍'));
    out.push(act('return_home', 'header.returnHome', 'mdi:home-import-outline', '🏠'));
    return out;
  }
  // I34: a waiting start can be cancelled in any state that has room for a
  // button (a start queued during a mission waits for its end).
  const cancelWait = a.waiting ? [act('cancel-waiting', 'header.cancelWaiting', 'mdi:close', '✕')] : [];
  if (vacState === 'cleaning') {
    return [act('pause', 'header.pause', 'mdi:pause', '⏸', true), act('return_home', 'header.returnHome', 'mdi:home-import-outline', '🏠'), ...cancelWait];
  }
  if (a.recharging) return [act('return_home', 'header.cancelMission', 'mdi:close', '✕'), ...cancelWait];
  if (vacState === 'paused') {
    return [act('resume', 'header.resume', 'mdi:play', '▶', true),
      act('return_home', 'header.returnHome', 'mdi:home-import-outline', '🏠'),
      act('stop', 'header.stop', 'mdi:stop', '⏹')];
  }
  if (rank === 'offline') return [];
  if (vacState === 'returning') return cancelWait;
  const demandBlocked = caps.hasDemandBlocked && robot(hass, props.robotName).st('binary_sensor', 'demand_clean_blocked')?.state === 'on';
  const out = [act('start', demandBlocked ? 'header.startAnyway' : 'header.startFullClean', 'mdi:play', '▶', !a.waiting)];
  // I34: a waiting start is cancelled with Roomba+'s own action;
  // vacuum.stop and return_to_base leave it waiting.
  if (a.waiting) out.unshift(act('cancel-waiting', 'header.cancelWaiting', 'mdi:close', '✕', true));
  // v3.2 (E1): "Choose…" opens the clean dialog (rooms, favorites,
  // suggestions) — not in companion mode, where XVMC owns rooms.
  if (config.mode !== 'companion' && props.canChoose) {
    out.push({ ...act('open-clean', 'clean.choose', 'mdi:format-list-checks', '☰'), haspopup: true });
  }
  return out;
}

const TONE_MDI: Record<Tone, [string, string]> = {
  error: ['mdi:alert-circle', '⚠'],
  warn: ['mdi:alert', '⚠'],
  active: ['mdi:progress-clock', '●'],
  ok: ['mdi:check-circle', '✓'],
  muted: ['mdi:cloud-off-outline', '—'],
};

/** The header as a lit-html template. */
export function renderHeader(props: HeaderProps): TemplateResult {
  const m = headerModel(props);
  const lang = resolveLang(props.hass.language);
  const { ops } = props;
  const anyPending = ops.anyPending(HEADER_OPS);
  const waiting = HEADER_OPS.some(k => ops.slow(k));
  // v3.4 b3: a refused plan change shows in the plan editor, where it was tapped.
  const err0 = ops.error();
  const err = err0 && !err0.key.startsWith('plan:') ? err0 : null;
  const [toneMdi, toneEmoji] = TONE_MDI[m.tone];
  return html`
    <div class="rpc-header rpc-tone-${m.tone}">
      <div class="rpc-robot-identity">
        ${icon(m.isMop ? 'mdi:robot-mop' : 'mdi:robot-vacuum', m.isMop ? '🧹' : '🤖', 'rpc-robot-icon')}
        <span class="rpc-robot-name">${m.name}</span>
        ${m.battery ? html`<span class="rpc-battery${m.battery.low ? ' rpc-battery-low' : ''}"
            aria-label=${t(lang, 'header.battery', { level: m.battery.level })}>
            ${icon(batteryMdi(m.battery.level, m.battery.charging), '🔋', 'rpc-battery-icon')}<span aria-hidden="true">${m.battery.level} %</span></span>` : nothing}
        ${m.cloudOffline ? html`<span class="rpc-connectivity" title=${t(lang, 'header.connectivityCloudOffline')}>${icon('mdi:cloud-off-outline', '☁')}${t(lang, 'header.connectivityCloudOffline')}</span>` : nothing}
        ${m.attention > 0 ? html`<button class="rpc-attention" data-attention
            aria-label=${t(lang, 'header.attention', { count: m.attention })}>
            ${icon('mdi:alert-circle-outline', '⚠')}<span aria-hidden="true">${m.attention}</span></button>` : nothing}
      </div>
      <div class="rpc-state-row" role="status">
        <span class="rpc-state-dot">${icon(toneMdi, toneEmoji, 'rpc-state-icon')}</span>
        <span class="rpc-state-label">${m.sentence}</span>
      </div>
      ${m.details.map(d => html`<div class="rpc-state-detail">${d}</div>`)}
      ${m.progressPct !== null ? html`<div class="rpc-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow=${Math.round(m.progressPct)}><div class="rpc-progress-fill" style="width:${m.progressPct}%"></div></div>` : nothing}
      ${m.run ? renderRunLine(m.run, lang) : nothing}
      ${m.skip ? renderSkip(m.skip, props.skipArmed === m.skip.room, anyPending || !!props.skipLocked, ops.busy('skip-room'), lang) : nothing}
      ${m.context.map(c => html`<div class="rpc-context-line">${c}</div>`)}
      ${m.metrics.length ? html`<div class="rpc-context-line rpc-metrics">${m.metrics.join(' · ')}</div>` : nothing}
      ${m.firmware ? html`<div class="rpc-firmware-note" title=${m.firmware}>${t(lang, 'header.firmwareUpdatedTitle')}</div>` : nothing}
      ${m.actions.length ? html`<div class="rpc-actions">${m.actions.map(a => {
        const busy = ops.busy(a.action);
        return html`<button class="rpc-btn${a.primary ? ' rpc-btn-primary' : ''}${busy ? ' rpc-btn-loading' : ''}"
          data-action=${a.action}
          ?disabled=${anyPending && a.action !== 'open-clean'}
          aria-busy=${busy ? 'true' : 'false'}
          aria-haspopup=${a.haspopup ? 'dialog' : nothing}>
          ${busy ? spinner() : icon(a.mdi, a.emoji)}<span>${a.label}</span>
        </button>`;
      })}</div>` : nothing}
      ${err ? html`<div class="rpc-send-error" role="alert">${err.message}</div>`
        : waiting ? html`<div class="rpc-send-waiting">${t(lang, 'card.stillWaiting')}</div>` : nothing}
    </div>
  `;
}

function spinner(): TemplateResult {
  return html`<svg class="rpc-spinner" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="31 63"/></svg>`;
}
