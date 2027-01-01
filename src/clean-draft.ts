/**
 * clean-draft.ts — v3.2 (R1, R2, X2, X3): what the user is putting together
 * in the clean dialog, as plain data with pure functions.
 *
 * - **Tap order is clean order** (X2): `picked` is the list of segment keys
 *   in the order they were tapped; it is sent with `ordered: true`.
 * - **Keys, not names** (X3): a room keeps its place when it is renamed
 *   (the key is its id, with its map where known). A picked key that is no longer
 *   offered (map relearnt) is *stale*: shown struck through, never sent. An
 *   empty request is never sent.
 * - **Rooms and zones** (#256): Classic cleans both in one `clean_room`;
 *   Prime cleans zones only through `clean_zone`, so a Prime draft holds
 *   one kind — tapping the other kind asks first (`pendingSwitch`).
 * - **Options for this run only** (R2, U12): `null` means "as the robot is
 *   set" and is not sent; nothing here writes a setting.
 *
 * No DOM, no `hass`: tested on its own (tests/clean-draft.test.ts).
 */
import type { Segment, CleaningMode, CleanOptionsRole } from './robot-model.js';

export type DialogTab = 'rooms' | 'favorites' | 'suggestions';

export interface RunOptions {
  mode: CleaningMode | null;
  /** true: two passes; null: as the robot is set. */
  twoPass: true | null;
  wetness: '1' | '2' | '3' | null;
  /** true: smart scrub; null: as the robot does it. */
  smartScrub: true | null;
  /** v3.4 b4 (#67), Prime: a suction select option (`low` … `deep`) picked
   *  for this run; null: as picked or set. */
  suction: string | null;
  /** I34 (Roomba+ 4.9.0b7): true — start once the battery covers the run
   *  (`min_battery: auto`); null: now. Sent only where the dialog offers
   *  it (`waitOffered`). */
  waitBattery: true | null;
}

export interface CleanDraft {
  picked: string[];
  /** The entry ↑/↓ moves: the one tapped last. */
  focus: string | null;
  options: RunOptions;
  tab: DialogTab;
  /** Prime: a segment of the other kind was tapped; waits for a yes. */
  pendingSwitch: string | null;
}

export const emptyDraft = (): CleanDraft => ({
  picked: [], focus: null, options: { mode: null, twoPass: null, wetness: null, smartScrub: null, suction: null, waitBattery: null }, tab: 'rooms', pendingSwitch: null,
});

const byKey = (segments: Segment[]) => new Map(segments.map(s => [s.key, s]));

/** Tap a segment: add it at the end, or take it out (the rest move up). */
export function toggle(d: CleanDraft, key: string, segments: Segment[], zonesWithRooms: boolean): CleanDraft {
  if (d.picked.includes(key)) {
    const picked = d.picked.filter(k => k !== key);
    return { ...d, picked, focus: d.focus === key ? (picked[picked.length - 1] ?? null) : d.focus, pendingSwitch: null };
  }
  const seg = byKey(segments).get(key);
  if (!seg) return d;
  if (!zonesWithRooms) {
    const kinds = new Set(d.picked.map(k => byKey(segments).get(k)?.kind).filter(Boolean));
    if (kinds.size > 0 && !kinds.has(seg.kind)) return { ...d, pendingSwitch: key };
  }
  return { ...d, picked: [...d.picked, key], focus: key, pendingSwitch: null };
}

/** Yes to the switch: the draft holds the tapped segment alone. */
export function confirmSwitch(d: CleanDraft): CleanDraft {
  if (!d.pendingSwitch) return d;
  return { ...d, picked: [d.pendingSwitch], focus: d.pendingSwitch, pendingSwitch: null };
}

export function cancelSwitch(d: CleanDraft): CleanDraft {
  return { ...d, pendingSwitch: null };
}

/** Move the focused entry one place earlier (-1) or later (+1). */
export function move(d: CleanDraft, dir: -1 | 1): CleanDraft {
  const i = d.focus ? d.picked.indexOf(d.focus) : -1;
  const j = i + dir;
  if (i < 0 || j < 0 || j >= d.picked.length) return d;
  const picked = [...d.picked];
  [picked[i], picked[j]] = [picked[j], picked[i]];
  return { ...d, picked };
}

export function setFocus(d: CleanDraft, key: string): CleanDraft {
  return d.picked.includes(key) ? { ...d, focus: key } : d;
}

export function clear(d: CleanDraft): CleanDraft {
  // A wait for the battery is for that one start, not the next one.
  return { ...d, picked: [], focus: null, pendingSwitch: null, options: { ...d.options, waitBattery: null } };
}

/** After a start: what it cleans is no longer picked. Rooms tapped while the
 *  answer was awaited stay. */
export function started(d: CleanDraft, sent: string[]): CleanDraft {
  const picked = d.picked.filter(k => !sent.includes(k));
  return { ...clear(d), picked, focus: picked[picked.length - 1] ?? null };
}

