import { describe, it, expect } from 'vitest';
import {
  emptyDraft, toggle, confirmSwitch, cancelSwitch, move, setFocus, clear, setOption, fromNames,
  pickedList, numberOf, request, dropStale, forRun, suctionWithStart,
} from '../src/clean-draft';
import type { RunOptions } from '../src/clean-draft';
import type { Segment, CleanOptionsRole } from '../src/robot-model';

const room = (name: string, id?: string): Segment =>
  ({ key: id ? `id:${id}` : `name:${name}`, name, kind: 'room', parent: null, icon: null, areaM2: null });
const zone = (name: string, parent: string | null = null): Segment =>
  ({ key: `name:${name}`, name, kind: 'zone', parent, icon: null, areaM2: null });

const K = room('Kitchen', '1'), H = room('Hall', '2'), L = room('Living', '3');
const T = zone('Under table', 'Kitchen');
const segs = [K, T, H, L];

describe('clean draft — order (X2)', () => {
  it('tap order is clean order; untapping moves the rest up', () => {
    let d = emptyDraft();
    d = toggle(d, H.key, segs, true);
    d = toggle(d, K.key, segs, true);
    d = toggle(d, L.key, segs, true);
    expect(pickedList(d, segs).map(p => [p.segment?.name, p.n])).toEqual([['Hall', 1], ['Kitchen', 2], ['Living', 3]]);
    d = toggle(d, H.key, segs, true);
    expect(numberOf(d, K.key, segs)).toBe(1);
    expect(numberOf(d, H.key, segs)).toBeNull();
  });

  it('↑/↓ move the entry tapped last, not past the ends', () => {
    let d = emptyDraft();
    for (const s of [K, H, L]) d = toggle(d, s.key, segs, true);
    d = move(d, -1);                                 // Living before Hall
    expect(d.picked).toEqual([K.key, L.key, H.key]);
    d = move(d, -1); d = move(d, -1);                // stops at the top
    expect(d.picked).toEqual([L.key, K.key, H.key]);
    d = setFocus(d, H.key); d = move(d, 1);          // already last
    expect(d.picked).toEqual([L.key, K.key, H.key]);
  });

  it('clear empties the selection', () => {
    expect(clear(toggle(emptyDraft(), K.key, segs, true)).picked).toEqual([]);
  });
});

describe('clean draft — request', () => {
  it('Classic: rooms and zones in one clean_room, in order, ordered: true', () => {
    let d = emptyDraft();
    d = toggle(d, T.key, segs, true);
    d = toggle(d, H.key, segs, true);
    expect(request(d, segs, 'vacuum.j9', true)).toEqual({
      service: 'clean_room', names: ['Under table', 'Hall'],
      data: { entity_id: 'vacuum.j9', room_name: ['Under table', 'Hall'], ordered: true },
    });
  });

  it('options only when chosen; "as set" sends nothing (U12)', () => {
    let d = toggle(emptyDraft(), K.key, segs, true);
    d = setOption(d, 'mode', 'mop');
    d = setOption(d, 'twoPass', true);
    d = setOption(d, 'wetness', '2');
    d = setOption(d, 'smartScrub', true);
    expect(request(d, segs, 'vacuum.j9', true)?.data).toEqual({
      entity_id: 'vacuum.j9', room_name: ['Kitchen'], ordered: true, cleaning_mode: 'mop', two_pass: true, pad_wetness: '2', smart_scrub: true,
    });
  });

  it('Prime: a zone run goes through clean_zone', () => {
    const P = zone('Carpet');
    const d = toggle(emptyDraft(), P.key, [K, P], false);
    expect(request(d, [K, P], 'vacuum.max', false)).toEqual({
      service: 'clean_zone', names: ['Carpet'], data: { entity_id: 'vacuum.max', zone_name: ['Carpet'] },
    });
  });

  it('I33: the suction with the start (Roomba+ 4.9.0b5) where the caller says so, with clean_zone too', () => {
    const P = zone('Carpet');
    const d = setOption(toggle(emptyDraft(), P.key, [K, P], false), 'suction', 'deep');
    expect(request(d, [K, P], 'vacuum.max', false, true)!.data).toMatchObject({ zone_name: ['Carpet'], suction_level: 'deep' });
    // Older Roomba+ refuses the field.
    expect(request(d, [K, P], 'vacuum.max', false)!.data).not.toHaveProperty('suction_level');
  });

  it('I33: the suction goes with the start only where no room of the run only mops', () => {
    const run = (over: Partial<CleanOptionsRole['run']> = {}): CleanOptionsRole['run'] => ({
      modes: ['vacuum', 'mop', 'vacuum_and_mop'], currentMode: null, twoPass: false, twoPassNow: null,
      wetness: true, wetnessLevels: 3, wetnessNow: null, suction: { id: 'select.s', options: ['low', 'deep'], now: null }, smartScrub: false, ...over });
    const o = (mode: RunOptions['mode']): RunOptions => ({ mode, twoPass: null, wetness: null, smartScrub: null, suction: 'deep' });
    expect(suctionWithStart(o('vacuum'), run())).toBe(true);
    expect(suctionWithStart(o('vacuum_and_mop'), run())).toBe(true);
    expect(suctionWithStart(o('mop'), run())).toBe(false);
    // As set: the mode Roomba+'s select shows, which every room takes.
    expect(suctionWithStart(o(null), run({ currentMode: 'vacuum' }))).toBe(true);
    expect(suctionWithStart(o(null), run({ currentMode: 'mop' }))).toBe(false);
    // Mode not known (the select unknown): a room may be set to only mop.
    expect(suctionWithStart(o(null), run())).toBe(false);
    // A Prime robot that only vacuums: its select shows vacuum, no choice.
    expect(suctionWithStart(o(null), run({ modes: [], wetness: false, currentMode: 'vacuum' }))).toBe(true);
  });

  it('an empty draft sends nothing', () => {
    expect(request(emptyDraft(), segs, 'vacuum.j9', true)).toBeNull();
  });
});

