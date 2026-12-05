/*! active-room-run.ts — from "Better Xiaomi Vacuum Map Card"
 * https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card
 * src/model/active-room-run.ts at commit 567298f22832ef2ecdfeeaff7811fc53642c1e04
 * Copyright (c) 2021 Piotr Machowski — MIT License (see THIRD_PARTY_NOTICES).
 * Ported in Roomba+ Card 3.2 (R4). Kept: the run's life cycle
 * (`advanceActiveRoomRun`, `nextActiveRoomRunDeadline`) and its constants,
 * unchanged. Left out: browser storage, map/mode identity, zone geometry and
 * the room lock — the card keeps the run in memory, per robot, and shows it
 * in the header only. Rooms are names (what `clean_room` was sent).
 */

/** The room run the card started last, so the order stays visible while the
 *  robot works through it — until the integration reports its own order. */
export interface ActiveRoomRun {
  /** The vacuum entity the run was sent to. */
  entity: string;
  /** Rooms (or zones) in cleaning order, as sent. */
  names: string[];
  /** Epoch ms when the call was sent. */
  startedAt: number;
  /** True once the vacuum has reported a working state after the start. */
  seenActive: boolean;
  /**
   * The vacuum's state and its `last_changed` when the call was sent. That
   * report predates the command. Compared as values, never against the
   * browser clock.
   */
  reportedState?: string;
  reportedChangedAt?: string;
}

/** Vacuum states that mean a run is still in progress, including the trip back between rooms. */
export const ACTIVE_VACUUM_STATES: ReadonlySet<string> = new Set(['cleaning', 'paused', 'returning']);

/** How long a run may wait for the vacuum to report a working state. */
export const ACTIVE_ROOM_RUN_START_GRACE_MS = 3 * 60 * 1000;

/** The longest a run can be shown (a robot that never comes back). */
export const ACTIVE_ROOM_RUN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

const UNINFORMATIVE_STATES: ReadonlySet<string> = new Set(['unavailable', 'unknown']);

function isInformative(state: string | undefined): state is string {
  return state !== undefined && !UNINFORMATIVE_STATES.has(state);
}

function isWorking(state: string | undefined): boolean {
  return isInformative(state) && ACTIVE_VACUUM_STATES.has(state);
}

/**
 * Advances a run with the vacuum's current state. Returns the same object
 * when nothing changed, an updated copy when the run first becomes active,
 * and undefined when the run is over: the vacuum reported a non-working state
 * (docked, idle, error …) after it was seen working, or it never started
 * within the start grace period.
 *
 * While the run is pending, only `cleaning` reported after the call counts as
 * its start: a different state than the one shown at Start, or the same state
 * with a new `last_changed`. `returning` and `paused` are never the start of a
 * room job. `unavailable` and `unknown` neither start nor end a run.
 */
export function advanceActiveRoomRun(
  run: ActiveRoomRun | undefined,
  vacuumState: string | undefined,
  now: number,
  lastChanged?: string,
): ActiveRoomRun | undefined {
  if (!run) return undefined;
  if (now - run.startedAt > ACTIVE_ROOM_RUN_MAX_AGE_MS) return undefined;
  if (run.seenActive) return isWorking(vacuumState) || !isInformative(vacuumState) ? run : undefined;
  if (vacuumState === 'cleaning' && isNewReport(run, vacuumState, lastChanged)) return { ...run, seenActive: true };
  if (now - run.startedAt > ACTIVE_ROOM_RUN_START_GRACE_MS)
    return vacuumState === 'cleaning' ? { ...run, seenActive: true } : undefined;
  return run;
}

/** True when the state is not the report that was shown when the call was sent. */
function isNewReport(run: ActiveRoomRun, vacuumState: string | undefined, lastChanged: string | undefined): boolean {
  if (run.reportedState === undefined) return true;
  if (vacuumState !== run.reportedState) return true;
  return run.reportedChangedAt !== undefined && lastChanged !== undefined && lastChanged !== run.reportedChangedAt;
}

/**
 * The epoch ms at which `advanceActiveRoomRun` would change the run if the
 * vacuum's state stayed as it is. The card re-checks the run then, because a
 * quiet Home Assistant sends no update that would do it.
 */
export function nextActiveRoomRunDeadline(run: ActiveRoomRun): number {
  const maxAge = run.startedAt + ACTIVE_ROOM_RUN_MAX_AGE_MS + 1;
  return run.seenActive ? maxAge : Math.min(maxAge, run.startedAt + ACTIVE_ROOM_RUN_START_GRACE_MS + 1);
}
