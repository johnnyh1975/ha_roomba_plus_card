// @vitest-environment happy-dom
/**
 * care-zone.ts — v3.3: the Care tab on the integration's maintenance model.
 */
import { describe, it, expect } from 'vitest';
import { nothing } from 'lit-html';
import { makeHass, st } from '../helpers';
import { toHtml } from '../lit-string';
import { maintenanceItems, parseItem } from '../../src/maintenance';
import {
  renderCareTodo, renderCareParts, renderCareTasks, renderCareStation, renderCareMissing, renderObstacleReview,
  careAttentionCount, stationLock, CareProps, doneKey,
} from '../../src/zones/care-zone';
import { ITEMS, NOW, entry } from '../fixtures/maintenance';

const n = 'roomba';
function props(over: Partial<CareProps> = {}, states: Record<string, ReturnType<typeof st>> = {}): CareProps {
  const hass = makeHass({ [`vacuum.${n}`]: st('docked', { friendly_name: 'R' }), [`sensor.${n}_maintenance_status`]: st('overdue', { items: ITEMS }), ...states });
  return { hass, n, lang: 'en', items: maintenanceItems(hass, n), armed: null, pending: () => false, now: NOW, ...over };
}
const out = (r: unknown) => toHtml(r as never);

describe('To do', () => {
  it('lists the due entries with their reason and what to do', () => {
    const html = out(renderCareTodo(props()));
    expect(html).toContain('Replace filter');
    expect(html).toContain('due for 9 days');
    expect(html).toContain('Robot error 2');
    expect(html).toContain('data-maint-done="replace.filter"');
    expect(html).toContain('data-maint-action="replace"');
    expect(html).toContain('data-maint-later="replace.filter"');
    expect(html).toContain('aria-label="Replaced — Replace filter"');
    expect(html).toContain('href="/api/roomba_plus/guide/abc?sig=x"');
    expect(html).not.toContain('Replace main brushes');   // soon: not to do
  });
  it('a level is shown as a word as well as a colour', () =>
    expect(out(renderCareTodo(props()))).toMatch(/rpc-care-level--overdue[^>]*>[\s\S]*?overdue/));
  it('nothing to do, no block', () =>
    expect(renderCareTodo(props({ items: [parseItem(entry({ level: 'soon' }))!] }))).toBe(renderCareTodo(props({ items: [] }))));
  it('the first tap arms: the button asks before it resets', () => {
    expect(out(renderCareTodo(props({ armed: 'replace.filter' })))).toContain('Really replaced?');
    expect(out(renderCareTodo(props()))).not.toContain('Really replaced?');
  });
  it('while the call runs the button waits', () =>
    expect(out(renderCareTodo(props({ pending: k => k === doneKey('replace.filter') })))).toMatch(/rpc-btn-loading[^>]*data-maint-done="replace.filter"|data-maint-done="replace.filter"[^>]*disabled/));
  // UX rule 8: before the second tap, as text, not in a tooltip.
  it.each([['due', renderCareTodo], ['ok', renderCareParts]] as const)('a reset in the iRobot cloud is said beside the armed button (%s)', (level, render) => {
    const at = (done: string, armed: string | null) => out(render(props({ armed, items: [parseItem(entry({ level, done }))!] })));
    const html = at('cloud', 'replace.filter');
    const id = html.match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toMatch(new RegExp(`<div[^>]*id="${id}"[^>]*>Also resets the counter in the iRobot cloud</div>`));
    expect(at('cloud', null)).not.toContain('Also resets');
    expect(at('local', 'replace.filter')).not.toContain('Also resets');
  });
  it('an entry in To do is not listed again below; put off, it is', () => {
    const due = entry({ level: 'due' });
    expect(renderCareParts(props({ items: [parseItem(due)!] }))).toBe(nothing);
    const off = parseItem({ ...due, snoozed_until: '2999-01-01T00:00:00+00:00' })!;
    expect(out(renderCareParts(props({ items: [off] })))).toContain('data-maint-item="replace.filter"');
  });
});

describe('Parts and care tasks', () => {
  it('#70: care_time_unit days shows parts in hours of use as days, the default as hours', () => {
    const items = [parseItem(entry({ id: 'replace.filter', part: 'filter', used: 0.5, level: 'ok', unit: 'hours', remaining: 86, wear_rate: 2.3 }))!,
      parseItem(entry({ id: 'replace.side_brush', part: 'side_brush', used: 0.1, level: 'ok', unit: 'hours', remaining: 150, wear_rate: null }))!];
    const days = out(renderCareParts(props({ items, hoursAsDays: true })));
    expect(days).toContain('37 days left');
    expect(days).toContain('65 days left');
    const hours = out(renderCareParts(props({ items })));
    expect(hours).toContain('86 h left');
    expect(hours).toContain('150 h left');
  });
  it('every part, coloured by the integration\'s level — 48 % left at level ok is green (no own thresholds)', () => {
    const html = out(renderCareParts(props({ items: [parseItem(entry({ used: 0.52, level: 'ok' }))!] })));
    expect(html).toContain('48% left');
    expect(html).toContain('background:var(--rpc-green)');
    expect(html).not.toContain('var(--rpc-amber)');
  });
  it('soon is amber with its word, and what is left', () => {
    const html = out(renderCareParts(props()));
    expect(html).toMatch(/Main brushes[\s\S]*?soon[\s\S]*?14% left[\s\S]*?30 h left/);
    expect(html).toContain('background:var(--rpc-amber)');
  });
  it('the battery: no bar, a button to record a new pack', () => {
    const html = out(renderCareParts(props()));
    expect(html).toContain('data-maint-done="replace.battery"');
  });
  it('a snoozed task says until when, and can still be marked done (review F8)', () => {
    const html = out(renderCareTasks(props()));
    expect(html).toMatch(/Clean filter[\s\S]*?Put off until/);
    expect(html).toContain('data-maint-done="clean.filter"');
  });
  it('a due entry is done from To do, not twice', () =>
    expect(out(renderCareTasks(props()))).not.toContain('data-maint-done="clean.wheel"'));
});

