/**
 * The documentation's screenshots, made from the built card and the
 * invented home in demo-home.ts — so they always show the card as it is.
 *
 *   npm run docs:screenshots      (builds the card first)
 *
 * Writes docs/images/*.png. Light pictures use Home Assistant's default
 * colours, dark ones its default dark theme.
 */
import { test, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as mdi from '@mdi/js';
import { classicRows, classic900Rows, Variant900, primeRows, missionDays, missionRecords, household, HAZARDS, Row, DemoOptions, scheduleEvents, primeScheduleEvents, legacySchedules, primeSchedules } from './demo-home';

const ROOT = join(__dirname, '..', '..');
const BUNDLE = join(ROOT, 'dist', 'roomba-plus-card.js');
const OUT = join(ROOT, 'docs', 'images');

/** Home Assistant's <ha-icon>, reduced to what a picture needs: the
 *  Material Design icon drawn from @mdi/js at --mdc-icon-size. With it the
 *  card draws the icons it draws in Home Assistant, not its emoji fallback. */
const HA_ICON = `window.__MDI = ${JSON.stringify(mdi)};
customElements.define('ha-icon', class extends HTMLElement {
  static get observedAttributes() { return ['icon']; }
  connectedCallback() { this.draw(); }
  attributeChangedCallback() { this.draw(); }
  draw() {
    const name = (this.getAttribute('icon') || '').replace(/^mdi:/, '');
    const key = 'mdi' + name.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
    const d = window.__MDI[key] || '';
    if (!d) (window.__MISSING ||= new Set()).add(name);
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;'
      + 'width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);fill:currentColor}svg{width:100%;height:100%}</style>'
      + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"></path></svg>';
  }
});`;

const LIGHT = `--primary-color:#03a9f4; --primary-text-color:#212121; --secondary-text-color:#727272;
  --card-background-color:#ffffff; --secondary-background-color:#e5e5e5; --divider-color:rgba(0,0,0,.12);
  --text-primary-color:#ffffff; --primary-background-color:#fafafa;`;
const DARK = `--primary-color:#03a9f4; --primary-text-color:#e1e1e1; --secondary-text-color:#9b9b9b;
  --card-background-color:#1c1c1c; --secondary-background-color:#282828; --divider-color:rgba(225,225,225,.12);
  --text-primary-color:#ffffff; --primary-background-color:#111111;`;

/** Example themes for the Themes guide — invented, in the manner of what
 *  Bubble Card and Mushroom themes set, and a theme whose secondary text is
 *  too light (as on a user's dashboard: #bdbfc3 on white). */
const THEMES: Record<string, string> = {
  bubble: `--primary-color:#5b6ee1; --bubble-border-radius:32px; --bubble-secondary-background-color:#eceef8;
    --ha-card-border-radius:32px; --primary-background-color:#e9ebf4;`,
  mushroom: `--primary-color:#ff9800; --mush-chip-border-radius:19px; --mush-control-border-radius:12px;
    --mush-chip-background:#f1f1f1; --ha-card-border-radius:12px; --primary-background-color:#f5f5f5;`,
  pale: `--primary-color:#d4bf8f; --text-primary-color:#000000; --primary-text-color:#565a5f; --secondary-text-color:#bdbfc3;`,
};

interface Scene extends DemoOptions {
  /** One of THEMES, on top of the light default. */
  theme?: keyof typeof THEMES;
  dark?: boolean;
  /** Card width in px. */
  width?: number;
  robots?: 'one' | 'two';
  config?: Record<string, unknown>;
  /** A 900-series robot instead of the Smart Map one. */
  robot900?: Variant900;
  /** v3.4 b3: the integration's `/schedules` answer (Roomba+ 4.9). */
  schedules?: unknown;
  /** v3.5: the last run left the living room out (Roomba+ 4.9.1). */
  leftOut?: boolean;
  /** v3.6: a full bin, poor navigation and blocked starts (notes in Care). */
  notes?: boolean;
}

async function open(page: Page, sc: Scene): Promise<void> {
  const width = sc.width ?? 420;
  await page.setViewportSize({ width: width + 32, height: 1200 });
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    html { ${sc.dark ? DARK : LIGHT} ${sc.theme ? THEMES[sc.theme] : ''} }
    body { margin:0; padding:16px; background: var(--primary-background-color); font-family: Roboto, "Segoe UI", Arial, sans-serif; }
    #host { width: ${width}px }
    ha-card { display:block; background: var(--card-background-color); border-radius: var(--ha-card-border-radius, 12px);
      box-shadow: 0 2px 6px rgba(0,0,0,${sc.dark ? '.5' : '.12'}); color: var(--primary-text-color); padding: 4px 0; }
  </style></head><body><div id="host"></div></body></html>`);
  await page.addScriptTag({ content: HA_ICON });
  await page.addScriptTag({ content: readFileSync(BUNDLE, 'utf-8'), type: 'module' });
  await page.waitForFunction(() => !!customElements.get('roomba-plus-card'));
  const all: Row[] = sc.robot900 ? classic900Rows(sc.robot900)
    : [...classicRows(sc), ...(sc.robots === 'two' ? primeRows() : [])];
  const rows = sc.notes ? [...all.map((r): Row => r[1] === 'bin_full' ? [r[0], r[1], 'on'] : r),
    ['sensor.downstairs_nav_quality', 'nav_quality', '42'] as Row, ['sensor.downstairs_consecutive_clean_skips', 'consecutive_clean_skips', '3'] as Row]
    : sc.leftOut ? all.map(leaveOut) : all;
  await page.evaluate(({ rows, days, records, household, hazards, events, primeEvents, config, schedules }) => {
    const states: Record<string, unknown> = {}, entities: Record<string, unknown> = {};
    for (const [id, tk, state, attributes] of rows) {
      const dev = id.includes('upstairs') ? 'd2' : 'd1';
      states[id] = { entity_id: id, state, attributes: attributes ?? {}, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
      entities[id] = { entity_id: id, device_id: dev, platform: 'roomba_plus', translation_key: tk };
    }
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    const hass = {
      language: 'en', states, entities,
      devices: { d1: { id: 'd1', name: 'Downstairs' }, d2: { id: 'd2', name: 'Upstairs' } },
      services: { roomba_plus: { plan_clean: {}, clean_room: {} } },
      config: { unit_system: { length: 'km' }, version: '2026.11.0', time_zone: 'Europe/Berlin' },
      callService: async () => undefined,
      callWS: async (m: { type: string; service?: string; entity_id?: string }) => {
        if (m.type === 'manifest/get') return { version: '4.9.1' };
        if (m.type === 'call_service' && m.service === 'plan_clean') {
          return { context: {}, response: { total_sec: 1680, end: new Date(Date.now() + 1680e3).toISOString(), rooms_without_estimate: [] } };
        }
        return { config_entry_id: m.entity_id?.includes('upstairs') ? 'd2' : 'd1' };
      },
      fetchWithAuth: async (url: string) => {
        if (url.includes('format=summary')) return json(days);
        if (url.includes('format=hazards')) return json(hazards);
        if (url.includes('format=records')) return json(records);
        if (url.includes('household')) return json(household);
        if (url.includes('/schedules')) return schedules ? json(schedules) : new Response('', { status: 404 });
        if (url.startsWith('/api/calendars/')) return json(url.includes('upstairs') ? primeEvents : events);
        return json([]);
      },
    };
    const el = document.createElement('roomba-plus-card') as any;
    document.getElementById('host')!.appendChild(el);
    el.setConfig({ type: 'custom:roomba-plus-card', entity: 'vacuum.downstairs', ...config });
    el.hass = hass;
  }, { rows, days: missionDays(), records: sc.robot900 ? missionRecords().map(r => ({ ...r, room_coverage: {}, evacuations: 0 })) : missionRecords(), household: household(), hazards: HAZARDS, events: scheduleEvents(), primeEvents: primeScheduleEvents(), schedules: sc.schedules ?? null, config: { ...(sc.robots === 'two' ? { entities: ['vacuum.downstairs', 'vacuum.upstairs'] } : {}), ...sc.config } });
  await page.locator('roomba-plus-card .rpc-header').waitFor();
  await page.waitForTimeout(400);       // history loads, the map is measured and drawn again
}

const leaveOut = (r: Row): Row => r[0] !== 'sensor.downstairs_last_mission_summary' ? r
  : [r[0], r[1], r[2], { ...r[3], mission_id: 'c_2', duration_min: 34, area_sqft: 330, cleaned_rooms: ['Kitchen', 'Hallway'],
      room_coverage: { Kitchen: 0.94, Hallway: 0.88 }, rooms_to_retry: ['Living room'] }];

const card = (page: Page) => page.locator('roomba-plus-card');
const shotCard = (page: Page, name: string) => page.locator('#host').screenshot({ path: join(OUT, `${name}.png`) });
/** A part of the card, as wide as the card and with some room around it. */
const shotPart = async (page: Page, sel: string, name: string, above = 12) => {
  await page.evaluate(() => (document.querySelector('roomba-plus-card')!.shadowRoot!.activeElement as HTMLElement | null)?.blur());
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  const part = (await card(page).locator(sel).boundingBox())!, host = (await page.locator('#host').boundingBox())!;
  await page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled', clip: { x: host.x, y: part.y - above, width: host.width, height: part.height + above + 12 } });
};
const shotPage = (page: Page, name: string) => page.screenshot({ path: join(OUT, `${name}.png`) });

test.use({ deviceScaleFactor: 2 });

// Every icon the card asked for exists in @mdi/js — a blank square in a
// picture would otherwise go unnoticed.
test.afterEach(async ({ page }) => {
  const missing = await page.evaluate(() => [...((window as any).__MISSING ?? [])]);
  if (missing.length) throw new Error(`icons not in @mdi/js: ${missing.join(', ')}`);
});

for (const dark of [false, true]) {
  const tag = dark ? 'dark' : 'light';
  test(`map with rooms picked (${tag})`, async ({ page }) => {
    await open(page, { dark });
    await card(page).locator('[data-room-label="Kitchen"]').click();
    await card(page).locator('[data-room-label="Hallway"]').click();
    await page.waitForTimeout(150);
    await shotCard(page, `map-picked-${tag}`);
  });
}

test('map, nothing picked', async ({ page }) => {
  await open(page, {});
  await shotCard(page, 'map');
});

test('clean dialog: rooms, order, options, estimate', async ({ page }) => {
  await open(page, {});
  await card(page).locator('[data-room-label="Kitchen"]').click();
  await card(page).locator('[data-room-label="Hallway"]').click();
  await card(page).locator('[data-room-label="Living room"]').click();
  await card(page).locator('.rpc-map-selbar [data-clean-open]').click();
  await page.waitForTimeout(700);       // plan_clean answers after the pause
  await page.setViewportSize({ width: 452, height: 980 });
  await shotPage(page, 'dialog-rooms');
});

test('clean dialog: favorites and suggestions', async ({ page }) => {
  await open(page, {});
  await card(page).locator('[data-action="open-clean"]').click();
  await card(page).locator('[data-clean-tab="favorites"]').click();
  await page.setViewportSize({ width: 452, height: 760 });
  await page.waitForTimeout(150);
  await shotPage(page, 'dialog-favorites');
  await card(page).locator('[data-clean-tab="suggestions"]').click();
  await page.waitForTimeout(150);
  await shotPage(page, 'dialog-suggestions');
});

test('cleaning: header with the run and time left', async ({ page }) => {
  await open(page, { cleaning: true });
  await page.locator('roomba-plus-card .rpc-header').screenshot({ path: join(OUT, 'header-cleaning.png') });
});

test('docked: header', async ({ page }) => {
  await open(page, {});
  await page.locator('roomba-plus-card .rpc-header').screenshot({ path: join(OUT, 'header-docked.png') });
});

test('care tab', async ({ page }) => {
  await open(page, { config: { default_tab: 'health' } });
  await shotCard(page, 'care');
});

// v3.6: every note, and the ⚠ that counts them with To do.
test('care tab, several notes', async ({ page }) => {
  await open(page, { notes: true, config: { default_tab: 'health' } });
  const at = (await card(page).locator('.rpc-care-todo').first().boundingBox())!, host = (await page.locator('#host').boundingBox())!;
  await page.screenshot({ path: join(OUT, 'care-notes.png'), animations: 'disabled', clip: { x: host.x, y: host.y, width: host.width, height: at.y + at.height + 12 - host.y } });
});

// v3.6: beside a separate map card the header has "Choose …" too.
test('companion mode', async ({ page }) => {
  await open(page, { config: { mode: 'companion', default_tab: 'none' } });
  await shotCard(page, 'companion');
});

test('history tab', async ({ page }) => {
  await open(page, { config: { default_tab: 'history' } });
  await shotCard(page, 'history');
});

test('history tab, a room left out', async ({ page }) => {
  await open(page, { leftOut: true, config: { default_tab: 'history' } });
  await card(page).locator('[data-retry-rooms]').waitFor();
  await shotCard(page, 'history-left-out');
});

// v3.5: the day the robot got stuck, with its rooms and buttons.
test('history tab, a day', async ({ page }) => {
  await open(page, { config: { default_tab: 'history' } });
  await card(page).locator('[data-result="stuck"]').click();
  await page.locator('roomba-plus-card .rpc-day-popover').screenshot({ path: join(OUT, 'history-day.png'), animations: 'disabled' });
});

test('plan tab', async ({ page }) => {
  await open(page, { config: { default_tab: 'plan' }, schedules: legacySchedules() });
  await card(page).locator('.rpc-plan-list').waitFor();
  await shotCard(page, 'plan');
});

// b3: with Roomba+ 4.9 a row opens its editor; Saturday is taken from the
// 10:00 plan, and the editor says so before saving.
test('plan tab, changing a plan', async ({ page }) => {
  await open(page, { config: { default_tab: 'plan' }, schedules: legacySchedules() });
  await card(page).locator('[data-plan-edit="mon,wed,fri"]').click();
  await card(page).locator('[data-plan-day="sat"]').click();
  await card(page).locator('.rpc-plan-warn').waitFor();
  await shotCard(page, 'plan-edit');
});

// A Classic plan with rooms (Roomba+ 4.9.3).
test('plan tab, the rooms of a Classic plan', async ({ page }) => {
  const plans = legacySchedules() as { limits: object };
  await open(page, { config: { default_tab: 'plan' }, schedules: { ...plans, format: 'classic_rooms',
    limits: { ...plans.limits, enabled: true, rooms: true, same_day_gap_h: 3 },
    schedules: [{ id: 'mon-wed-fri', enabled: true, days: ['mon', 'wed', 'fri'], time: '08:30', next_run: null,
      rooms: [{ id: 'ground/1', name: 'Kitchen', kind: 'room' }, { id: 'ground/2', name: 'Hallway', kind: 'room' }] }] } });
  await card(page).locator('[data-plan-edit="mon-wed-fri"]').click();
  await card(page).locator('[data-plan-room]').nth(2).waitFor();
  await shotCard(page, 'plan-edit-rooms');
});

// b4: a Prime plan opened — its rooms in order, how often, wetness, name.
test('plan tab, a Prime plan opened', async ({ page }) => {
  await open(page, { robots: 'two', schedules: primeSchedules(),
    config: { entities: ['vacuum.upstairs'], entity: 'vacuum.upstairs', default_tab: 'plan' } });
  await card(page).locator('[data-plan-edit="01AAA"]').click();
  await card(page).locator('[data-plan-name]').waitFor();
  await shotCard(page, 'plan-edit-prime');
});

test('plan tab, Prime', async ({ page }) => {
  await open(page, { robots: 'two', schedules: primeSchedules(), config: { entities: ['vacuum.upstairs'], entity: 'vacuum.upstairs', default_tab: 'plan' } });
  await card(page).locator('.rpc-plan-list').waitFor();
  await shotCard(page, 'plan-prime');
});

test('plan tab, two cleanings on one day', async ({ page }) => {
  const plans = legacySchedules() as { limits: object };
  await open(page, { config: { default_tab: 'plan' },
    schedules: { ...plans, format: 'classic_rooms', limits: { ...plans.limits, enabled: true, same_day_gap_h: 3 } } });
  await card(page).locator('[data-plan-new]').click();
  await card(page).locator('[data-plan-time]').fill('15:00');
  await card(page).locator('[data-plan-time]').blur();
  await card(page).locator('[data-plan-day="mon"]').click();
  await card(page).locator('[data-plan-same-day="keep"][aria-pressed="true"]').waitFor();
  await shotPart(page, '.rpc-plan-editor', 'plan-same-day');
});

test('plan tab, quiet hours being changed', async ({ page }) => {
  await open(page, { robots: 'two', schedules: primeSchedules(),
    config: { entities: ['vacuum.upstairs'], entity: 'vacuum.upstairs', default_tab: 'plan' } });
  await card(page).locator('[data-quiet-edit]').click();
  await shotPart(page, '.rpc-plan-quiet-block', 'quiet-hours');
});

test('settings tab with menus', async ({ page }) => {
  await open(page, { config: { default_tab: 'settings' } });
  await card(page).locator('[data-settings-toggle]').click();
  await page.waitForTimeout(150);
  await shotCard(page, 'settings');
});

test('narrow phone (320 px, dark)', async ({ page }) => {
  await open(page, { dark: true, width: 320 });
  await shotCard(page, 'map-narrow-dark');
});

test('zoomed map (320 px, dark)', async ({ page }) => {
  await open(page, { dark: true, width: 320 });
  for (let i = 0; i < 2; i++) await card(page).locator('[data-map-zoom="in"]').click();
  for (const key of ['ArrowUp', 'ArrowUp']) await card(page).locator('[data-map-zoom="in"]').press(key);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(150);
  await shotPart(page, '.rpc-map-zone', 'map-zoomed-dark');
});

// v3.6: the same narrow map, whole and zoomed, without the coverage.
test('zoom, before and after (light)', async ({ page }) => {
  await open(page, { width: 320 });
  await card(page).locator('[data-map-layer="coverage"]').click();
  await page.waitForTimeout(150);
  await shotPart(page, '.rpc-map-zone', 'map-whole-light', 0);
  for (let i = 0; i < 2; i++) await card(page).locator('[data-map-zoom="in"]').click();
  for (const key of ['ArrowUp', 'ArrowUp']) await card(page).locator('[data-map-zoom="in"]').press(key);
  await page.waitForTimeout(150);
  await shotPart(page, '.rpc-map-zone', 'map-zoomed-light', 0);
});

test('wide card: map beside the tabs', async ({ page }) => {
  await open(page, { width: 900, config: { default_tab: 'history' } });
  await shotCard(page, 'wide');
});

test('two robots: the robot switcher', async ({ page }) => {
  await open(page, { robots: 'two' });
  await page.locator('roomba-plus-card ha-card').evaluate(() => undefined);
  await shotCard(page, 'two-robots');
});

test('two robots: all at once', async ({ page }) => {
  await open(page, { robots: 'two' });
  await card(page).locator('[data-robot-pick="__household__"]').click();
  await page.waitForTimeout(150);
  await shotCard(page, 'household');
});

for (const variant of ['no-position', 'coverage', 'room-map'] as const) {
  test(`900 series: ${variant}`, async ({ page }) => {
    await open(page, { robot900: variant });
    await shotCard(page, `robot-900-${variant}`);
  });
}

for (const theme of ['bubble', 'mushroom'] as const) {
  test(`theme: ${theme}`, async ({ page }) => {
    await open(page, { theme });
    await card(page).locator('[data-room-label="Kitchen"]').click();
    await page.waitForTimeout(150);
    await shotCard(page, `theme-${theme}`);
  });
}

test('theme: secondary text too light, made readable', async ({ page }) => {
  await open(page, { theme: 'pale', config: { default_tab: 'health' } });
  await page.locator('roomba-plus-card .rpc-header').screenshot({ path: join(OUT, 'theme-pale-header.png') });
});
