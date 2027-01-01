/**
 * robot-model.ts — v3.0 A2: generation-neutral roles.
 *
 * The zones render ROLES (status, error, start check, rooms, consumables,
 * dock, connectivity), not entities. Each builder below fills a role from
 * Classic or Prime entities — found through registry.ts — so a zone needs
 * no `if (prime)` of its own. Roles whose data is identical on both
 * generations (battery, rooms overdue, mission progress, …) stay simple
 * registry lookups in the zones; only what DIFFERS lives here.
 *
 * Facts per role: integration 4.2.19, file:line cited in the builders.
 */
import type { HomeAssistant, HAState } from './types.js';
import { robot, RobotEntities, Generation } from './registry.js';
import { zoneSelectId } from './entity-ids.js';
import { favoriteList, FavoriteItem } from './favorites.js';
import { OFFLINE_PHASES, READINESS } from './slugs.js';
import { batterySensorId } from './entity-ids.js';
import { httpsUrl } from './utils.js';
import { live, num, stateNumber, switchState } from './values.js';


// ── status ────────────────────────────────────────────────────────────────

export interface StatusRole {
  /** Phase slug (`charge`… on old integrations, `running`, `emptying_bin`,
   *  `washing_pad`, …). '' when unknown. */
  phase: string;
  phaseId: string | null;
  /** Prime vacuum attribute: `pad_washing` | `pad_drying` | `evacuating`
   *  while the dock works (vacuum.py:381-421), as the matching PHASE slug
   *  so the integration's phase translation can name it. */
  dockActivityPhase: string | null;
  /** Prime vacuum attribute while a cycle runs: `vacuuming` | `mopping` |
   *  `vacuuming_and_mopping` (vacuum.py:351-379). */
  cleaningMode: string | null;
  /** Entity whose translations name `cleaningMode` (Prime sensor
   *  `prime_cleaning_mode`, same slugs). */
  cleaningModeId: string | null;
  offline: boolean;
}

const DOCK_ACTIVITY_TO_PHASE: Record<string, string> = {
  pad_washing: 'washing_pad',
  pad_drying: 'drying_pad',
  evacuating: 'emptying_bin',
};

export function statusRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): StatusRole {
  const phaseId = r.id('sensor', 'phase');
  const phase = phaseId ? (hass.states[phaseId]?.state ?? '') : '';
  const vac = hass.states[r.vacuumId]?.attributes ?? {};
  const activity = typeof vac.dock_activity === 'string' ? vac.dock_activity : null;
  const mode = typeof vac.cleaning_mode === 'string' ? vac.cleaning_mode : null;
  // Prime connectivity: binary_sensor `connected` (binary_sensor.py:1620)
  // off means the cloud has lost the robot. Classic `connected` is the
  // local MQTT link, and Classic offline is already the phase/vacuum state.
  const connected = r.generation === 'prime' ? r.st('binary_sensor', 'connected')?.state : undefined;
  return {
    phase,
    phaseId,
    dockActivityPhase: activity ? (DOCK_ACTIVITY_TO_PHASE[activity] ?? null) : null,
    cleaningMode: mode,
    cleaningModeId: r.id('sensor', 'prime_cleaning_mode'),
    offline: OFFLINE_PHASES.has(phase) || connected === 'off',
  };
}

// ── error ─────────────────────────────────────────────────────────────────

export interface ErrorRole {
  /** An error is live on the robot right now. */
  active: boolean;
  code: string | null;
  title: string | null;
  description: string | null;
  /** What to do: Classic `action`; Prime `error_action` (when the
   *  integration sends it). */
  action: string | null;
  /** iRobot's help article for the code (`help_url`), https only. */
  helpUrl: string | null;
  /** Prime: severity bucket and what still works. */
  severity: string | null;
  partiallyOperable: boolean;
  availableModes: string[];
}

const text = (v: unknown): string | null => typeof v === 'string' && v.trim() ? v : null;

/** An error's name from `last_error_code`: its `label` from Roomba+ 4.8 on,
 *  else its `description`. The same while the error is live and after. */
export const errorName = (a: Record<string, unknown>): string | null => text(a.label) ?? text(a.description);

