/**
 * maintenance.ts — v3.3: the integration's maintenance model, read.
 */
import { describe, it, expect } from 'vitest';
import { makeHass, st } from './helpers';
import {
  maintenanceItems, todoItems, partItems, taskItems, itemTitle, partName, doneAction, remainingText, fallbackWearRate, dueText, levelWord, isSnoozed, parseItem,
} from '../src/maintenance';
import { ITEMS, NOW, entry } from './fixtures/maintenance';

const n = 'roomba';
const hassWith = (items: unknown[] | undefined, state = 'overdue') =>
  makeHass({ [`sensor.${n}_maintenance_status`]: st(state, items ? { items } : {}) });

// Review R7: a care link goes into an href, and lit does not filter
// `javascript:`; only iRobot's https pages and the integration's own
// signed guide pages are offered.
describe('care links', () => {
  it('keeps https and the integration\'s own guide pages, drops anything else', () => {
    const links = (guide_url: unknown, help_url: unknown) => {
      const i = parseItem(entry({ guide_url, help_url }))!;
      return [i.guide_url, i.help_url];
    };
    expect(links('/api/roomba_plus/care/abc/filter?sig=x', 'https://homesupport.irobot.com/article/1'))
      .toEqual(['/api/roomba_plus/care/abc/filter?sig=x', 'https://homesupport.irobot.com/article/1']);
    expect(links('https://example.com/guide', 'https://example.com/help')).toEqual(['https://example.com/guide', 'https://example.com/help']);
    expect(links('javascript:alert(1)', 'javascript:alert(1)')).toEqual([null, null]);
    expect(links('/local/x', 'http://example.com/x')).toEqual([null, null]);
    expect(links(null, 'https://example.com/"onmouseover=x')).toEqual([null, null]);
  });
});

describe('maintenanceItems', () => {
  it('reads the entries from sensor.*_maintenance_status', () => {
    const items = maintenanceItems(hassWith(ITEMS), n)!;
    expect(items.map(i => i.id)).toEqual(ITEMS.map(i => i.id));
    expect(items[0]).toMatchObject({ action: 'replace', part: 'filter', level: 'overdue', guide_url: '/api/roomba_plus/guide/abc?sig=x' });
  });
  it('null without the sensor (integration before 4.5, or the entity disabled), and when it is unavailable', () => {
    expect(maintenanceItems(makeHass(), n)).toBeNull();
    expect(maintenanceItems(hassWith(ITEMS, 'unavailable'), n)).toBeNull();
  });
  it('an entry that is not one is skipped, an unknown level reads ok', () => {
    expect(parseItem({ id: 'x' })).toBeNull();
    expect(parseItem({ id: 'x.y', action: 'polish', part: 'y' })).toBeNull();
    expect(parseItem(entry({ level: 'weird' }))?.level).toBe('ok');
  });
});

// Card issue #65 (integration #285): an i7 on a plain dock that sends its
// fields empty got a Clean Base bag — 59 %, a Replaced button — while its
// Clean Base status read unknown.
describe('a bag without a Clean Base', () => {
  const bag = entry({ id: 'replace.clean_base_bag', part: 'clean_base_bag', level: 'due', used: 0.41 });
  const filter = entry({ id: 'replace.filter', part: 'filter' });
  const hassBase = (status?: string) => makeHass({
    [`sensor.${n}_maintenance_status`]: st('due', { items: [filter, bag] }),
    ...(status === undefined ? {} : { [`sensor.${n}_clean_base_status`]: st(status) }),
  });
  const ids = (status?: string) => maintenanceItems(hassBase(status), n)!.map(i => i.id);

  it('is left out when the Clean Base status reads unknown or not_available — in parts and in to do', () => {
    for (const status of ['unknown', 'not_available']) {
      expect(ids(status)).toEqual(['replace.filter']);
      expect(todoItems(maintenanceItems(hassBase(status), n), NOW).map(i => i.id)).not.toContain('replace.clean_base_bag');
    }
  });
  it('stays with a Clean Base that names its state, even one with a problem', () => {
    for (const status of ['ready', 'bag_full', 'clogged']) expect(ids(status)).toEqual(['replace.filter', 'replace.clean_base_bag']);
  });
  it('stays when the status says nothing about the dock: sensor disabled, or robot offline', () => {
    expect(ids()).toEqual(['replace.filter', 'replace.clean_base_bag']);
    expect(ids('unavailable')).toEqual(['replace.filter', 'replace.clean_base_bag']);
  });
  it('a Prime bag is not touched', () => {
    const hass = makeHass({
      [`sensor.${n}_maintenance_status`]: st('ok', { items: [entry({ id: 'replace.bag', part: 'bag', done: 'cloud' })] }),
      [`sensor.${n}_clean_base_status`]: st('unknown'),
    });
    expect(maintenanceItems(hass, n)!.map(i => i.id)).toEqual(['replace.bag']);
  });
});

describe('todoItems — what needs doing now', () => {
  const items = maintenanceItems(hassWith(ITEMS), n);
  it('due and overdue, not put off, overdue first', () =>
    expect(todoItems(items, NOW).map(i => i.id)).toEqual(['replace.filter', 'clean.wheel', 'check.brushes']));
  it('"soon" is not to do yet; a snoozed entry comes back when its time is up', () => {
    expect(todoItems(items, NOW).some(i => i.id === 'replace.main_brush')).toBe(false);
    expect(todoItems(items, NOW + 2 * 86_400_000).some(i => i.id === 'clean.filter')).toBe(true);
    expect(isSnoozed(items!.find(i => i.id === 'clean.filter')!, NOW)).toBe(true);
  });
  it('the card has no thresholds of its own: 48 % left with level ok is not to do', () =>
    expect(todoItems([parseItem(entry({ used: 0.52, level: 'ok' }))!], NOW)).toEqual([]));
});

