/**
 * header.ts — v2.0 persistent header.
 *
 * Replaces the old Status zone's role as a stacked zone with an always-
 * visible header shown above the tab bar regardless of active tab.
 *
 * Design principle (v2.0 plan): never show a static row of all possible
 * buttons. Render only the buttons that are meaningful for the current
 * robot state — maximum two, except Paused which gets three. Verbs are
 * always explicit ("Return home", not "Home").
 *
 * F11 (mission_destination) and C3-PROGRESS (mission_progress sensor) are
 * merged into a single spatial line here, rather than rendered as two
 * separate lines as the original incremental plan would have produced.
 */
import { robot } from './registry.js';
import { statusRole, errorRole, startCheckRole } from './robot-model.js';
import { HomeAssistant, CardConfig, RobotCapabilities, DaySummary } from './types.js';
import { esc, timeSince, formatState, areaSqftFromEntity, isMetricSystem } from './utils.js';
import { PHASE, STATION_PHASES } from './slugs.js';
import { trackerId, zoneSelectMapAttr } from './entity-ids.js';
import { mdiToEmoji } from './const.js';
import { t, resolveLang } from './i18n/index.js';

type VacuumState = 'cleaning' | 'paused' | 'returning' | 'docked' | 'idle' | 'error' | 'unavailable';

export interface HeaderProps {
  hass: HomeAssistant;
  config: CardConfig;
  caps: RobotCapabilities;
  robotName: string;
  loadingAction: string | null;
  todayMissionCount: number | null;
  missionData: DaySummary[] | null;
  /** v2.0: whether the inline room picker (header "Rooms…" expansion) is open */
  roomPickerOpen: boolean;
  /** v2.0 C7-ROOM-BOUNDS: count of rooms currently selected via the header
   *  chip picker or Map tab tap-to-select. When > 0 while docked, the
   *  header button swaps from "Start full clean" / "Rooms…" to a single
   *  "Start selected rooms" action. */
  selectedRoomCount: number;
  /** v2.1.0: entity ID of the currently displayed robot. In multi-robot mode
   *  this differs from config.entity; the header must read state from the
   *  active robot, not the configured default. Optional for back-compat —
   *  falls back to config.entity when not supplied. */
  activeRobot?: string;
  /** v2.5.0: whether "Start selected rooms" is currently in flight.
   *  Deliberately a SEPARATE flag from loadingAction — runCleanSelected()
   *  already tracked this state (isSendingClean) for the ⚙ tab's own
   *  room-targeting button (room-selector-zone.ts), but the header's
   *  "Start selected rooms" button (rendered via the generic btn() helper,
   *  which only checks loadingAction) never received it, so it silently
   *  showed no sending-in-progress state at all. */
  isSendingClean: boolean;
  /** v2.5.0: error message from a failed/timed-out clean_room call (same
   *  source runCleanSelected() already sets for the ⚙ tab's own button —
   *  same bug class as isSendingClean above: never reached the header, so
   *  a failure while the user was on any OTHER tab showed nothing at all
   *  where they were actually looking. */
  sendError: string | null;
}

function st(hass: HomeAssistant, entityId: string): string {
  return hass.states[entityId]?.state ?? 'unavailable';
}

function formatArea(sqft: number, unit: 'auto' | 'sqft' | 'm2', isMetric: boolean): string {
  const useMetric = unit === 'm2' || (unit === 'auto' && isMetric);
  if (useMetric) return `${Math.round(sqft * 0.0929)} m²`;
  // v2.5.0: rounded — a sensor reported in m² arrives here converted
  // (areaSqftFromEntity) and would otherwise print 12 decimals.
  return `${Math.round(sqft)} ft²`;
}

/**
 * Whether a mission cleaned: every completed one, and one with another
 * result that ran — at least a minute, and a cleaned area that is not
 * zero where the record has one (v3.0.2, #40). Up to 3.0.1 only
 * `completed` counted, so a 42-minute run that ended as `cancelled`
 * (@Geo26160) left "Last cleaned" on the day before.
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
      // Older integrations: days without mission detail. Noon of that day
      // in the browser's time zone (up to 3.0.1 noon UTC).
      return timeSince(day.date + 'T12:00:00', locale);
    }
  }
  return null;
}

/** v3.0.3 (C9): the ordinal for `header.missionOrdinalSuffix`. English
 *  writes the suffix ("2nd"); every other language's text carries its own
 *  marker after the bare number ("{ordinal}. Reinigung", "{ordinal}e
 *  nettoyage") — up to 3.0.2 all of them got "2nd". */