export function errorRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): ErrorRole {
  const vacuum = hass.states[r.vacuumId];
  const none: ErrorRole = {
    active: false, code: null, title: null, description: null, action: null, helpUrl: null,
    severity: null, partiallyOperable: false, availableModes: [],
  };
  if (r.generation === 'prime') {
    // Prime: sensor `error` (`prime_error`), state "Error <code>" while an
    // error is live and None (unknown) otherwise; localized title and
    // description from the iRobot help catalogue (sensor_prime.py:1375-1440).
    const e = r.st('sensor', 'error');
    const a = e?.attributes ?? {};
    const code = a.error_code != null && a.error_code !== 0 ? String(a.error_code) : null;
    const active = (live(e) && /\d/.test(e.state)) || vacuum?.state === 'error';
    if (!active) return none;
    return {
      active: true,
      code,
      title: typeof a.error_title === 'string' ? a.error_title : null,
      description: text(a.error_description),
      action: text(a.error_action),
      helpUrl: httpsUrl(a.help_url),
      severity: typeof a.severity === 'string' ? a.severity : null,
      partiallyOperable: a.partially_operable === true,
      availableModes: Array.isArray(a.available_modes) ? a.available_modes.map(String) : [],
    };
  }
  // Classic: the vacuum's `error_code` attribute is the robot's raw
  // cleanMissionStatus.error, which the firmware does NOT reset when the
  // robot docks after a failure (sensor_helpers.py:150-167). The `error`
  // sensor applies exactly that suppression — unknown while the robot rests
  // with no mission — so it decides whether an error is live; the vacuum
  // attribute only without that sensor (older installs).
  // `last_error_code` keeps the last code with `description` / `action`
  // (sensor_core.py:2034-2044).
  const errSensor = r.st('sensor', 'error');
  const vcode = vacuum?.attributes?.error_code;
  const active = !!vacuum && (vacuum.state === 'error'
    || (errSensor ? live(errSensor) && errSensor.state !== '' : !!vcode));
  if (!active) return none;
  const last = r.st('sensor', 'last_error_code');
  const usable = live(last) && last.state !== '0' && last.state !== ''
    && (vcode == null || String(vcode) === last.state);
  const la = usable ? last.attributes : {};
  // `label` (the app's short line in the UI language) is the title where the
  // integration sends it; the description is then the text under it. Without
  // it the description stands in as the title, as before: the error
  // sensor's state is the English label, kept stable for automations.
  const label = text(la.label);
  return {
    active: true,
    code: usable ? last.state : (vcode != null && vcode !== 0 ? String(vcode) : null),
    title: errorName(la)
      ?? (live(errSensor) ? errSensor.state
        : (typeof vacuum?.attributes?.error === 'string' ? vacuum.attributes.error as string : null)),
    description: label ? text(la.description) : null,
    action: text(la.action),
    helpUrl: httpsUrl(la.help_url) ?? (live(errSensor) ? httpsUrl(errSensor.attributes?.help_url) : null),
    severity: null,
    partiallyOperable: false,
    availableModes: [],
  };
}

// ── start check ───────────────────────────────────────────────────────────

export interface StartCheckRole {
  blocked: boolean;
  reason: string | null;
  availableModes: string[];
}

/** Prime: `prime_start_blocked` — robot faults that block some or all modes
 *  (binary_sensor.py:1671). Classic `start_blocked` is a user-configured
 *  blocking-sensor feature with another meaning and is not mapped here. */
export function startCheckRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): StartCheckRole | null {
  const s = r.st('binary_sensor', 'prime_start_blocked');
  if (!live(s)) return null;
  const a = s.attributes ?? {};
  return {
    blocked: s.state === 'on',
    reason: typeof a.blocked_reason === 'string' ? a.blocked_reason : null,
    availableModes: Array.isArray(a.available_modes) ? a.available_modes.map(String) : [],
  };
}

// ── rooms ─────────────────────────────────────────────────────────────────

export interface RoomsRole {
  /** The select whose options are the room names `clean_room` accepts. */
  selectId: string | null;
  /** The names `clean_room` takes. Prime: rooms only — the Prime backend
   *  refuses a zone (`room_name_is_a_zone`, services.py:420-445). Classic:
   *  rooms and zones alike — the Classic backend sends a zone as `zid`
   *  (room_cleaning.py:1856-1867, 2172). */
  rooms: string[];
  icons: Record<string, string>;
  areasM2: Record<string, number>;
  /** Prime: room → floor (map) name, and the floor the robot is on. */
  floors: Record<string, string>;
  robotFloor: string | null;
  robotFloorIsLive: boolean;
}

const objAttr = <T>(s: HAState | undefined, key: string): Record<string, T> => {
  const raw = s?.attributes?.[key];
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, T> : {};
};