describe('parts and tasks', () => {
  const items = maintenanceItems(hassWith(ITEMS), n);
  it('parts: every entry to replace, the battery last', () =>
    expect(partItems(items).map(i => i.part)).toEqual(['filter', 'main_brush', 'side_brush', 'battery']));
  it('tasks: cleaning and checks', () =>
    expect(taskItems(items).map(i => i.id)).toEqual(['clean.wheel', 'clean.contact', 'clean.filter', 'check.brushes']));
});

describe('words', () => {
  const items = maintenanceItems(hassWith(ITEMS), n)!;
  const byId = (id: string) => items.find(i => i.id === id)!;
  it('titles in the language\'s order', () => {
    expect(itemTitle(byId('replace.filter'), 'en')).toBe('Replace filter');
    expect(itemTitle(byId('replace.filter'), 'de')).toBe('Filter ersetzen');
    expect(itemTitle(byId('clean.wheel'), 'en')).toBe('Clean wheels');
    expect(itemTitle(byId('check.brushes'), 'de')).toBe('Bürsten prüfen');
  });
  it('a Prime part the integration could not name keeps its id', () =>
    expect(partName('part_202', 'en')).toBe('Part 202'));
  it('done: replace for parts, clean for care tasks and checks, none where the robot ends it', () => {
    expect(doneAction(byId('replace.filter'))).toBe('replace');
    expect(doneAction(byId('check.brushes'))).toBe('clean');
    expect(doneAction(parseItem(entry({ id: 'check.cliff', action: 'check', part: 'cliff_sensors', done: 'none' }))!)).toBeNull();
  });
  it('what is left, in its unit', () => {
    expect(remainingText(byId('replace.main_brush'), 'en')).toBe('30 h left');
    expect(remainingText(byId('clean.contact'), 'de')).toBe('noch 24 Tage');
    expect(remainingText(parseItem(entry({ remaining: 1, unit: 'missions' }))!, 'en')).toBe('1 mission left');
  });
  it('how long it has been due', () => {
    expect(dueText(byId('replace.filter'), 'en', NOW)).toBe('due for 9 days');
    expect(dueText(parseItem(entry({ due: new Date(NOW - 3600e3).toISOString() }))!, 'en', NOW)).toBe('due today');
  });
  it('a level is a word too, except ok', () => {
    expect(levelWord('overdue', 'de')).toBe('überfällig');
    expect(levelWord('ok', 'en')).toBe('');
  });
});

// ── Review of 3.3.0-b1 ────────────────────────────────────────────────────
import { entry as reviewEntry } from './fixtures/maintenance';
describe('review b1', () => {
  const item = (over: Record<string, unknown>) => parseItem(reviewEntry(over))!;
  it('F4: the checks a robot error asks for have names in every language', () => {
    expect(partName('bin', 'de')).toBe('Behälter');
    expect(partName('wash_dock', 'fr')).toBe('Station de lavage');
    expect(partName('camera', 'en')).toBe('Camera');
  });
  it('F5: what is left in every unit the integration counts in', () => {
    expect(remainingText(item({ unit: 'evacuations', remaining: 8 }), 'en')).toBe('8 emptyings left');
    expect(remainingText(item({ unit: 'pad_washes', remaining: 1 }), 'en')).toBe('1 pad wash left');
    expect(remainingText(item({ unit: 'charge_cycles', remaining: 300 }), 'de')).toBe('noch 300 Ladezyklen');
    expect(remainingText(item({ unit: 'sqft', remaining: 1076 }), 'en', true)).toBe('100 m² left');
    expect(remainingText(item({ unit: 'sqft', remaining: 1076 }), 'en', false)).toBe('1,076 ft² left');
  });
  it('#70: hours of use as days by the part\'s wear rate, else the others\' average, else hours', () => {
    const filter = item({ unit: 'hours', remaining: 86, wear_rate: 2.3 });
    expect(remainingText(filter, 'en')).toBe('86 h left');
    expect(remainingText(filter, 'fr', true, true)).toBe('reste 37 jours');
    // Just replaced: no rate yet (Roomba+ waits three days) — the others'.
    const fresh = item({ unit: 'hours', remaining: 150, wear_rate: null });
    expect(remainingText(fresh, 'en', true, true, 2.5)).toBe('60 days left');
    expect(remainingText(fresh, 'en', true, true, null)).toBe('150 h left');
    // Other units stay as they are.
    expect(remainingText(item({ unit: 'missions', remaining: 3, wear_rate: 1 }), 'en', true, true)).toBe('3 missions left');
  });
  it('#70: the fallback rate is the average of the parts counted in hours that have one', () => {
    expect(fallbackWearRate([item({ unit: 'hours', wear_rate: 2 }), item({ unit: 'hours', wear_rate: 3 }),
      item({ unit: 'hours', wear_rate: null }), item({ unit: 'missions', wear_rate: 9 }), item({ unit: 'hours', wear_rate: 0 })])).toBe(2.5);
    expect(fallbackWearRate([item({ unit: 'hours', wear_rate: null })])).toBeNull();
    expect(fallbackWearRate(null)).toBeNull();
  });
  it('F13: a status sensor that is unknown counts as no status (Care explains instead of staying empty)', () => {
    const hass = makeHass({ 'vacuum.r': st('docked'), 'sensor.r_maintenance_status': st('unknown', { items: [] }) });
    expect(maintenanceItems(hass, 'r')).toBeNull();
  });
});