export function ordinal(n: number, lang = 'en'): string {
  if (lang !== 'en') return String(n);
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

export function renderHeader(props: HeaderProps): string {
  const { hass, config, caps, robotName, loadingAction, todayMissionCount, roomPickerOpen, selectedRoomCount, isSendingClean, sendError } = props;
  const lang = resolveLang(hass.language);
  // v2.1.0 B1-class fix: read state from the active robot, not config.entity
  // (which is always the first/default robot in multi-robot mode).
  const entityId = props.activeRobot ?? config.entity;
  // v3.0.3 (C13): `unknown` (HA starting, a Prime robot before its first
  // answer) is shown and handled as unavailable — it gave an empty label and
  // an active "Start".
  const rawState = st(hass, entityId);
  const vacState = (rawState === 'unknown' ? 'unavailable' : rawState) as VacuumState;
  const attrs = hass.states[entityId]?.attributes ?? {};
  const isMetric = isMetricSystem(hass);
  const unit = config.area_unit ?? 'auto';
  const unavailable = vacState === 'unavailable';
  // v2.5.0: includes isSendingClean so "Start selected rooms" (and any
  // other header button, though only one renders per state) is disabled
  // for the duration of the clean_room service call, not just visually
  // spinning — matches the ⚙ tab's own room-targeting button, which
  // already disables on `isSending`.
  const anyLoading = loadingAction !== null || isSendingClean;
  const n = robotName;

  const errorZoneSensor    = (robot(hass, n).id('sensor', 'last_error_zone') ?? '');
  const rechargeTimeSensor = (robot(hass, n).id('sensor', 'mission_recharge_time') ?? '');
  const avgDurationSensor  = (robot(hass, n).id('sensor', 'average_mission_time') ?? '');
  const areaCleanedToday   = (robot(hass, n).id('sensor', 'area_cleaned_today') ?? '');

  const elapsedMin     = (attrs.mission_elapsed_min as number | null) ?? null;
  const missionArea    = (attrs.mission_area_sqft as number | null) ?? null;
  const avgDurRaw      = parseFloat(st(hass, avgDurationSensor));
  const estimatedTotal = isNaN(avgDurRaw) || avgDurRaw <= 0 ? 45 : avgDurRaw;

  const isMop      = caps.isMop;
  const robotIcon  = isMop ? '🧹' : '🤖';
  const friendlyName = esc((attrs.friendly_name as string) ?? entityId);

  // v3.0 A2/B1: status, error and start check come from the robot model,
  // which fills them from Classic or Prime entities alike.
  const R      = robot(hass, n);
  const status = statusRole(hass, n, R);
  const err    = errorRole(hass, n, R);
  const start  = startCheckRole(hass, n, R);
  // v2.5.0 F2: the phase sensor reports slugs (integration ≥ 4.1). The
  // header still owns its own wording for its core states; station work
  // (pad wash/dry, tank refill) is shown in the INTEGRATION's text (P3).
  // v3.0 B1: a Prime dock working while the phase still reads `charging`
  // reports it on the vacuum (`dock_activity`) — used as the phase then.
  const rawPhase = status.phase;
  const missionPhase = (STATION_PHASES.has(rawPhase) || rawPhase === PHASE.EMPTYING_BIN || !status.dockActivityPhase)
    ? rawPhase : status.dockActivityPhase;
  const isOfflinePhase  = status.offline;
  const isStationPhase  = STATION_PHASES.has(missionPhase);
  const isEmptyingBin   = missionPhase === PHASE.EMPTYING_BIN;
  const missionActiveRaw  = robot(hass, n).st('binary_sensor', 'mission_active')?.state ?? '';
  const isMissionActive   = missionActiveRaw === 'on';
  const hasMissionActive  = caps.hasMissionActive;

  const expireRaw  = robot(hass, n).st('sensor', 'mission_expire_time')?.state ?? '';
  const expireDate = expireRaw && expireRaw !== 'unavailable' && expireRaw !== 'unknown'
    ? new Date(expireRaw) : null;
  const hasETA     = !!expireDate && !isNaN(expireDate.getTime()) && expireDate > new Date();
  const resumeMin  = hasETA ? Math.max(1, Math.round((expireDate!.getTime() - Date.now()) / 60000)) : null;

  // v3.0: a robot charging in the middle of a mission is reported as
  // `paused` by both generations — the cycle is still running while the
  // activity reads docked (vacuum.py:569 Classic, :510 Prime). Up to 2.5
  // only `docked` counted, so a mid-mission recharge read "Paused" and
  // offered Resume to a robot on a nearly empty battery.
  const onDock = vacState === 'docked' || vacState === 'paused';
  let isRecharging = false;
  if (missionPhase === PHASE.CHARGING_MID_MISSION && onDock) {
    // v2.5.0 F2: the integration says so directly since 4.x — no inference.
    isRecharging = true;
  } else if (hasMissionActive) {
    isRecharging = isMissionActive && (vacState === 'docked'
      || (vacState === 'paused' && missionPhase === PHASE.CHARGING));
  } else {
    const rechargeState = st(hass, rechargeTimeSensor);
    const rechargeValid = rechargeState !== 'unavailable' && rechargeState !== 'unknown'
                       && expireRaw      !== 'unavailable' && expireRaw      !== 'unknown';
    isRecharging = vacState === 'docked' && rechargeValid && hasETA;
  }

  // ── v2.0 mid-mission recharge line (mission_duration_min / recharge_min) ──
  // New attributes on mission_progress (v2.8.6). When mid-recharge, show
  // elapsed recharge time inline rather than letting the percentage stall
  // silently — the header opportunity flagged in the v2.0 plan.
  let rechargeLineHtml = '';
  if (isRecharging && caps.hasMissionProgressSensor) {
    const mp = robot(hass, n).st('sensor', 'mission_progress');
    const rechargeMin = mp?.attributes?.recharge_min;
    if (typeof rechargeMin === 'number') {
      rechargeLineHtml = `<div class="rpc-recharge-line">⚡ ${t(lang, 'header.rechargeLine', { min: Math.round(rechargeMin) })}</div>`;
    }
  }

  // ── State label ──
  let stateDot = '';
  let stateLabel = '';
  let extraClass = '';

  if (isOfflinePhase && vacState !== 'unavailable' && vacState !== 'error') {
    // v2.5.0 F2: the integration has heard nothing from the robot (an hour
    // of silence → `no_contact`). The vacuum entity may still show its last
    // state; saying "Docked" about a robot nobody has heard from is the
    // field report this phase exists for.
    stateDot   = '—';
    stateLabel = t(lang, 'header.stateNoContact');
    extraClass = 'rpc-offline-state';
  } else if (isEmptyingBin) {
    stateDot   = '⬆';
    stateLabel = t(lang, 'header.stateEmptyingBin');
  } else if (isStationPhase && vacState !== 'cleaning' && vacState !== 'error') {
    stateDot   = '⟳';
    stateLabel = esc(status.phaseId ? formatState(hass, status.phaseId, missionPhase) : missionPhase);
  } else if (isRecharging) {
    stateDot   = '⚡';
    stateLabel = resumeMin !== null
      ? t(lang, 'header.stateRechargingResuming', { min: resumeMin })
      : t(lang, 'header.stateRechargingContinues');
  } else {
    switch (vacState) {
      case 'cleaning':
        stateDot = '●';
        // v3.0 B1: a Prime robot names its cleaning mode (vacuuming /
        // mopping / both) — in the integration's words when the mode sensor
        // is there to translate it.
        stateLabel = status.cleaningMode && status.cleaningModeId
          ? esc(formatState(hass, status.cleaningModeId, status.cleaningMode))
          : (status.cleaningMode === 'mopping' || (!status.cleaningMode && isMop))
            ? t(lang, 'header.stateMopping') : t(lang, 'header.stateCleaning');
        break;
      case 'paused':      stateDot = '⏸'; stateLabel = t(lang, 'header.statePaused');                                        break;
      case 'returning':   stateDot = '↩'; stateLabel = t(lang, 'header.stateReturning');                                     break;
      case 'docked':      stateDot = '✓'; stateLabel = t(lang, 'header.stateDocked');                                        break;
      case 'idle':        stateDot = '○'; stateLabel = t(lang, 'header.stateIdle');                                          break;
      case 'error':       stateDot = '⚠'; stateLabel = t(lang, 'header.stateError'); extraClass = 'rpc-error-state';        break;
      case 'unavailable': stateDot = '—'; stateLabel = t(lang, 'header.stateUnavailable');                                   break;
    }
  }

  // ── Error details ──
  // v3.0 B2: one error role for both generations. Classic: code, the
  // integration's description and what to do; Prime: the iRobot help
  // catalogue's title and description, and which mode still works.
  let errorHtml = '';
  const modesLine = (modes: string[]): string => {
    if (modes.length === 0 || (modes.includes('vacuum') && modes.includes('mop'))) return '';
    const key = modes.includes('vacuum') ? 'header.onlyVacuumPossible' : 'header.onlyMopPossible';
    return `<div class="rpc-error-modes">${t(lang, key)}</div>`;
  };
  if (vacState === 'error' || err.active) {
    if (err.active && (err.title || err.code)) {
      const zone   = st(hass, errorZoneSensor);
      const hasZone = !!errorZoneSensor && zone && zone !== 'unknown' && zone !== 'unavailable';
      const label = err.title
        ? (err.code ? t(lang, 'header.errorLabel', { code: esc(err.code), desc: esc(err.title) }) : esc(err.title))
        : t(lang, 'header.errorLabel', { code: esc(err.code), desc: esc(t(lang, 'header.unknownError')) });
      if (vacState === 'error') stateLabel = label;
      errorHtml = `
        ${vacState !== 'error' ? `<div class="rpc-error-title">⚠ ${label}</div>` : ''}
        ${err.description ? `<div class="rpc-error-desc">${esc(err.description)}</div>` : ''}
        ${err.action ? `<div class="rpc-error-action">${esc(err.action)}</div>` : ''}
        ${hasZone ? `<div class="rpc-error-zone">${t(lang, 'header.errorZone', { zone: esc(zone) })}</div>` : ''}
        ${err.partiallyOperable ? modesLine(err.availableModes) : ''}
      `;
    } else if (vacState === 'error') {
      stateLabel = t(lang, 'header.robotErrorCheckApp');
    }
  } else if (start?.blocked) {
    // v3.0 B3: Prime start check — the robot would refuse a start (pad
    // plate fitted, lifted, …). The integration reports and does not gate,
    // so the card says why and what still works, and leaves Start enabled.
    const none = start.availableModes.length === 0;
    errorHtml = `<div class="rpc-start-blocked">⛔ ${start.reason ? esc(start.reason) : t(lang, 'header.startBlocked')}</div>
      ${none ? `<div class="rpc-error-modes">${t(lang, 'header.noModePossible')}</div>` : modesLine(start.availableModes)}`;
  }

  // ── Area-today context line ──
  let areaTodayHtml = '';
  const missionInProgress = hasMissionActive
    ? isMissionActive
    : (vacState === 'cleaning' || isRecharging);
  if (missionInProgress && caps.hasArea) {
    // v2.5.0: honour the sensor's unit (m² since integration 4.x).
    const todayAreaRaw = areaSqftFromEntity(hass.states[areaCleanedToday]);
    if (!isNaN(todayAreaRaw) && todayAreaRaw > 0) {
      const areaStr = formatArea(todayAreaRaw, unit, isMetric);
      const currentMission = todayMissionCount !== null ? todayMissionCount + 1 : null;
      const missionCtx = currentMission !== null && currentMission > 1
        ? ` · ${t(lang, 'header.missionOrdinalSuffix', { ordinal: esc(ordinal(currentMission, lang)) })}`
        : '';
      areaTodayHtml = `<div class="rpc-area-today">${t(lang, 'header.areaAlreadyToday', { area: areaStr, missionCtx })}</div>`;
    }
  }

  // ── Progress bar ──
  let progressHtml = '';
  if (vacState === 'cleaning' && elapsedMin !== null) {
    const pct = Math.min((elapsedMin / estimatedTotal) * 100, 95);
    progressHtml = `<div class="rpc-progress-track"><div class="rpc-progress-fill" style="width:${pct}%"></div></div>`;
  }

  // ── v2.0: unified spatial line — merges F11 mission_destination and
  // C3-PROGRESS mission_progress into one line instead of two. When the
  // mission_progress sensor is present, it drives the line (current room +
  // percentage); mission_destination (final room) is NOT duplicated here —
  // it belongs in the ⚙ tab's mission panel per the v2.0 plan. When the
  // sensor is absent (EPHEMERAL, no cloud, pre-2.6.0 integration), fall back
  // to the old destination-only line.
  let spatialLineHtml = '';
  if (vacState === 'cleaning') {
    if (caps.hasMissionProgressSensor) {
      const mp = robot(hass, n).st('sensor', 'mission_progress');
      const currentRoom = mp?.attributes?.current_room as string | undefined;
      const progressPct = mp && mp.state !== 'unavailable' && mp.state !== 'unknown'
        ? parseFloat(mp.state) : NaN;
      if (currentRoom || !isNaN(progressPct)) {
        const parts: string[] = [];
        if (currentRoom) parts.push(esc(currentRoom));
        if (!isNaN(progressPct)) parts.push(`${Math.round(progressPct)}%`);
        // v2.2.0 — recharge-aware duration (mission_duration_min/recharge_min,
        // integration ≥ 2.8.6; flagged as a header opportunity in the v2.0
        // plan, deliberately deferred then). Only shown when recharge_min > 0:
        // a 156-minute mission reads very differently once it's visible that
        // 42 of those minutes were charging, not struggling. Total duration is
        // shown WITH its charging share, never as bare wall-clock alone —
        // the pair is the honest number; either alone misleads.
        const durationMin = mp?.attributes?.mission_duration_min;
        const rechargeMin = mp?.attributes?.recharge_min;
        if (typeof durationMin === 'number' && typeof rechargeMin === 'number' && rechargeMin > 0) {
          parts.push(t(lang, 'header.durationWithRecharge', { duration: Math.round(durationMin), recharge: Math.round(rechargeMin) }));
        }
        spatialLineHtml = `<div class="rpc-spatial-line">${parts.join(' · ')}</div>`;
      }
    } else {
      const missionDest = attrs.mission_destination as string | undefined;
      if (missionDest) {
        spatialLineHtml = `<div class="rpc-spatial-line">→ ${t(lang, 'header.targeting', { room: esc(missionDest) })}</div>`;
      }
    }
  }

  // ── In-mission metrics ──
  let metricsHtml = '';
  if (vacState === 'cleaning') {
    const parts: string[] = [];

    if (elapsedMin !== null) {
      const remaining = Math.max(0, Math.round(estimatedTotal - elapsedMin));
      parts.push(`<div class="rpc-metric"><span class="rpc-metric-val">~${remaining} min</span><span class="rpc-metric-lbl">${t(lang, 'header.metricRemaining')}</span></div>`);
    }

    if (caps.hasArea && missionArea !== null) {
      parts.push(`<div class="rpc-metric"><span class="rpc-metric-val">${formatArea(missionArea, unit, isMetric)}</span><span class="rpc-metric-lbl">${t(lang, 'header.metricCleaned')}</span></div>`);

      // v2.5.0: analytics area is m² (cloud) — compare like with like.
      const recentAreaRaw    = areaSqftFromEntity(robot(hass, n).st('sensor', 'cleaning_analytics_30d'));
      const missionCount30   = parseFloat(st(hass, (robot(hass, n).id('sensor', 'missions_last_30d') ?? '')));
      const avgArea = (!isNaN(recentAreaRaw) && !isNaN(missionCount30) && missionCount30 >= 5)
        ? recentAreaRaw / missionCount30
        : NaN;

      if (!isNaN(avgArea) && avgArea > 0) {
        const delta  = Math.round(((missionArea - avgArea) / avgArea) * 100);
        const sign   = delta >= 0 ? '▲' : '▼';
        const cls    = delta >= 0 ? 'rpc-delta-up' : 'rpc-delta-down';
        parts.push(`<div class="rpc-metric"><span class="rpc-metric-val ${cls}">${sign} ${Math.abs(delta)}%</span><span class="rpc-metric-lbl">${t(lang, 'header.metricVsUsual')}</span></div>`);
      }
    }

    if (parts.length) metricsHtml = `<div class="rpc-metrics-row">${parts.join('')}</div>`;
  }

  // ── Docked: last cleaned hint ──
  let dockedHtml = '';
  if (vacState === 'docked' && !isRecharging) {
    const lastCleaned = lastCleanedAgo(props.missionData, hass.language);
    if (lastCleaned) {
      dockedHtml = `<div class="rpc-docked-since">${t(lang, 'header.lastCleaned', { time: lastCleaned })}</div>`;
    } else {
      // v3.0.3 (C11): the integration's last-mission time, not the vacuum's
      // `last_changed` — HA resets that on every restart, and the card then
      // said "Last mission: 2 minutes ago" about yesterday's (same class as
      // #32). Without the sensor, no line.
      const last = robot(hass, robotName).st('sensor', 'last_mission')?.state;
      if (last && !Number.isNaN(new Date(last).getTime())) {
        dockedHtml = `<div class="rpc-docked-since">${t(lang, 'header.lastMission', { time: timeSince(last, hass.language) })}</div>`;
      }
    }
  }

  // ── Demand cleaning blocked ──
  let demandHtml = '';
  if (caps.hasDemandBlocked) {
    if (robot(hass, n).st('binary_sensor', 'demand_clean_blocked')?.state === 'on') {
      demandHtml = `<div class="rpc-demand-blocked">🧹 ${t(lang, 'header.demandBlocked')}</div>`;
    }
  }

  // ── Last cleaned rooms chip row ──
  let cleanedRoomsHtml = '';
  if (caps.hasCleanedRooms && (vacState === 'docked' || vacState === 'idle') && !isRecharging) {
    const rooms      = attrs.last_cleaned_rooms as string[] | undefined;
    // v2.5.0: region_icons lives on the zone select, never on the vacuum
    // (the vacuum attribute read here never existed — icons never showed).
    const regionIcons = zoneSelectMapAttr<string>(hass, n, 'region_icons');
    if (rooms && rooms.length > 0) {
      const chips = rooms.map(name => {
        const mdi  = regionIcons[name];
        const icon = mdiToEmoji(mdi);
        return `<span class="rpc-cleaned-chip">${icon ? icon + '\u00a0' : ''}${esc(name)}</span>`;
      }).join('');
      cleanedRoomsHtml = `<div class="rpc-cleaned-rooms">${chips}</div>`;
    }
  }

  // ── v2.1.0 A1 — connectivity indicator ──────────────────────────────────
  // Visible only when degraded: cloud disconnected OR MQTT stale. Invisible in
  // the normal connected state (no chrome for the happy path).
  // Verified against integration v3.0.0: both are binary_sensors.
  //   binary_sensor.*_cloud_connected — ON = connected (CONNECTIVITY class)
  //   binary_sensor.*_mqtt_stale       — ON = stale/problem (PROBLEM class)
  let connectivityHtml = '';
  if (R.generation === 'prime') {
    // v3.0 B8: Prime — `connected` off: the cloud has lost the robot;
    // `prime_connection_health` error: the integration cannot reach the
    // cloud. Same two labels as Classic.
    const robotOff = R.st('binary_sensor', 'connected')?.state === 'off';
    const cloudErr = R.st('sensor', 'prime_connection_health')?.state === 'error';
    if (robotOff || cloudErr) {
      const label = robotOff ? t(lang, 'header.connectivityRobotOffline') : t(lang, 'header.connectivityCloudOffline');
      connectivityHtml = `<span class="rpc-connectivity rpc-connectivity-degraded" title="${esc(label)}">☁ ${esc(label)}</span>`;
    }
  } else if (caps.hasConnectivity) {
    const cloudConnected = robot(hass, n).st('binary_sensor', 'cloud_connected')?.state;
    const mqttStale      = robot(hass, n).st('binary_sensor', 'mqtt_stale')?.state;
    const cloudDown = cloudConnected === 'off';
    const mqttDown  = mqttStale === 'on';
    if (cloudDown || mqttDown) {
      const label = mqttDown ? t(lang, 'header.connectivityRobotOffline') : t(lang, 'header.connectivityCloudOffline');
      connectivityHtml = `<span class="rpc-connectivity rpc-connectivity-degraded" title="${esc(label)}">☁ ${esc(label)}</span>`;
    }
  }

  // ── v2.1.0 A2 — firmware badge ──────────────────────────────────────────
  // Shown for 24 h after a firmware change.
  //
  // v3.0.1 (#32, @djdelorie): decided by the integration's
  // `binary_sensor.*_firmware_updated` — on for 24 h after the robot reported
  // a new softwareVer (binary_sensor.py RoombaFirmwareUpdated, since 2.8.3).
  // Up to 3.0.0 the card used the version sensor's last_changed, which Home
  // Assistant resets on every restart, so the badge showed after each
  // restart and much of the time. No such sensor (Prime) → no badge rather
  // than a wrong one. The full version is in the tooltip; the badge itself
  // is width-limited in CSS so a long version string stays inside the card.
  let firmwareHtml = '';
  if (caps.hasFirmware && robot(hass, n).st('binary_sensor', 'firmware_updated')?.state === 'on') {
    const ver = robot(hass, n).st('sensor', 'firmware_version')?.state;
    if (ver && ver !== 'unavailable' && ver !== 'unknown') {
      const title = `${t(lang, 'header.firmwareUpdatedTitle')}: ${ver}`;
      firmwareHtml = `<span class="rpc-firmware-badge" title="${esc(title)}">⬆ FW ${esc(ver)}</span>`;
    }
  }

  // ── v2.1.0 A4 — current-room line (active mission) ───────────────────────
  // Verified against integration v3.0.0: the room is the device_tracker's
  // STATE (location_name), not an attribute. The state is always non-null —
  // it returns a localized "Docked" label (en: "Docked", de: "Angedockt")
  // when not cleaning and a localized active-fallback label (en: "Cleaning",
  // de: "Unterwegs") when cleaning but the room is unknown. We render only a
  // real room name, filtering those four sentinel labels.
  //
  // On SMART robots this delegates to the SAME resolver as mission_progress's
  // current_room, which spatialLineHtml already shows — so we suppress A4 when
  // the spatial line already rendered a room, to avoid a duplicate line.
  //
  // v2.5.0 F4: the tracker is device_tracker.{n} (entity-ids.ts), and the
  // room is read from its structured `room` attribute — present only while
  // a mission runs and a room is resolved — instead of filtering display
  // labels out of the state. The state is a localized display string with
  // labels in 8 languages ("Docked", "Angedockt", "Stuck", "Dock busy", …);
  // a sentinel list could never keep up, and a missed label was shown as a
  // room name. The state is used only as a last resort for a user-renamed
  // `_position` tracker on integrations that predate the attribute.
  let currentRoomHtml = '';
  const A4_SENTINELS = new Set(['Docked', 'Angedockt', 'Cleaning', 'Unterwegs', 'unknown', 'unavailable']);
  const spatialAlreadyShowsRoom = spatialLineHtml !== '';
  const tracker = trackerId(hass, n);
  if (caps.hasPositionTracker && tracker && !spatialAlreadyShowsRoom &&
      (vacState === 'cleaning' || (hasMissionActive && isMissionActive))) {
    const tState = hass.states[tracker];
    const attrRoom = tState?.attributes?.room;
    let room: string | null = null;
    if (typeof attrRoom === 'string' && attrRoom.trim() !== '') {
      room = attrRoom;
    } else if (attrRoom === undefined && tracker.endsWith('_position')) {
      const legacy = tState?.state;
      room = legacy && !A4_SENTINELS.has(legacy) ? legacy : null;
    }
    if (room) {
      currentRoomHtml = `<div class="rpc-current-room">📍 ${esc(room)}</div>`;
    }
  }

  const spinnerSvg = `<svg class="rpc-spinner" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="31 63"/></svg>`;

  const btn = (action: string, label: string, display: string): string => {
    // v2.5.0: "clean-selected" tracks its own sending state (isSendingClean)
    // separately from the generic loadingAction system every other button
    // here uses — runCleanSelected() never set loadingAction, so this
    // button silently never showed a spinner until this was wired in.
    const isLoading  = loadingAction === action || (action === 'clean-selected' && isSendingClean);
    const isDisabled = unavailable || anyLoading;
    return `<button class="rpc-btn${isLoading ? ' rpc-btn-loading' : ''}"
      data-action="${action}"
      ${isDisabled ? 'disabled' : ''}
      aria-label="${label}">
      ${isLoading ? spinnerSvg : display}
    </button>`;
  };

  let buttons = '';
  // Demand-blocked + docked: "Start anyway" is the only meaningful action —
  // a plain "Start" alongside the blocked banner reads as contradictory.
  const demandBlocked = caps.hasDemandBlocked
    && robot(hass, n).st('binary_sensor', 'demand_clean_blocked')?.state === 'on';

  if (vacState === 'cleaning') {
    buttons = btn('pause', t(lang, 'header.pause'), `⏸ ${t(lang, 'header.pause')}`) + btn('return_home', t(lang, 'header.returnHome'), `🏠 ${t(lang, 'header.returnHome')}`);
  } else if (isRecharging) {
    // v3.0: before `paused` — a recharging robot reports paused.
    buttons = btn('return_home', t(lang, 'header.cancelMission'), `✕ ${t(lang, 'header.cancelMission')}`);
  } else if (vacState === 'paused') {
    buttons = btn('resume', t(lang, 'header.resume'), `▶ ${t(lang, 'header.resume')}`)
            + btn('return_home', t(lang, 'header.returnHome'), `🏠 ${t(lang, 'header.returnHome')}`)
            + btn('stop', t(lang, 'header.stop'), `⏹ ${t(lang, 'header.stop')}`);
  } else if (vacState === 'error') {
    buttons = btn('return_home', t(lang, 'header.returnHome'), `🏠 ${t(lang, 'header.returnHome')}`) + btn('retry', t(lang, 'header.retry'), `🔄 ${t(lang, 'header.retry')}`);
  } else if (isEmptyingBin) {
    // v2.5.0 F2: the dock is emptying the bin (10–20 s, robot on the dock;
    // the vacuum entity reports `returning`). No action is meaningful in
    // that window — "Return home" to a docked robot, or "Start" mid-evac,
    // would both mislead. The pre-2.5.0 branch here (pause/return) never
    // ran: it compared against the raw `evac`.
  } else if (vacState !== 'returning' && !unavailable) {
    if (selectedRoomCount > 0) {
      // v2.0 C7-ROOM-BOUNDS: selection active (via header chip picker or
      // Map tab tap-to-select) — single action replaces Start + Rooms….
      const label = t(lang, 'header.startSelectedRooms', { count: selectedRoomCount });
      buttons = btn('clean-selected', t(lang, 'header.startSelectedRoomsLabel'), `▶ ${label}`);
    } else {
      const startLabel = demandBlocked ? `▶ ${t(lang, 'header.startAnyway')}` : `▶ ${t(lang, 'header.startFullClean')}`;
      buttons = btn('start', t(lang, 'header.startFullClean'), startLabel);
      // "Rooms…" is hidden in companion mode — XVMC owns room selection there.
      // v2.0.2 bug fix: this button opens the multi-select chip picker that
      // calls roomba_plus.clean_room — hard-blocked for non-SMART robots
      // (see room-selector-zone.ts for the full explanation). Was gated on
      // caps.hasZones, which is also true for EPHEMERAL's zone_select
      // entity even though that tier's zone-cleaning model is select +
      // a separate button, not multi-select + clean_room.
      if (config.mode !== 'companion' && caps.hasSmartZones) {
        buttons += `<button class="rpc-btn" data-action="toggle-room-picker" aria-expanded="${roomPickerOpen}">
          🗺 ${t(lang, 'header.roomsEllipsis')}
        </button>`;
      }
    }
  }

  return `
    <div class="rpc-header${extraClass ? ' ' + extraClass : ''}">
      <div class="rpc-robot-identity">
        <span class="rpc-robot-icon">${robotIcon}</span>
        <span class="rpc-robot-name">${friendlyName}</span>
        ${firmwareHtml}
        ${connectivityHtml}
      </div>
      <div class="rpc-state-row">
        <span class="rpc-state-dot rpc-state-${vacState}">${stateDot}</span>
        <span class="rpc-state-label">${stateLabel}</span>
      </div>
      ${areaTodayHtml}
      ${errorHtml}
      ${progressHtml}
      ${spatialLineHtml}
      ${currentRoomHtml}
      ${rechargeLineHtml}
      ${metricsHtml}
      ${dockedHtml}
      ${demandHtml}
      ${cleanedRoomsHtml}
      ${buttons ? `<div class="rpc-actions">${buttons}</div>` : ''}
      ${sendError ? `<div class="rpc-send-error">${esc(sendError)}</div>` : ''}
    </div>
  `;
}