export function roomsRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): RoomsRole {
  const empty: RoomsRole = {
    selectId: null, rooms: [], icons: {}, areasM2: {}, floors: {}, robotFloor: null, robotFloorIsLive: false,
  };
  if (r.generation === 'prime') {
    // Prime: `prime_zone_select` lists rooms AND zones of every map by name
    // (select_prime.py:1473); the rooms map lists rooms only (image.py:4600).
    const id = r.id('select', 'prime_zone_select');
    const sel = id ? hass.states[id] : undefined;
    if (!sel || sel.state === 'unavailable') return empty;
    const options = (sel.attributes?.options as string[] | undefined) ?? [];
    const floors = objAttr<string>(sel, 'segment_map');
    // Integration ≥ 4.2.20 says which entries are zones (`segment_type`,
    // {name: "room" | "zone"}, from the segment id — Plan v3 I13), on every
    // floor. A name it does not cover falls back to the heuristic below.
    const segType = objAttr<string>(sel, 'segment_type');
    // Before that the select did not say which entries are zones. The rooms map lists
    // the rooms of ONE map (the selected or current one, image.py:3781);
    // so: a name on that map is a room, a name not on it but on the same
    // floor is a zone, a name on another floor is kept — there the card
    // cannot tell, and clean_room says so in words if it is a zone.
    const mapRooms = objAttr<{ name?: string }>(r.st('image', 'rooms_map'), 'rooms');
    const roomNames = new Set(Object.values(mapRooms).map(v => v?.name).filter((x): x is string => !!x));
    const shownFloors = new Set([...roomNames].map(nm => floors[nm]).filter((f): f is string => !!f));
    const guess = (o: string) => roomNames.size === 0 || roomNames.has(o)
      || (shownFloors.size > 0 && !!floors[o] && !shownFloors.has(floors[o]));
    const isRoom = (o: string) => segType[o] === 'room' || (segType[o] !== 'zone' && guess(o));
    return {
      selectId: id,
      rooms: options.filter(isRoom),
      icons: {},
      areasM2: {},
      floors,
      robotFloor: typeof sel.attributes?.robot_on_map === 'string' ? sel.attributes.robot_on_map as string : null,
      robotFloorIsLive: sel.attributes?.robot_map_is_live === true,
    };
  }
  const id = zoneSelectId(hass, n);
  const sel = id ? hass.states[id] : undefined;
  if (!sel) return empty;
  const options = (sel.attributes?.options as string[] | undefined) ?? [];
  const icons = objAttr<string>(sel, 'region_icons');
  return {
    selectId: id,
    rooms: options,
    icons,
    areasM2: objAttr<number>(sel, 'region_areas_m2'),
    floors: {},
    robotFloor: null,
    robotFloorIsLive: false,
  };
}

// ── consumables (Prime parts) ─────────────────────────────────────────────

export interface PartRole {
  entityId: string;
  /** Display text in the integration's words (entity friendly name minus
   *  the device name). */
  label: string;
  remaining: number;
  unit: string | null;
  /** Remaining share of the part's life, 0–100 — replacement parts only. */
  pct: number | null;
  /** `replacement` parts count down; `maintenance` parts count since the
   *  job was last done (prime_parts.py:49-80), so no percentage. */
  category: string | null;
}

/** Prime `prime_part_*` sensors (sensor_prime.py:1860-1945). */
export function primePartsRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): PartRole[] {
  if (r.generation !== 'prime') return [];
  const deviceName = String(hass.states[r.vacuumId]?.attributes?.friendly_name ?? '').trim();
  const out: PartRole[] = [];
  for (const id of r.index.entityIds) {
    if (!id.startsWith('sensor.')) continue;
    const key = hass.entities?.[id]?.translation_key ?? '';
    const isPart = key === 'prime_consumable_part' || key.startsWith('prime_part_')
      || (!hass.entities && /_prime_part_/.test(id));
    if (!isPart) continue;
    const s = hass.states[id];
    if (!live(s)) continue;
    const remaining = parseFloat(s.state);
    if (isNaN(remaining)) continue;
    const a = s.attributes ?? {};
    // Lower-cased as the integration compares it (prime_parts.py:78).
    const category = typeof a.category === 'string' ? a.category.toLowerCase() : null;
    const used = Number(a.count_used);
    const rawLeft = Number(a.raw_count_remaining);
    const pct = category !== 'maintenance' && Number.isFinite(used) && Number.isFinite(rawLeft) && used + rawLeft > 0
      ? Math.round(rawLeft / (used + rawLeft) * 100)
      : null;
    let label = String(a.friendly_name ?? id).trim();
    if (deviceName && label.startsWith(deviceName + ' ')) label = label.slice(deviceName.length + 1);
    out.push({
      entityId: id, label, remaining,
      unit: typeof a.unit_of_measurement === 'string' ? a.unit_of_measurement : null,
      pct, category,
    });
  }
  return out.sort((x, y) => x.label.localeCompare(y.label));
}

// ── dock (Prime) ──────────────────────────────────────────────────────────

export interface DockRole {
  /** Entity ids — the zones show their state via HA's formatter. */
  statusId: string | null;
  tankLevelId: string | null;
  padWashId: string | null;
  padDryId: string | null;
  /** Buttons / switches the dock offers right now. */
  emptyBinButton: string | null;
  washPadButton: string | null;
  padDrySwitch: string | null;
  errorId: string | null;
}

export function primeDockRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): DockRole | null {
  if (r.generation !== 'prime') return null;
  const avail = (id: string | null) => (id && hass.states[id] && hass.states[id].state !== 'unavailable') ? id : null;
  const role: DockRole = {
    statusId: avail(r.id('sensor', 'prime_dock_status')),
    tankLevelId: avail(r.id('sensor', 'prime_dock_tank_level')),
    padWashId: avail(r.id('sensor', 'prime_pad_wash_status')),
    padDryId: avail(r.id('sensor', 'prime_pad_dry_status')),
    emptyBinButton: avail(r.id('button', 'prime_empty_bin')),
    washPadButton: avail(r.id('button', 'prime_wash_pad')),
    padDrySwitch: avail(r.id('switch', 'prime_pad_dry')),
    errorId: avail(r.id('binary_sensor', 'prime_dock_error')),
  };
  return Object.values(role).some(v => v) ? role : null;
}

