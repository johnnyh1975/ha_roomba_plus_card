// @vitest-environment happy-dom
/**
 * v3.7: the card with what Roomba+ makes of recordings of real robots
 * (recorded-home.ts). The fixtures elsewhere are written to suit the code;
 * these are not. What is expected here comes from the recording or holds
 * for every robot, never from a look at what the card shows.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mountCard, flush, type CardEl } from './card-harness';
import { homeNames, recordedHome, homeHass, vacuumOf } from './recorded-home';
import { _resetIntegrationVersionCache } from '../src/version-check';

const complaints: unknown[][] = [];
beforeEach(() => {
  _resetIntegrationVersionCache();
  complaints.length = 0;
  for (const how of ['error', 'warn'] as const) vi.spyOn(console, how).mockImplementation((...a) => { complaints.push(a); });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; localStorage.clear(); });

async function open(name: string) {
  const home = recordedHome(name);
  vi.useFakeTimers({ toFake: ['Date'], now: home.now * 1000 });
  const h = homeHass(home);
  const el = await mountCard({ entity: vacuumOf(home) }, h.hass);
  await flush(60);
  const all = (s: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(s)];
  const click = async (b: HTMLElement) => { b.click(); await flush(60); };
  return { ...h, home, el, all, click };
}

/** What a person reads or hears: the text, and the labels of buttons and pictures. */
function shown(el: CardEl): string[] {
  const out: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) { const text = node.textContent!.trim(); if (text) out.push(text); return; }
    if (node instanceof HTMLStyleElement) return;
    if (node instanceof Element) for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = node.getAttribute(a); if (v) out.push(v); }
    node.childNodes.forEach(walk);
  };
  walk(el.shadowRoot!);
  return out;
}
/** A value that never was one, or a key of Roomba+ instead of a word. */
const BROKEN = /\b(NaN|undefined|null|Infinity|Invalid Date)\b|\[object |\b[a-z]+_[a-z0-9_]+\b/;
/** The diagnostics list entity ids, for a bug report. */
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;
function expectReadable(el: CardEl, where: string): void {
  expect(shown(el).filter(text => BROKEN.test(text) && !ENTITY_ID.test(text)), where).toEqual([]);
}

describe('recorded homes: everything the card shows for them is readable', () => {
  it('there are recordings of both kinds of robot', () => {
    const kinds = homeNames.map(n => recordedHome(n).robot);
    expect(new Set(kinds.map(k => k.generation))).toEqual(new Set(['classic', 'prime']));
    expect(kinds.some(k => k.operating_modes === 4), 'one that only mops').toBe(true);
  });

  it.each(homeNames)('%s', async name => {
    const { el, all, click, unanswered } = await open(name);
    expectReadable(el, 'on opening');
    const tabs = all('[data-tab]').map(b => b.dataset.tab!);
    expect(tabs).toEqual(expect.arrayContaining(['history', 'health', 'plan', 'settings']));
    for (const tab of tabs) {
      if (el.activeTab !== tab || el.tabCollapsed) await click(all(`[data-tab="${tab}"]`)[0]);
      expect(el.tabCollapsed, tab).toBe(false);
      expectReadable(el, tab);
      // Everything that opens something in this tab: a day, Why, Route, Map, details.
      const opens = ['data-date', 'data-explain', 'data-replay', 'data-map', 'data-bar', 'data-history-tab', 'data-quiet-edit', 'data-plan-new', 'data-diag-toggle', 'data-lifetime-toggle', 'data-maint-later'];
      for (const attr of opens) {
        for (const value of all(`[${attr}]`).map(b => b.getAttribute(attr)!)) {
          const b = all(`[${attr}]`).find(x => x.getAttribute(attr) === value);
          if (!b || (attr === 'data-date' && b.dataset.total === '0')) continue;
          b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
          await flush(60);
          expectReadable(el, `${tab}, ${attr}=${value}`);
        }
      }
    }
    expect(unanswered, 'asked for, but no Roomba+ endpoint the recording has').toEqual([]);
    expect(complaints).toEqual([]);
  });
});

describe('recorded homes: the clean dialog offers what the robot can do', () => {
  const withRooms = homeNames.filter(n => {
    const home = recordedHome(n);
    return home.states[vacuumOf(home)].state === 'docked'
      && Object.keys(home.entities).some(id => /smart_zone_select|cloud_smart_zone_select/.test(home.entities[id].translation_key ?? ''));
  });
  it('a mop and vacuums with rooms are among them', () => {
    expect(withRooms.some(n => recordedHome(n).robot.operating_modes === 4)).toBe(true);
    expect(withRooms.length).toBeGreaterThanOrEqual(5);
  });

  it.each(withRooms)('%s', async name => {
    const { el, home, all, click, sent } = await open(name);
    await click(all('[data-action="open-clean"]')[0]);
    for (const tab of all('[data-clean-tab]').map(b => b.dataset.cleanTab!)) {
      await click(all(`[data-clean-tab="${tab}"]`)[0]);
      expectReadable(el, tab);
    }
    await click(all('[data-clean-tab="rooms"]')[0]);
    const select = Object.keys(home.entities).find(id => home.entities[id].translation_key?.endsWith('zone_select'))!;
    for (const room of home.states[select].attributes.options as string[]) {
      expect(all('[data-clean-seg]').some(b => b.textContent!.includes(room)), room).toBe(true);
    }
    await click(all('[data-clean-seg]')[0]);
    expectReadable(el, 'a room picked');

    // What the robot says about itself: 2 vacuum, 4 mop, 32 both in one go.
    const modes = home.robot.operating_modes ?? 0;
    const offered = new Set(all('[data-clean-opt]').map(b => b.dataset.cleanOpt));
    if (!(modes & (4 | 32))) for (const o of ['mode', 'wetness', 'smartScrub']) expect(offered, 'a vacuum').not.toContain(o);
    if (!(modes & (2 | 32))) for (const o of ['mode', 'suction']) expect(offered, 'a mop').not.toContain(o);

    // Each option there is, then the start: the action Roomba+ gets is one
    // it takes (strict-hass.ts) and names this robot.
    for (const opt of offered) await click(all(`[data-clean-opt="${opt}"]`).at(-1)!);
    await el.clean.start();
    await flush(60);
    const starts = sent.filter(s => /^clean_(room|zone)$/.test(s.service));
    const start = all('[data-clean-start]')[0] as HTMLButtonElement | undefined;
    if (starts.length === 0) expect(start?.disabled, 'not sent, so it is said why').toBe(true);
    else expect(starts).toHaveLength(1);
    for (const s of starts) expect(s.data.entity_id).toBe(vacuumOf(home));
    expect(complaints).toEqual([]);
  });
});