export function setOption<K extends keyof RunOptions>(d: CleanDraft, k: K, v: RunOptions[K]): CleanDraft {
  return { ...d, options: { ...d.options, [k]: v } };
}

export function setTab(d: CleanDraft, tab: DialogTab): CleanDraft {
  return { ...d, tab };
}

/** Put a list of names in as the selection (a suggestion taken over),
 *  in that order; names not offered are left out. */
export function fromNames(d: CleanDraft, names: string[], segments: Segment[]): CleanDraft {
  const byName = new Map(segments.map(s => [s.name, s.key]));
  const picked = [...new Set(names.map(nm => byName.get(nm)).filter((k): k is string => !!k))];
  return { ...d, picked, focus: picked[picked.length - 1] ?? null, pendingSwitch: null, tab: 'rooms' };
}

export interface Picked {
  key: string;
  /** 1-based place in the run; null for a stale entry. */
  n: number | null;
  segment: Segment | null;
}

/** The picked entries with their numbers; stale ones keep their row but no number. */
export function pickedList(d: CleanDraft, segments: Segment[]): Picked[] {
  const map = byKey(segments);
  let n = 0;
  return d.picked.map(key => {
    const segment = map.get(key) ?? null;
    return { key, n: segment ? ++n : null, segment };
  });
}

/** The number a segment carries in the run, or null when not picked. */
export function numberOf(d: CleanDraft, key: string, segments: Segment[]): number | null {
  return pickedList(d, segments).find(p => p.key === key)?.n ?? null;
}

export interface CleanRequest {
  service: 'clean_room' | 'clean_zone';
  data: Record<string, unknown>;
  /** The names in run order, for the button and the active run. */
  names: string[];
}

/**
 * What to send, or null when nothing would be cleaned. `entityId` is the
 * robot; `zonesWithRooms` from `segmentsRole()` (Classic true: zones go in
 * `clean_room`; Prime false: a zone run goes through `clean_zone`). Options
 * left on "as set" are not sent.
 */
export function request(d: CleanDraft, segments: Segment[], entityId: string, zonesWithRooms: boolean, suctionWithStart = false, waitForBattery = false): CleanRequest | null {
  const live = pickedList(d, segments).filter(p => p.segment);
  if (live.length === 0) return null;
  const names = live.map(p => p.segment!.name);
  const send = live.map(p => p.segment!.send ?? p.segment!.name);
  const opts: Record<string, unknown> = {};
  if (d.options.mode) opts.cleaning_mode = d.options.mode;
  if (d.options.twoPass) opts.two_pass = true;
  if (d.options.wetness) opts.pad_wetness = d.options.wetness;
  if (d.options.smartScrub) opts.smart_scrub = true;
  // I33 (Roomba+ 4.9.0b5): the suction goes with the start. Roomba+ gives
  // it to each room that vacuums, none to one that only mops, as the app.
  if (suctionWithStart && d.options.suction) opts.suction_level = d.options.suction;
  // I34: Roomba+ holds the start until the battery covers these rooms, by
  // the same rule as plan_clean's battery_needed.
  if (waitForBattery && d.options.waitBattery) opts.min_battery = 'auto';
  // Prime: zones go alone through clean_zone; Classic sends zones as rooms.
  const viaZone = !zonesWithRooms && live.every(p => p.segment!.kind === 'zone');
  return viaZone
    ? { service: 'clean_zone', data: { entity_id: entityId, zone_name: send, ...opts }, names }
    : { service: 'clean_room', data: { entity_id: entityId, room_name: send, ordered: true, ...opts }, names };
}

/**
 * The options that go with this run: each one the robot is offered now
 * and that fits the mode the run cleans in. A choice made while it was
 * offered and gone since (Roomba+ says the robot cannot scrub, review b3
 * #11), a wetness for a run that only vacuums, a suction for one that
 * only mops (the iRobot app sends none there), a level the robot does not
 * have — all left out, never sent.
 */
export function forRun(o: RunOptions, run: CleanOptionsRole['run']): RunOptions {
  const mode = o.mode ?? run.currentMode;
  const wetness = o.wetness && run.wetness && mode !== 'vacuum' && Number(o.wetness) <= run.wetnessLevels ? o.wetness : null;
  const suction = o.suction && run.suction && mode !== 'mop' && run.suction.options.includes(o.suction) ? o.suction : null;
  return { ...o, wetness, suction, smartScrub: o.smartScrub && run.smartScrub ? true : null };
}

/** Drop stale keys (after a start, or when the user asks). */
export function dropStale(d: CleanDraft, segments: Segment[]): CleanDraft {
  const map = byKey(segments);
  const picked = d.picked.filter(k => map.has(k));
  return { ...d, picked, focus: d.focus && map.has(d.focus) ? d.focus : (picked[picked.length - 1] ?? null) };
}