// ── connectivity (v3.1, B5) ───────────────────────────────────────────────

export interface ConnectivityRole {
  /** `ok`; `no_contact` — the integration has heard nothing for an hour
   *  (phase), or the Prime cloud has lost the robot; `robot_offline` —
   *  Classic local link stale; `cloud_offline` — only the cloud is gone
   *  (Classic still works locally; Prime: the integration cannot reach the
   *  cloud). */
  state: 'ok' | 'no_contact' | 'robot_offline' | 'cloud_offline';
}

export function connectivityRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): ConnectivityRole {
  if (statusRole(hass, n, r).offline) return { state: 'no_contact' };
  if (r.generation === 'prime') {
    if (r.st('sensor', 'prime_connection_health')?.state === 'error') return { state: 'cloud_offline' };
    return { state: 'ok' };
  }
  if (r.st('binary_sensor', 'mqtt_stale')?.state === 'on') return { state: 'robot_offline' };
  if (r.st('binary_sensor', 'cloud_connected')?.state === 'off') return { state: 'cloud_offline' };
  return { state: 'ok' };
}

// ── readiness (v3.1, B5) ──────────────────────────────────────────────────

/** I34 (Roomba+ 4.9.0b7): a start that waits, from the vacuum's
 *  `waiting_start`. */
export interface WaitingStart {
  /** `battery` (a start with `min_battery`), `ready` (its battery is enough,
   *  the robot is not ready yet; Roomba+ 4.9.0rc4) or `blocking_sensors`. */
  waitingFor: string;
  /** The battery it starts at; null while it waits for the sensors. */
  neededBattery: number | null;
  /** The rooms or zones as the robot names them; empty for the whole home. */
  rooms: string[];
  /** ISO time it waits until. */
  until: string | null;
}

export interface ReadinessRole {
  /** Bin full or missing (v3.0.1, #33). From the bin binary sensors where
   *  they exist — they change only on a real bin event, while readiness
   *  interleaves `saving_map` during a map refresh — else from readiness. */
  bin: 'full' | 'missing' | null;
  /** Prime: a fault blocks a start (`prime_start_blocked`). */
  startBlock: StartCheckRole | null;
  /** Classic: a start waits for the user's blocking sensors
   *  (`start_blocked`, a window open …). */
  startQueued: boolean;
  /** Classic: why the robot will not take a new mission yet, where a start
   *  sent now is accepted and dropped (Roomba+ 4.9.0b6, `ready_for_mission`
   *  off, its `waiting_for`): `map` — after a mission it saves and loads
   *  its map again, up to two minutes after it docked; `settle` — the last
   *  seconds of its hold; `robot` — the robot reports it is not ready.
   *  `mission` and `dock` are not here: the header says those already.
   *  Before 4.9.0b6 only `map`, from `map_saving` (the save only). */
  handoff: 'map' | 'settle' | 'robot' | null;
  /** I34: a start that waits for the battery or the blocking sensors;
   *  null when none does. Roomba+ clears it after the start, when it gives
   *  up, on cancel and on a restart. */
  waitingStart: WaitingStart | null;
  /** The vacuum carries `waiting_start` (null or set): Roomba+ can wait for
   *  the battery (`min_battery`) and cancel a waiting start (I34). */
  canWait: boolean;
  /** The last waiting start was given up in the last 10 minutes, from the
   *  Command event's `start_timeout`: `max_wait` (the time ran out) or
   *  `start_failed` (the robot did not take it). Not for `cancelled` or
   *  `mission_started`: somebody did that. */
  startGaveUp: 'max_wait' | 'start_failed' | null;
  /** `binary_sensor.*_maintenance_due`. */
  maintenanceDue: boolean;
  /** Readiness slug when the robot reports another not-ready state, with
   *  its entity so HA can say it in the integration's words. */
  notReady: { slug: string; entityId: string } | null;
}

