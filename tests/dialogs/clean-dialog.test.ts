// @vitest-environment happy-dom
/**
 * v3.2 (R1–R3): the clean dialog as markup — what it offers, what it says
 * before a start, and what it would send. The card's handling (open, Esc,
 * focus, start) is in tests/roomba-plus-card.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { renderCleanDialog, precheck, startLabel, tabOwnsOp, CleanDialogProps, CLEAN_RUN_OP, waitOffered, waitKept } from '../../src/dialogs/clean-dialog';
import { emptyDraft, toggle, setTab, CleanDraft } from '../../src/clean-draft';
import type { Segment, ReadinessRole } from '../../src/robot-model';
import { toHtml, fakeOps } from '../lit-string';

const room = (name: string, id?: string): Segment =>
  ({ key: id ? `id:${id}` : `name:${name}`, name, kind: 'room', parent: null, icon: null, areaM2: null });
const zone = (name: string, parent: string | null = null): Segment =>
  ({ key: `name:${name}`, name, kind: 'zone', parent, icon: null, areaM2: null });

const K = room('Kitchen', '1'), H = room('Hall', '2'), T = zone('Under table', 'Kitchen'), R = zone('Rug');
const classic = { segments: [K, T, H, R], zonesWithRooms: true };

const ready: ReadinessRole = { bin: null, startBlock: null, startQueued: false, handoff: null, waitingStart: null, canWait: false, startGaveUp: null, maintenanceDue: false, notReady: null };
const noRun = { modes: [], currentMode: null, twoPass: false, twoPassNow: null, wetness: false, wetnessLevels: 0, wetnessNow: null, suction: null, smartScrub: false };

function props(over: Partial<CleanDialogProps> = {}): CleanDialogProps {
  return {
    lang: 'en', locale: 'en', timeZone: 'UTC', entityId: 'vacuum.j9', robotLabel: 'j9',
    draft: emptyDraft(), segs: classic, run: noRun, readiness: ready, connectivity: { state: 'ok' },
    favorites: [], canRepeat: false, overdue: [], hasSuggestions: false, plan: null, docked: true,
    ops: fakeOps(), confirmPending: null, ...over,
  } as CleanDialogProps;
}
const draftOf = (...segs: Segment[]): CleanDraft => segs.reduce((d, s) => toggle(d, s.key, classic.segments, true), emptyDraft());
const html = (p: CleanDialogProps) => toHtml(renderCleanDialog(p));

describe('clean dialog — rooms tab', () => {
  it('Classic zones sit under their room; zones without a room in their own group', () => {
    const h = html(props());
    expect(h.indexOf('Kitchen')).toBeLessThan(h.indexOf('Under table'));
    expect(h.indexOf('Under table')).toBeLessThan(h.indexOf('Hall'));
    expect(h).toMatch(/rpc-clean-row--sub[^]*Under table/);
    expect(h).toMatch(/Zones[^]*Rug/);
  });

  it('picked segments carry their number; the start button names them', () => {
    const h = html(props({ draft: draftOf(H, K) }));
    const hall = h.match(/<button[^>]*data-clean-seg="id:2"[^>]*>/)?.[0] ?? '';
    expect(hall).toContain('aria-pressed="true"');
    expect(hall).toContain('Hall, number 1 in the order');
    expect(h).toContain('Clean Hall, Kitchen');
  });

  it('nothing picked: the start button is disabled and asks to choose', () => {
    const h = html(props());
    expect(h.match(/<button[^>]*data-clean-start[^>]*>/)?.[0]).toContain('disabled');
    expect(h).toContain('Choose rooms');
  });

  it('a room gone from the map is struck through, named, not counted', () => {
    const d = draftOf(K, H);
    const h = html(props({ draft: d, segs: { segments: [H], zonesWithRooms: true } }));
    expect(h).toContain('rpc-clean-chip--stale');
    expect(h).toContain('1 room is no longer on the map');
    expect(h).toContain('Clean Hall<');
  });

  it('Prime: a zone tapped beside rooms asks before switching (E5)', () => {
    const P = zone('Carpet');
    const segs = { segments: [K, P], zonesWithRooms: false };
    const d = toggle(toggle(emptyDraft(), K.key, segs.segments, false), P.key, segs.segments, false);
    const h = html(props({ draft: d, segs }));
    expect(h).toContain('Clean only Carpet?');
    expect(h).toContain('data-clean-switch="yes"');
  });

  it('b4 (#67): suction with the robot\'s levels; wetness up to its levels; each hidden where the mode does not use it', () => {
    const r = { ...noRun, modes: ['vacuum', 'mop', 'vacuum_and_mop'] as const, currentMode: 'vacuum_and_mop' as const,
      wetness: true, wetnessLevels: 2, suction: { id: 'select.r_prime_suction_level', options: ['light', 'normal', 'deep'], now: 'normal' } };
    const h = html(props({ draft: draftOf(K), run: { ...r, modes: [...r.modes] } }));
    expect(h).toContain('data-clean-opt="suction"');
    expect(h).toContain('As set (High)');
    expect(h).toContain('>Maximum<');
    expect(h).toContain('data-clean-val="2"');
    expect(h).not.toContain('data-clean-val="3"');
    const vac = html(props({ draft: { ...draftOf(K), options: { ...draftOf(K).options, mode: 'vacuum' } }, run: { ...r, modes: [...r.modes] } }));
    expect(vac).not.toContain('data-clean-opt="wetness"');
    expect(vac).toContain('data-clean-opt="suction"');
    const mop = html(props({ draft: { ...draftOf(K), options: { ...draftOf(K).options, mode: 'mop' } }, run: { ...r, modes: [...r.modes] } }));
    expect(mop).not.toContain('data-clean-opt="suction"');
    expect(mop).toContain('data-clean-opt="wetness"');
  });

  it('options show only what the robot can do; "as set" names the setting', () => {
    expect(html(props({ draft: draftOf(K) }))).not.toContain('data-clean-opt');
    const h = html(props({ draft: draftOf(K), run: { ...noRun, twoPass: true, twoPassNow: false, modes: ['vacuum', 'mop'], currentMode: 'mop' } }));
    expect(h).toContain('data-clean-opt="twoPass"');
    expect(h).toContain('As set (1×)');
    expect(h).toContain('data-clean-opt="mode"');
    expect(h).not.toContain('data-clean-opt="wetness"');
    expect(h).not.toContain('data-clean-opt="smartScrub"');
    expect(html(props({ draft: draftOf(K), run: { ...noRun, smartScrub: true } }))).toContain('data-clean-opt="smartScrub"');
  });

  it('the plan line: duration and end; rooms without an estimate named', () => {
    const plan = { loading: false, totalSec: 1500, end: '2026-12-05T10:30:00+00:00', withoutEstimate: ['Hall'], batteryNeeded: null };
    const h = html(props({ draft: draftOf(K, H), plan }));
    expect(h).toContain('about 25 min');
    expect(h).toContain('10:30');
    expect(h).toContain('No estimate yet for Hall.');
    expect(html(props({ draft: draftOf(K), plan: { ...plan, loading: true } }))).toContain('Estimating');
  });

  it('I34: "when the battery covers it" only where Roomba+ can wait, knows the need and the battery is below it', () => {
    const plan = { loading: false, totalSec: 1500, end: null, withoutEstimate: [], batteryNeeded: 62 };
    const canWait = { ...ready, canWait: true };
    const offered = (over: Partial<CleanDialogProps>) => html(props({ draft: draftOf(K), plan, battery: 41, readiness: canWait, ...over }));
    const h = offered({});
    expect(h).toContain('Needs about 62 % battery, now 41 %');
    expect(h).toContain('data-clean-opt="waitBattery"');
    expect(waitOffered({ plan, battery: 41, readiness: canWait, docked: true })).toBe(62);
    // Off the dock (idle in a room, in a mission) the battery does not rise.
    expect(offered({ docked: false })).not.toContain('waitBattery');
    // Enough battery: it would start at once.
    expect(offered({ battery: 62 })).not.toContain('waitBattery');
    // Roomba+ does not know what the rooms need (auto would be refused).
    expect(offered({ plan: { ...plan, batteryNeeded: null } })).not.toContain('waitBattery');
    // An older Roomba+: no waiting_start on the vacuum.
    expect(offered({ readiness: ready })).not.toContain('waitBattery');
    // No battery level, or the estimate still loading.
    expect(offered({ battery: null })).not.toContain('waitBattery');
    expect(offered({ plan: { ...plan, loading: true } })).not.toContain('waitBattery');
  });

  it('I34: chosen, it stays while the estimate loads or is missing, and goes when the battery is enough', () => {
    const plan = { loading: false, totalSec: 1500, end: null, withoutEstimate: [], batteryNeeded: 62 };
    const base = { plan, battery: 41, readiness: { ...ready, canWait: true }, docked: true };
    const chosen = { ...draftOf(K), options: { ...draftOf(K).options, waitBattery: true as const } };
    for (const p of [{ ...plan, loading: true }, null, { ...plan, batteryNeeded: null }]) {
      expect(waitKept({ ...base, plan: p }, true)).toBe(true);
      expect(html(props({ ...base, plan: p, draft: chosen }))).toContain('data-clean-opt="waitBattery"');
    }
    expect(waitKept({ ...base, battery: 62 }, true)).toBe(false);
    expect(waitKept({ ...base, docked: false }, true)).toBe(false);
    expect(waitKept(base, false)).toBe(false);
  });

  it('show_rooms: false has no Rooms tab beside favorites', () => {
    expect(html(props({ hideRooms: true, draft: { ...draftOf(), tab: 'favorites' } }))).not.toContain('data-clean-tab="rooms"');
    expect(html(props({ draft: { ...draftOf(), tab: 'favorites' } }))).toContain('data-clean-tab="rooms"');
  });

  it('a refused start stays in the dialog with the reason', () => {
    const h = html(props({ draft: draftOf(K), ops: fakeOps({ error: 'Unknown room(s): Kitchen', errorKey: CLEAN_RUN_OP }) }));
    expect(h).toContain('Unknown room(s): Kitchen');
    // negative control: another operation's error is not shown here
    expect(html(props({ draft: draftOf(K), ops: fakeOps({ error: 'Pause refused', errorKey: 'pause' }) }))).not.toContain('Pause refused');
  });
});

describe('clean dialog — before the start (R3)', () => {
  it('no contact blocks; the start stays disabled', () => {
    const p = props({ draft: draftOf(K), connectivity: { state: 'no_contact' } });
    expect(precheck(p).block).not.toBeNull();
    expect(html(p).match(/<button[^>]*data-clean-start[^>]*>/)?.[0]).toContain('disabled');
  });

  it('a full bin only warns; the start stays possible', () => {
    const p = props({ draft: draftOf(K), readiness: { ...ready, bin: 'full' } });
    expect(precheck(p)).toEqual({ block: null, warn: [expect.stringContaining('ull')] });
    expect(html(p).match(/<button[^>]*data-clean-start[^>]*>/)?.[0]).not.toContain('disabled');
  });

  it('map work after a mission only warns: the start stays possible', () => {
    const p = props({ draft: draftOf(K), readiness: { ...ready, handoff: 'map' } });
    expect(precheck(p)).toEqual({ block: null, warn: [expect.stringContaining('saving its map')] });
    expect(html(p)).toContain('Wait a moment');
    expect(html(p).match(/<button[^>]*data-clean-start[^>]*>/)?.[0]).not.toContain('disabled');
  });

  it('I34: a start already waiting is named — the new one replaces it', () => {
    const waiting = { ...ready, canWait: true, waitingStart: { waitingFor: 'battery', neededBattery: 62, rooms: ['Kitchen'], until: null } };
    expect(precheck(props({ draft: draftOf(K), readiness: waiting })).warn).toEqual(['A start is waiting; this one replaces it.']);
  });

  it('a robot not ready warns with its own reason where the card has it', () => {
    expect(precheck({ ...props({ draft: draftOf(K), readiness: { ...ready, handoff: 'robot' } }), notReadyText: 'Lid open' }).warn).toEqual(['Lid open']);
  });

  it('the last seconds of the hold and a robot not ready only warn', () => {
    expect(precheck(props({ draft: draftOf(K), readiness: { ...ready, handoff: 'settle' } })).warn).toEqual([expect.stringContaining('few seconds')]);
    expect(precheck(props({ draft: draftOf(K), readiness: { ...ready, handoff: 'robot' } }))).toEqual({ block: null, warn: ['Robot not ready'] });
  });

  it('Prime: a fault with no possible mode blocks; mop wanted but only vacuum possible warns', () => {
    const blocked = { ...ready, startBlock: { reason: 'Tank missing', availableModes: [] } } as unknown as ReadinessRole;
    expect(precheck(props({ readiness: blocked })).block).toBe('Tank missing');
    const vacOnly = { ...ready, startBlock: { reason: 'Pad missing', availableModes: ['vacuum'] } } as unknown as ReadinessRole;
    let d = draftOf(K);
    d = { ...d, options: { ...d.options, mode: 'mop' } };
    expect(precheck(props({ readiness: vacOnly, draft: d })).warn.length).toBe(1);
    expect(precheck(props({ readiness: vacOnly, draft: draftOf(K) })).warn).toEqual([]);
  });
});

describe('clean dialog — start label', () => {
  it('two names in full, more as "+n"', () => {
    expect(startLabel(['Kitchen', 'Hall'], 'en')).toBe('Clean Kitchen, Hall');
    expect(startLabel(['Kitchen', 'Hall', 'Bath', 'Office'], 'en')).toBe('Clean Kitchen, Hall +2');
  });
});

describe('clean dialog — favourites and suggestions', () => {
  it('favourites start on a tap (data-fav-id); repeat last when offered', () => {
    const h = html(props({ draft: setTab(emptyDraft(), 'favorites'), canRepeat: true, favorites: [{ favoriteId: '42', name: 'After dinner' }] }));
    expect(h).toContain('data-fav-id="42"');
    expect(h).toContain('data-action="repeat-last"');
    expect(h).not.toContain('data-clean-start');
  });

  it.each(['favorite', 'repeat-last', 'press:button.x'])('while one start is on its way (%s), no other: a double click starts once', (key) => {
    const at = (ops: ReturnType<typeof fakeOps>) => html(props({ draft: setTab(emptyDraft(), 'favorites'), canRepeat: true,
      favorites: [{ favoriteId: '42', name: 'After dinner' }, { entityId: 'button.x', name: 'Evening' }], ops })).match(/<button class="rpc-clean-seg"[^>]* disabled/g)?.length ?? 0;
    expect(at(fakeOps({ pending: [key] }))).toBe(3);
    expect(at(fakeOps())).toBe(0);
  });

  it('suggestions: the integration chooses; overdue rooms can be taken over', () => {
    const h = html(props({ draft: setTab(emptyDraft(), 'suggestions'), hasSuggestions: true, overdue: ['Bath', 'Kitchen'] }));
    expect(h).toContain('data-service="clean_overdue_rooms"');
    expect(h).toContain('data-clean-take="overdue"');
    expect(h).toContain('Bath, Kitchen');
    expect(h).toContain('data-service="auto_clean_dirty_rooms"');
  });

  it('nothing overdue: no overdue start and nothing to take over', () => {
    const h = html(props({ draft: setTab(emptyDraft(), 'suggestions'), hasSuggestions: true, overdue: [] }));
    expect(h).not.toContain('clean_overdue_rooms');
    expect(h).not.toContain('data-clean-take');
  });

  it('each tab shows the refusals of what it started', () => {
    expect(tabOwnsOp('favorites', 'favorite')).toBe(true);
    expect(tabOwnsOp('favorites', 'press:button.x')).toBe(true);
    expect(tabOwnsOp('suggestions', 'reset:overdue-clean')).toBe(true);
    expect(tabOwnsOp('suggestions', 'favorite')).toBe(false);
    expect(tabOwnsOp('rooms', CLEAN_RUN_OP)).toBe(true);
    const h = html(props({ draft: setTab(emptyDraft(), 'favorites'), favorites: [{ favoriteId: '1', name: 'A' }],
      ops: fakeOps({ error: 'Favourite refused', errorKey: 'favorite' }) }));
    expect(h).toContain('Favourite refused');
  });
});
