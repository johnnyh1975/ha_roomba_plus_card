/**
 * v3.2 (R4): the started run's life cycle. The first four cases are the
 * fork's (Better Xiaomi Vacuum Map Card, test/regressions/active-room-run.test.ts,
 * MIT — see THIRD_PARTY_NOTICES), adapted to names; the rest cover what the
 * port relies on in the card.
 */
import { describe, it, expect } from 'vitest';
import {
  ACTIVE_ROOM_RUN_START_GRACE_MS, ACTIVE_ROOM_RUN_MAX_AGE_MS, ActiveRoomRun,
  advanceActiveRoomRun, nextActiveRoomRunDeadline,
} from '../src/active-room-run';

const run = (o: Partial<ActiveRoomRun> = {}): ActiveRoomRun =>
  ({ entity: 'vacuum.j9', names: ['Kitchen', 'Hall'], startedAt: 1_000, seenActive: false, ...o });

describe('advanceActiveRoomRun (from the fork)', () => {
  it('keeps a run that has not started yet within the grace period', () => {
    const pending = run();
    expect(advanceActiveRoomRun(pending, 'docked', 1_000 + 30_000)).toBe(pending);
  });

  it('drops a run the vacuum never started', () => {
    expect(advanceActiveRoomRun(run(), 'docked', 1_000 + ACTIVE_ROOM_RUN_START_GRACE_MS + 1)).toBeUndefined();
  });

  it('marks the run active once the vacuum works, and keeps it through pause and return', () => {
    const active = advanceActiveRoomRun(run(), 'cleaning', 2_000);
    expect(active).toMatchObject({ seenActive: true, names: ['Kitchen', 'Hall'] });
    expect(advanceActiveRoomRun(active, 'paused', 3_000)).toBe(active);
    expect(advanceActiveRoomRun(active, 'returning', 4_000)).toBe(active);
  });

  it('ends the run the moment the vacuum is done after it was seen working', () => {
    for (const state of ['docked', 'idle', 'error']) {
      expect(advanceActiveRoomRun(run({ seenActive: true }), state, 5_000)).toBeUndefined();
    }
  });
});

describe('advanceActiveRoomRun (what the card relies on)', () => {
  it('"cleaning" from before the start is not this run — until its last_changed moves', () => {
    const r = run({ reportedState: 'cleaning', reportedChangedAt: 't0' });
    expect(advanceActiveRoomRun(r, 'cleaning', 2_000, 't0')).toBe(r);
    expect(advanceActiveRoomRun(r, 'cleaning', 2_000, 't1')?.seenActive).toBe(true);
  });

  it('"returning" after the start is the previous job, not this one', () => {
    const r = run({ reportedState: 'cleaning', reportedChangedAt: 't0' });
    expect(advanceActiveRoomRun(r, 'returning', 2_000, 't1')?.seenActive).toBe(false);
  });

  it('unavailable neither starts nor ends a run', () => {
    const active = run({ seenActive: true });
    expect(advanceActiveRoomRun(active, 'unavailable', 2_000)).toBe(active);
    expect(advanceActiveRoomRun(run(), 'unknown', 2_000)?.seenActive).toBe(false);
  });

  it('a run is never shown longer than the maximum age', () => {
    expect(advanceActiveRoomRun(run({ seenActive: true }), 'cleaning', 1_000 + ACTIVE_ROOM_RUN_MAX_AGE_MS + 1)).toBeUndefined();
  });

  it('the next deadline: start grace while pending, maximum age once running', () => {
    expect(nextActiveRoomRunDeadline(run())).toBe(1_000 + ACTIVE_ROOM_RUN_START_GRACE_MS + 1);
    expect(nextActiveRoomRunDeadline(run({ seenActive: true }))).toBe(1_000 + ACTIVE_ROOM_RUN_MAX_AGE_MS + 1);
  });
});