export function readinessRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n), now = Date.now()): ReadinessRole {
  const readinessId = r.id('sensor', 'readiness');
  const readiness = readinessId ? (hass.states[readinessId]?.state ?? '') : '';
  const binState = (s: HAState | undefined): 'on' | 'off' | 'unknown' | 'absent' => {
    if (!s) return 'absent';
    return s.state === 'on' || s.state === 'off' ? s.state : 'unknown';
  };
  // Literal keys in the r.st() calls: scripts/contract_check.py finds the
  // entity keys the card uses by that pattern.
  const present = binState(r.st('binary_sensor', 'bin_present'));
  const full = binState(r.st('binary_sensor', 'bin_full'));
  const missing = present === 'off' || (present === 'absent' && readiness === READINESS.NO_BIN);
  const isFull = !missing && (full === 'on' || (full === 'absent' && readiness === READINESS.BIN_FULL));
  const start = startCheckRole(hass, n, r);
  const readyFor = r.st('binary_sensor', 'ready_for_mission');
  const waitingFor = readyFor?.attributes?.waiting_for;
  // 4.9.0b6 says `robot` whenever notReady ≠ 0, also while the robot saves
  // (39) or loads (68) its map; that is the map work, not a problem.
  const mapNotReady = readiness === READINESS.SAVING_MAP || readiness === READINESS.DOWNLOADING_MAP
    || r.st('binary_sensor', 'map_saving')?.state === 'on';
  const fromSensor = readyFor?.state === 'off' && (waitingFor === 'map' || waitingFor === 'settle' || waitingFor === 'robot') ? waitingFor : null;
  const handoff: ReadinessRole['handoff'] = readyFor
    ? (fromSensor === 'robot' && mapNotReady ? 'map' : fromSensor)
    : (r.st('binary_sensor', 'map_saving')?.state === 'on' ? 'map' : null);
  const vacAttrs = hass.states[r.vacuumId]?.attributes ?? {};
  const ws = vacAttrs.waiting_start as Record<string, unknown> | null | undefined;
  const waitingStart: WaitingStart | null = ws && typeof ws === 'object' && typeof ws.waiting_for === 'string'
    ? {
      waitingFor: ws.waiting_for,
      neededBattery: typeof ws.needed_battery === 'number' ? ws.needed_battery : null,
      rooms: Array.isArray(ws.rooms) ? ws.rooms.map(String) : [],
      until: typeof ws.until === 'string' ? ws.until : null,
    }
    : null;
  const cmd = r.st('event', 'command');
  const gaveUpAt = cmd ? Date.parse(cmd.state) : NaN;
  const reason = cmd?.attributes?.reason;
  const startGaveUp = cmd?.attributes?.event_type === 'start_timeout' && (reason === 'max_wait' || reason === 'start_failed')
    && !Number.isNaN(gaveUpAt) && now - gaveUpAt < 10 * 60_000 && now >= gaveUpAt - 60_000
    ? reason : null;
  const ignorable = new Set<string>([READINESS.READY, READINESS.NONE, READINESS.BIN_FULL, READINESS.NO_BIN, 'unknown', 'unavailable', '']);
  return {
    bin: missing ? 'missing' : isFull ? 'full' : null,
    startBlock: start?.blocked ? start : null,
    startQueued: r.st('binary_sensor', 'start_blocked')?.state === 'on',
    handoff,
    waitingStart,
    canWait: Object.prototype.hasOwnProperty.call(vacAttrs, 'waiting_start'),
    startGaveUp,
    maintenanceDue: r.st('binary_sensor', 'maintenance_due')?.state === 'on',
    notReady: readinessId && !ignorable.has(readiness) ? { slug: readiness, entityId: readinessId } : null,
  };
}

// ── battery (v3.1) ────────────────────────────────────────────────────────

export interface BatteryRole {
  level: number;
  charging: boolean;
}

/** Battery level: the battery sensor (no translation_key on either
 *  generation, see entity-ids.ts), else the vacuum's `battery_level`. */
export function batteryRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): BatteryRole | null {
  const id = batterySensorId(hass, n);
  const s = id ? hass.states[id] : undefined;
  const raw = live(s) ? stateNumber(s) : num(hass.states[r.vacuumId]?.attributes?.battery_level);
  if (raw === null) return null;
  const phase = statusRole(hass, n, r).phase;
  return { level: Math.max(0, Math.min(100, Math.round(raw))), charging: phase === 'charging' || phase === 'charging_mid_mission' };
}

// ── clean options (v3.1, B5) ──────────────────────────────────────────────

export type CleanSwitchKey = 'edge_clean' | 'always_finish' | 'gentle_mode';

/** What `clean_room`/`clean_zone` take as `cleaning_mode` (services.yaml). */
export type CleaningMode = 'vacuum' | 'mop' | 'vacuum_and_mop' | 'vacuum_then_mop';