describe('clean draft — stale entries (X3)', () => {
  it('a renamed room keeps its place (key is its id)', () => {
    const d = toggle(emptyDraft(), K.key, segs, true);
    const renamed = [room('Küche', '1'), H];
    expect(request(d, renamed, 'vacuum.j9', true)?.names).toEqual(['Küche']);
  });

  it('a room gone from the map stays visible without a number and is never sent', () => {
    let d = emptyDraft();
    d = toggle(d, K.key, segs, true);
    d = toggle(d, H.key, segs, true);
    const after = [H, L];                    // map relearnt: Kitchen gone
    expect(pickedList(d, after).map(p => p.n)).toEqual([null, 1]);
    expect(request(d, after, 'vacuum.j9', true)?.names).toEqual(['Hall']);
    expect(request(d, [L], 'vacuum.j9', true)).toBeNull();
    expect(dropStale(d, after).picked).toEqual([H.key]);
  });
});

describe('clean draft — Prime keeps one kind per run (E5)', () => {
  const P = zone('Carpet');
  const prime = [K, H, P];
  it('a zone tapped while rooms are picked waits for a yes', () => {
    let d = toggle(emptyDraft(), K.key, prime, false);
    d = toggle(d, P.key, prime, false);
    expect(d.picked).toEqual([K.key]);
    expect(d.pendingSwitch).toBe(P.key);
    expect(cancelSwitch(d).picked).toEqual([K.key]);
    const yes = confirmSwitch(d);
    expect(yes.picked).toEqual([P.key]);
    expect(yes.pendingSwitch).toBeNull();
  });
  it('negative control: Classic mixes without asking', () => {
    const d = toggle(toggle(emptyDraft(), K.key, segs, true), T.key, segs, true);
    expect(d.picked).toEqual([K.key, T.key]);
    expect(d.pendingSwitch).toBeNull();
  });
});

describe('clean draft — suggestions taken over', () => {
  it('names in the suggested order; unknown names left out', () => {
    const d = fromNames(emptyDraft(), ['Living', 'Attic', 'Kitchen'], segs);
    expect(d.picked).toEqual([L.key, K.key]);
    expect(d.tab).toBe('rooms');
  });
});

// v3.4 b4 (#67): only what the robot is offered and the mode fits is sent.
describe('clean draft — options for this run', () => {
  const run = (over: Record<string, unknown> = {}) => ({
    modes: ['vacuum', 'mop', 'vacuum_and_mop'], currentMode: 'vacuum_and_mop', twoPass: false, twoPassNow: null,
    wetness: true, wetnessLevels: 2, wetnessNow: null, smartScrub: true,
    suction: { id: 'select.r_prime_suction_level', options: ['light', 'normal', 'deep'], now: null }, ...over,
  }) as Parameters<typeof forRun>[1];
  const o = (over: Record<string, unknown>) => ({ mode: null, twoPass: null, wetness: null, smartScrub: null, suction: null, ...over }) as Parameters<typeof forRun>[0];

  it('a suction and a wetness the robot has go with a run that vacuums and mops', () =>
    expect(forRun(o({ suction: 'deep', wetness: '2' }), run())).toMatchObject({ suction: 'deep', wetness: '2' }));
  it('no wetness when the run only vacuums; no suction when it only mops — picked or the robot\'s own mode', () => {
    expect(forRun(o({ mode: 'vacuum', suction: 'deep', wetness: '2' }), run())).toMatchObject({ suction: 'deep', wetness: null });
    expect(forRun(o({ mode: 'mop', suction: 'deep', wetness: '2' }), run())).toMatchObject({ suction: null, wetness: '2' });
    expect(forRun(o({ suction: 'deep', wetness: '2' }), run({ currentMode: 'mop' }))).toMatchObject({ suction: null, wetness: '2' });
  });
  it('a level the robot does not have, or an option gone since, is not sent', () => {
    expect(forRun(o({ wetness: '3', suction: 'low' }), run())).toMatchObject({ wetness: null, suction: null });
    expect(forRun(o({ wetness: '1', suction: 'deep', smartScrub: true }), run({ wetness: false, suction: null, smartScrub: false })))
      .toMatchObject({ wetness: null, suction: null, smartScrub: null });
  });
  it('mode not picked and not known: both go — the robot may do either', () =>
    expect(forRun(o({ suction: 'deep', wetness: '2' }), run({ currentMode: null }))).toMatchObject({ suction: 'deep', wetness: '2' }));
});