describe('without the maintenance status', () => {
  it('says how to get it', () =>
    expect(out(renderCareMissing(props({ items: null })))).toContain('Maintenance status'));
  it('nothing when it is there', () =>
    expect(out(renderCareMissing(props()))).toBe(''));
});

describe('Station (M4)', () => {
  const prime = {
    'binary_sensor.roomba_prime_start_blocked': st('off'),
    'sensor.roomba_prime_dock_status': st('idle', { friendly_name: 'R Dock status' }),
    'button.roomba_prime_empty_bin': st('unknown'),
  };
  it('the buttons work while the robot is in a quiet station', () => {
    const p = props({}, prime);
    expect(stationLock(p.hass, n)).toBeNull();
    expect(out(renderCareStation(p))).not.toMatch(/data-press-entity="button.roomba_prime_empty_bin"[^>]*disabled/);
  });
  it('locked, with the reason, when the robot is out', () => {
    const p = props({}, { ...prime, [`vacuum.${n}`]: st('cleaning') });
    expect(stationLock(p.hass, n)).toBe('noRobot');
    const html = out(renderCareStation(p));
    expect(html).toMatch(/data-press-entity="button.roomba_prime_empty_bin"[^>]*disabled|disabled[^>]*data-press-entity="button.roomba_prime_empty_bin"/);
    expect(html).toContain('The robot is not in the station');
  });
  it('locked while the station works, and when it reports a problem', () => {
    expect(stationLock(props({}, { ...prime, [`sensor.${n}_prime_phase`]: st('emptying_bin') }).hass, n)).toBe('busy');
    expect(stationLock(props({}, { ...prime, 'binary_sensor.roomba_prime_dock_error': st('on') }).hass, n)).toBe('problem');
  });
  it('a Classic robot without a station: no block', () =>
    expect(out(renderCareStation(props()))).toBe(''));
});

describe('attention', () => {
  it('the header counts what Care has to do', () => {
    const p = props();
    expect(careAttentionCount(p.hass, n, p.items, NOW)).toBe(3);
  });
  it('an obstacle review waiting counts, and says where to look', () => {
    const p = props({}, { [`sensor.${n}_obstacle_review`]: st('ready_for_review') });
    expect(careAttentionCount(p.hass, n, p.items, NOW)).toBe(4);
    expect(out(renderObstacleReview(p))).toContain('iRobot app');
  });
});

// ── Review of 3.3.0-b1 ────────────────────────────────────────────────────
describe('review b1', () => {
  it('F2: a check (the robot asks for it) offers no "Later" — the integration cannot put it off', () => {
    const html = out(renderCareTodo(props({ items: [parseItem(entry({ id: 'check.brushes', action: 'check', part: 'brushes', level: 'due', error: 2 }))!] })));
    expect(html).toContain('data-maint-done="check.brushes"');
    expect(html).not.toContain('data-maint-later');
  });
  it('F10: "Later" opens two buttons instead of a menu that sends on change', () => {
    expect(out(renderCareTodo(props()))).not.toContain('data-maint-snooze');
    const open = out(renderCareTodo(props({ laterOpen: 'replace.filter' })));
    expect(open).toContain('data-maint-snooze="replace.filter" data-days="1"');
    expect(open).toContain('data-maint-snooze="replace.filter" data-days="7"');
    expect(open).toMatch(/data-maint-later="replace.filter"[^>]*aria-expanded="true"/);
  });
  it('F1: without the integration\'s cleaning reminders Care says how to turn them on', () => {
    const html = out(renderCareTasks(props({ items: [parseItem(entry({ id: 'replace.filter', action: 'replace', part: 'filter', level: 'ok' }))!] })));
    expect(html).toContain('Cleaning reminders');
  });
});

// ── Integration 4.8.0b2 ───────────────────────────────────────────────────
describe('integration 4.8.0b2', () => {
  const check = parseItem(entry({ id: 'check.brushes', action: 'check', part: 'brushes', level: 'due', error: 2 }))!;
  it('from 4.8.0b2 a check can be put off too', () => {
    expect(out(renderCareTodo(props({ items: [check], checkSnooze: true })))).toContain('data-maint-later="check.brushes"');
  });
  const withReminders = (on: boolean) => {
    const p = props({ items: [parseItem(entry({ id: 'replace.filter', action: 'replace', part: 'filter', level: 'ok' }))!] });
    const id = Object.keys(p.hass.states).find(k => k.includes('maintenance'))!;
    p.hass.states[id] = { ...p.hass.states[id], attributes: { ...p.hass.states[id].attributes, care_reminders: on } };
    return p;
  };
  it('care_reminders: false → the hint; true → none, even without a cleaning entry', () => {
    expect(out(renderCareTasks(withReminders(false)))).toContain('Cleaning reminders');
    expect(out(renderCareTasks(withReminders(true)))).not.toContain('Cleaning reminders');
  });
});