export interface CleanOptionsRole {
  /** `select.*_cleaning_passes` (Classic) — the standing setting. */
  passes: { id: string; state: string } | null;
  /** On/off settings that shape how the robot cleans; null: unavailable. */
  switches: { key: CleanSwitchKey; id: string; on: boolean | null }[];
  /** Carpet boost; since integration 4.2.15 only where the robot reports
   *  the capability. A row left `unavailable` counts as absent (v2.5.0 F9). */
  carpetBoost: { id: string; state: string; options: string[] } | null;
  /** v3.2 (R2): what can be chosen for one run (clean dialog). Nothing
   *  here writes a setting; the values go with `clean_room`/`clean_zone`. */
  run: {
    /** Modes the robot can do; empty: no choice to offer. The cleaning-mode
     *  select's options where it has more than one (the integration filters
     *  them by the robot's capability); a Classic combo (pad and brush)
     *  without that select: all four. A vacuum or a Braava: none. */
    modes: CleaningMode[];
    /** The robot's own current mode, as the default. */
    currentMode: CleaningMode | null;
    /** A mode to send although there is none to choose (a Braava whose
     *  select says it vacuums). */
    sendMode?: CleaningMode | null;
    /** Two passes can be asked for (passes select or Prime two-pass switch). */
    twoPass: boolean;
    /** The robot's own two-pass setting, for "as set". */
    twoPassNow: boolean | null;
    /** Pad wetness for this run (`pad_wetness` of `clean_room`): Classic
     *  mopping robots, 1–3; Prime from Roomba+ 4.9.0b2 (I32), 1 up to the
     *  levels the robot reports (`pad_wetness_levels`, at most 3). */
    wetness: boolean;
    wetnessLevels: number;
    wetnessNow: string | null;
    /** v3.4 b4 (#67): Prime suction for this run. Since Roomba+ 4.8 the
     *  suction select is a pick the next start carries and ends; the card
     *  picks it just before the start. Only the robot's own levels (4.9.0b2:
     *  none at all — no select — where it has one). */
    suction: { id: string; options: string[]; now: string | null } | null;
    /** Smart scrub (`smart_scrub`): offered where the robot mops and the
     *  integration does not say it cannot (Roomba+ 4.9, I23: the vacuum's
     *  `smart_scrub_supported` is false). The integration has no standing
     *  setting for it — "as set" leaves the robot's own per-room choice. */
    smartScrub: boolean;
  };
}

/** The passes option as a key, for the texts before 4.8.0b4 and the keys after. */
export function passesValue(option: string): 'auto' | 'one_pass' | 'two_passes' | null {
  switch (option) {
    case 'auto': case 'Auto': return 'auto';
    case 'one_pass': case 'One pass': return 'one_pass';
    case 'two_passes': case 'Two passes': return 'two_passes';
    default: return null;
  }
}

const MODES: CleaningMode[] = ['vacuum', 'mop', 'vacuum_and_mop', 'vacuum_then_mop'];
/** The suction select's options, lowest first (`low` from Roomba+ 4.9.0b2). */
export const SUCTION = ['low', 'light', 'normal', 'deep'];
const isMode = (v: unknown): v is CleaningMode => typeof v === 'string' && (MODES as string[]).includes(v);

/** A mop without brushes (Braava), as against a Combo. Roomba+ creates the
 *  main brush's sensor on a Braava too (its pad is counted there); the side
 *  brush's only where there are brushes. A bin tells a Combo whose side brush
 *  sensor is disabled: disabled entities are not there for the card. */
export function isMopRobot(r: RobotEntities): boolean {
  return !!r.st('sensor', 'mop_pad') && !r.st('sensor', 'part_edge_brush')
    && !r.st('binary_sensor', 'bin_present') && !r.st('binary_sensor', 'bin_full');
}

export function cleanOptionsRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n)): CleanOptionsRole {
  const sw = (key: CleanSwitchKey, s: HAState | undefined, id: string | null) =>
    s && id ? [{ key, id, on: switchState(s) }] : [];
  // Literal keys in the r.st()/r.id() calls for scripts/contract_check.py.
  const passes = r.st('select', 'cleaning_passes');
  const passesId = r.id('select', 'cleaning_passes');
  const carpet = r.st('select', 'carpet_boost_select');
  const carpetId = r.id('select', 'carpet_boost_select');
  // v3.2 (R2): per-run choices.
  const isPrime = r.generation === 'prime';
  const modeSel = r.st('select', 'prime_cleaning_mode');
  const modeOpts = live(modeSel) && Array.isArray(modeSel.attributes?.options)
    ? (modeSel.attributes.options as unknown[]).filter(isMode) : [];
  // A Braava has nothing to choose: up to Roomba+ 4.9.3 its mode select
  // lists vacuuming too, although the robot reports that it only mops.
  const mopOnly = isMopRobot(r);
  const classicCombo = !isPrime && !!r.st('sensor', 'mop_pad');
  const modes: CleaningMode[] = mopOnly ? [] : modeOpts.length > 1 ? modeOpts : classicCombo ? [...MODES] : [];
  const selected = live(modeSel) && isMode(modeSel.state) ? modeSel.state : null;
  const currentMode = mopOnly ? 'mop' : selected;
  // Roomba+ starts a run without a mode in the select's: one left there
  // from a run that vacuumed (Card up to 3.6) would come back every time.
  const sendMode = mopOnly && selected !== null && selected !== 'mop' ? 'mop' : null;
  const primeTwoPass = r.st('switch', 'prime_two_pass');
  // The passes select's options are "Auto", "One pass", "Two passes" up to
  // integration 4.8.0b3 and `auto`, `one_pass`, `two_passes` from 4.8.0b4;
  // auto lets the robot decide — no yes or no.
  const passesNow = live(passes) ? passesValue(passes.state) : null;
  const twoPassNow = live(primeTwoPass) ? primeTwoPass.state === 'on'
    : passesNow === 'two_passes' ? true : passesNow === 'one_pass' ? false : null;
  const wet = r.st('select', 'reusable_pad_wetness') ?? r.st('select', 'disposable_pad_wetness');
  // Prime (I32): the levels the robot reports; 0 or 1 = no choice, null =
  // not reported yet (a run with a wetness would be refused).
  const primeLevels = Number(hass.states[r.vacuumId]?.attributes?.pad_wetness_levels);
  const primeWet = isPrime && Number.isFinite(primeLevels) && primeLevels >= 2;
  const wetness = (!isPrime && live(wet)) || primeWet;
  const primeWetSel = r.st('select', 'prime_pad_wetness');
  const suctionSel = r.st('select', 'prime_suction_level');
  const suctionId = r.id('select', 'prime_suction_level');
  const suctionOpts = live(suctionSel) && Array.isArray(suctionSel.attributes?.options)
    ? (suctionSel.attributes.options as unknown[]).filter((o): o is string => SUCTION.includes(o as string)) : [];
  return {
    passes: passes && passesId ? { id: passesId, state: passes.state } : null,
    switches: [
      ...sw('edge_clean', r.st('switch', 'edge_clean'), r.id('switch', 'edge_clean')),
      ...sw('always_finish', r.st('switch', 'always_finish'), r.id('switch', 'always_finish')),
      ...sw('gentle_mode', r.st('switch', 'gentle_mode'), r.id('switch', 'gentle_mode')),
    ],
    carpetBoost: carpet && carpetId && carpet.state !== 'unavailable'
      ? { id: carpetId, state: carpet.state, options: Array.isArray(carpet.attributes?.options) ? carpet.attributes.options.map(String) : [] }
      : null,
    run: {
      modes,
      currentMode,
      sendMode,
      twoPass: live(passes) || live(primeTwoPass),
      twoPassNow,
      wetness,
      wetnessLevels: primeWet ? Math.min(3, primeLevels) : wetness ? 3 : 0,
      wetnessNow: primeWet ? (live(primeWetSel) && /^[1-9]$/.test(primeWetSel.state) ? primeWetSel.state : null)
        : wetness ? wet!.state : null,
      suction: isPrime && suctionId && suctionOpts.length > 1
        ? { id: suctionId, options: suctionOpts, now: suctionOpts.includes(suctionSel!.state) ? suctionSel!.state : null }
        : null,
      smartScrub: (modes.some(m => m !== 'vacuum') || wetness) && hass.states[r.vacuumId]?.attributes?.smart_scrub_supported !== false,
    },
  };
}

// ── segments: what the clean dialog lists (v3.2, R1) ─────────────────────

export interface Segment {
  /** Stable key: the room's id with its map (`segment_id`, Roomba+ 4.9), so
   *  a renamed room keeps its place in a selection (X3) and a room of
   *  another floor never takes it: ids repeat from floor to floor. Before
   *  4.9 the floor's name and the id on the rooms map; else the name. */
  key: string;
  /** The room's name, as the map and the run say it. */
  name: string;
  /** What `clean_room` is sent where the name is not enough: the id. Two
   *  floors with a "Hall" are "Hall (Ground)" and "Hall (Upstairs)" in the
   *  select, which `clean_room` does not take as names. */
  send?: string;
  kind: 'room' | 'zone';
  /** Classic: the room a zone lies in (`zone_room`, integration 4.6.3). */
  parent: string | null;
  icon: string | null;
  areaM2: number | null;
}

/** An option's name without what Roomba+ adds where two rooms share one: the
 *  floor, or the map's id while the floors have no names. */
function plainName(option: string, id: unknown, floor: string | undefined): string {
  if (typeof id !== 'string' || !id.includes('/')) return option;
  for (const added of [floor, id.slice(0, id.lastIndexOf('/'))]) {
    if (added && option.endsWith(` (${added})`)) return option.slice(0, -added.length - 3);
  }
  return option;
}

export interface SegmentsRole {
  /** Rooms in the select's order, each followed by its zones (Classic);
   *  zones without a room, and Prime zones, at the end. */
  segments: Segment[];
  /** Classic: zones go into `clean_room` with the rooms. Prime: a zone run
   *  goes through `clean_zone`, alone (until Plan I19). */
  zonesWithRooms: boolean;
}

/**
 * v3.3 (integration 4.8, I19/I20): `primeMixed` — the integration's
 * `clean_room` takes Prime zones among the rooms (4.8-17) and names each
 * Prime zone's room (`zone_room`, 4.8-19). Then a Prime run may mix rooms
 * and zones like a Classic one, and zones sit under their room. Before 4.8
 * a Prime run is rooms or zones (`clean_zone`).
 */
export function segmentsRole(hass: HomeAssistant, n: string, r: RobotEntities = robot(hass, n), opts: { primeMixed?: boolean } = {}): SegmentsRole {
  const isPrime = r.generation === 'prime';
  const mixed = !isPrime || !!opts.primeMixed;
  const selId = isPrime ? r.id('select', 'prime_zone_select') : zoneSelectId(hass, n);
  const sel = selId ? hass.states[selId] : undefined;
  if (!sel || sel.state === 'unavailable') return { segments: [], zonesWithRooms: mixed };
  const options = Array.isArray(sel.attributes?.options) ? (sel.attributes.options as unknown[]).map(String) : [];
  const segType = objAttr<string>(sel, 'segment_type');
  const zoneRoom = objAttr<string>(sel, 'zone_room');
  const icons = objAttr<string>(sel, 'region_icons');
  const areas = objAttr<number>(sel, 'region_areas_m2');
  const floors = objAttr<string>(sel, 'segment_map');
  const ids = isPrime ? objAttr<string>(sel, 'segment_id') : {};
  const robotFloor = typeof sel.attributes?.robot_on_map === 'string' ? sel.attributes.robot_on_map as string : null;

  // Ids from the rooms map (both generations): {id: {name}}.
  const mapRooms = objAttr<{ name?: string }>(r.st('image', 'rooms_map'), 'rooms');
  const idByName = new Map<string, string>();
  for (const [id, v] of Object.entries(mapRooms)) if (v?.name) idByName.set(v.name, id);

  const prime = isPrime ? new Set(roomsRole(hass, n, r).rooms) : null;
  const kindOf = (o: string): 'room' | 'zone' => {
    if (segType[o] === 'zone' || segType[o] === 'room') return segType[o] as 'room' | 'zone';
    if (prime) return prime.has(o) ? 'room' : 'zone';
    return 'room';
  };
  // Prime: the floor the robot is on (one clean_room cannot span floors).
  const onFloor = (o: string) => !isPrime || !robotFloor || !floors[o] || floors[o] === robotFloor;
  // A Classic account has one select per map.
  const cloudSelect = !isPrime && r.ids('select', 'cloud_smart_zone_select').includes(selId!);
  const keyOf = (o: string): string => {
    if (typeof ids[o] === 'string') return `seg:${ids[o]}`;
    const map = isPrime ? floors[o] : cloudSelect ? selId : '';
    const at = map ? `${map}/` : '';
    return idByName.has(o) ? `id:${at}${idByName.get(o)}` : `name:${at}${o}`;
  };
  // Another floor chosen in Roomba+ (its map select) is the only one
  // offered then, while `robot_on_map` still names the robot's last one.
  const offered = options.some(o => floors[o] === robotFloor) ? options.filter(onFloor) : options;
  // "Hall (Ground)" is the Hall of the floor the robot is on; the label
  // stays where both floors' halls are offered.
  const plain = (o: string) => idByName.has(o) ? o : plainName(o, ids[o], floors[o]);
  const nameOf = (o: string) => offered.filter(x => plain(x) === plain(o)).length === 1 ? plain(o) : o;
  const seg = (o: string): Segment => ({
    key: keyOf(o),
    name: nameOf(o),
    ...(plain(o) !== o ? { send: ids[o] } : {}),
    kind: kindOf(o),
    parent: mixed && kindOf(o) === 'zone' && typeof zoneRoom[o] === 'string' ? zoneRoom[o] : null,
    icon: typeof icons[o] === 'string' ? icons[o] : null,
    areaM2: typeof areas[o] === 'number' ? areas[o] : null,
  });
  const all = offered.map(seg);
  const rooms = all.filter(s => s.kind === 'room');
  const zones = all.filter(s => s.kind === 'zone');
  const ordered: Segment[] = [];
  for (const room of rooms) {
    ordered.push(room);
    if (mixed) ordered.push(...zones.filter(z => z.parent === room.name));
  }
  const roomNames = new Set(rooms.map(x => x.name));
  ordered.push(...zones.filter(z => !mixed || !z.parent || !roomNames.has(z.parent)));
  return { segments: ordered, zonesWithRooms: mixed };
}

// ── whole model ───────────────────────────────────────────────────────────

export interface RobotModel {
  generation: Generation;
  vacuumId: string;
  status: StatusRole;
  error: ErrorRole;
  startCheck: StartCheckRole | null;
  rooms: RoomsRole;
  favorites: FavoriteItem[];
  parts: PartRole[];
  dock: DockRole | null;
  connectivity: ConnectivityRole;
  readiness: ReadinessRole;
  battery: BatteryRole | null;
  cleanOptions: CleanOptionsRole;
}

export function robotModel(hass: HomeAssistant, n: string): RobotModel {
  const r = robot(hass, n);
  return {
    generation: r.generation,
    vacuumId: r.vacuumId,
    status: statusRole(hass, n, r),
    error: errorRole(hass, n, r),
    startCheck: startCheckRole(hass, n, r),
    rooms: roomsRole(hass, n, r),
    favorites: favoriteList(hass, n),
    parts: primePartsRole(hass, n, r),
    dock: primeDockRole(hass, n, r),
    connectivity: connectivityRole(hass, n, r),
    readiness: readinessRole(hass, n, r),
    battery: batteryRole(hass, n, r),
    cleanOptions: cleanOptionsRole(hass, n, r),
  };
}
