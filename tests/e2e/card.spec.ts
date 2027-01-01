import { test, expect, Page } from '@playwright/test';
import { openCard, centre, ROOMS, Turn } from './harness';

const inside = (p: { x: number; y: number }, b: { x: number; y: number; width: number; height: number }) =>
  p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;

for (const turn of [0, 90, 180, 270] as Turn[]) {
  for (const mirror of [false, true]) {
    test(`map ${turn}°${mirror ? ' mirrored' : ''}: labels on their rooms, robot in the kitchen (#38)`, async ({ page }) => {
      const errors = await openCard(page, { turn, mirror });
      for (const name of Object.keys(ROOMS)) {
        const label = await centre(page, `roomba-plus-card [data-room-label="${name}"]`);
        const poly = await page.locator(`roomba-plus-card polygon[data-room-poly="${name}"]`).boundingBox();
        expect(poly, name).not.toBeNull();
        expect(inside(label, poly!), `${name} label inside its room`).toBe(true);
      }
      const robot = await centre(page, 'roomba-plus-card .rpc-map-robot');
      const kitchen = await page.locator('roomba-plus-card polygon[data-room-poly="Kitchen"]').boundingBox();
      expect(inside(robot, kitchen!)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}

// v3.2 (E2, X2): taps on the map put the run together in order; the bar
// below the map opens the dialog prefilled, the dialog starts it.
test('tapping rooms numbers them; the dialog starts them in that order', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  await card.locator('[data-room-label="Office"]').click();
  await card.locator('[data-room-label="Kitchen"]').click();
  await expect(card.locator('[data-room-label="Office"] .rpc-room-num')).toHaveText('1');
  await expect(card.locator('[data-room-label="Kitchen"] .rpc-room-num')).toHaveText('2');
  await card.locator('.rpc-map-selbar [data-clean-open]').click();
  const dialog = card.locator('dialog.rpc-clean-dialog');
  await expect(dialog).toBeVisible();
  const start = dialog.locator('[data-clean-start]');
  await expect(start).toContainText('Clean Office, Kitchen');
  await start.click();
  await expect(dialog).toHaveCount(0);
  const calls = await page.evaluate(() => (window as any).__calls);
  expect(calls).toContainEqual(['roomba_plus', 'clean_room', { entity_id: 'vacuum.i7', room_name: ['Office', 'Kitchen'], ordered: true }, undefined, false]);
});

test('the dialog is modal: Esc closes it and focus returns to "Choose …"', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  const opener = card.locator('[data-action="open-clean"]');
  await opener.click();
  const dialog = card.locator('dialog.rpc-clean-dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(d => d.matches(':modal'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('keyboard: Tab reaches the tabs, arrows move, focus stays after a state change', async ({ page }) => {
  await openCard(page);
  const tab = page.locator('roomba-plus-card [role="tab"][aria-selected="true"]');
  await tab.focus();
  await page.keyboard.press('ArrowRight');
  const focused = page.locator('roomba-plus-card [role="tab"]:focus');
  await expect(focused).toHaveAttribute('data-tab', 'history');
  await expect(focused).toHaveAttribute('aria-selected', 'true');
  // a state change re-renders the card; the focused tab is the same element
  await page.evaluate(() => {
    const el = document.querySelector('roomba-plus-card') as any;
    const h = el.hass ?? (el as any)._hass;
    el.hass = { ...h, states: { ...h.states, 'vacuum.i7': { ...h.states['vacuum.i7'], state: 'cleaning', last_updated: new Date().toISOString() } } };
  });
  await expect(page.locator('roomba-plus-card .rpc-state-label')).toHaveText('Cleaning');
  await expect(page.locator('roomba-plus-card [role="tab"]:focus')).toHaveAttribute('data-tab', 'history');
});

test('primary buttons are readable on the default HA blue (U34)', async ({ page }) => {
  await openCard(page);
  const [fg, bg] = await page.locator('roomba-plus-card .rpc-btn-primary').first().evaluate(b => {
    const cs = getComputedStyle(b);
    return [cs.color, cs.backgroundColor];
  });
  const lum = (c: string) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(v => {
      const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
});

// v3.2 (integration I21): since integration 4.7 the room map is transparent
// outside the rooms; the card puts the theme's card colour under it, not a
// dark square (Gabriel: a black block on a light dashboard).
test('the map lies on the theme\'s card colour', async ({ page }) => {
  await openCard(page);
  const bg = await page.locator('roomba-plus-card .rpc-map-wrap').evaluate(w => getComputedStyle(w).backgroundColor);
  expect(bg).toBe('rgb(255, 255, 255)');
});

// v3.2 (X2): the number on a picked room reads on its badge in the
// default HA theme (palette from room-pill-palette).
test('the number on a picked room is readable', async ({ page }) => {
  await openCard(page);
  await page.locator('roomba-plus-card [data-room-label="Office"]').click();
  const [fg, bg] = await page.locator('roomba-plus-card [data-room-label="Office"] .rpc-room-num').evaluate(b => {
    const cs = getComputedStyle(b);
    return [cs.color, cs.backgroundColor];
  });
  const lum = (c: string) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(v => {
      const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
});

// v3.2 (U15): on a narrow card the room labels do not run into each other.
test('room labels with areas do not overlap on a 200 px card', async ({ page }) => {
  await openCard(page, { width: 200, areas: true });
  await page.waitForTimeout(100);          // the card measures the map and draws again
  const boxes = await page.locator('roomba-plus-card .rpc-room-label').evaluateAll(els =>
    els.map(e => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; }));
  expect(boxes.length).toBeGreaterThan(1);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
  }
  const wrap = await page.locator('roomba-plus-card .rpc-map-wrap').boundingBox();
  for (const b of boxes) expect(b.x1).toBeLessThanOrEqual(wrap!.x + wrap!.width + 1);
});

// v3.3 (T1, D5): card-mod, inside a hui-card as on a dashboard. Its styles
// reach the card, stay through a state update and a tab change, and the
// card's own variables can be set with it — in the clean dialog too.
test('card-mod styles the card and sets its variables', async ({ page }) => {
  const errors = await openCard(page, { cardMod: { style: `
    ha-card { border: 3px solid rgb(255, 0, 0); }
    :host { --roomba-plus-button-radius: 0px; }` } });
  const card = page.locator('roomba-plus-card');
  const border = () => card.locator('ha-card.rpc-card').evaluate(e => getComputedStyle(e).borderTopColor);
  const radius = (sel: string) => card.locator(sel).first().evaluate(e => getComputedStyle(e).borderTopLeftRadius);
  await expect.poll(border).toBe('rgb(255, 0, 0)');
  expect(await radius('[data-action="open-clean"]')).toBe('0px');

  // A state update re-renders the card; a tab change replaces its content.
  await page.evaluate(() => {
    const el = document.querySelector('roomba-plus-card') as any;
    const h = (window as any).__hass;
    el.hass = { ...h, states: { ...h.states, 'sensor.i7_battery': { ...h.states['sensor.i7_battery'], state: '87' } } };
  });
  await card.locator('[role="tab"]').nth(1).click();
  expect(await border()).toBe('rgb(255, 0, 0)');

  await card.locator('[data-action="open-clean"]').click();
  const dialog = card.locator('dialog.rpc-clean-dialog');
  await expect(dialog).toBeVisible();
  expect(await radius('dialog.rpc-clean-dialog .rpc-btn')).toBe('0px');
  expect(errors).toEqual([]);
});

// v3.3: Bubble Card's and Mushroom's look, by the theme (auto) or the option.
const css = (sel: string, prop: string) => async (page: import('@playwright/test').Page) =>
  page.locator(`roomba-plus-card ${sel}`).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
const choose = css('[data-action="open-clean"]', 'background-color');
const chooseRim = css('[data-action="open-clean"]', 'border-top-color');
const chipOn = css('.rpc-pass-chip--selected', 'background-color');
const chipOnRim = css('.rpc-pass-chip--selected', 'border-top-color');
const chipOff = css('.rpc-pass-chip:not(.rpc-pass-chip--selected)', 'border-top-color');

test('look: a Bubble Card theme fills buttons and chips like its sub-buttons, without a rim', async ({ page }) => {
  // Many Bubble Card themes set the secondary background transparent; the
  // bar under the map took it up to 3.3.0-b1 and vanished.
  await openCard(page, { themeVars: '--bubble-icon-background-color: rgb(230, 230, 230); --bubble-accent-color: rgb(120, 60, 20); --bubble-secondary-background-color: transparent;' });
  await expect(page.locator('roomba-plus-card')).toHaveAttribute('data-look', 'bubble');
  await page.locator('roomba-plus-card [data-room-label="Kitchen"]').click();
  expect(await css('.rpc-map-selbar', 'background-color')(page)).toBe('rgb(230, 230, 230)');
  expect(await choose(page)).toBe('rgb(230, 230, 230)');
  expect(await chooseRim(page)).toBe('rgba(0, 0, 0, 0)');
  expect(await chipOn(page)).toBe('rgb(120, 60, 20)');          // on: Bubble's accent
  expect(await chipOnRim(page)).toBe('rgba(0, 0, 0, 0)');
  expect(await page.locator('roomba-plus-card .rpc-robot-icon').first().evaluate(e => getComputedStyle(e).borderRadius)).not.toBe('0px');
});

test('look: a Mushroom theme gives chips its rim, buttons a faint fill', async ({ page }) => {
  await openCard(page, { themeVars: '--mush-chip-border-color: rgb(1, 2, 3); --mush-chip-background: rgb(250, 250, 250);' });
  const card = page.locator('roomba-plus-card');
  await expect(card).toHaveAttribute('data-look', 'mushroom');
  await card.locator('.rpc-pass-chip--selected').first().click();      // one layer off: a chip at rest
  expect(await chipOff(page)).toBe('rgb(1, 2, 3)');
  expect(await chooseRim(page)).toBe('rgba(0, 0, 0, 0)');
  expect(await choose(page)).not.toBe('rgba(0, 0, 0, 0)');
});

test('look: the option wins, and without such a theme the card keeps its own look', async ({ page }) => {
  await openCard(page, { themeVars: '--bubble-icon-background-color: rgb(230, 230, 230);', look: 'ha' });
  await expect(page.locator('roomba-plus-card')).toHaveAttribute('data-look', 'ha');
  expect(await choose(page)).toBe('rgba(0, 0, 0, 0)');
  expect(await chooseRim(page)).not.toBe('rgba(0, 0, 0, 0)');
});

// v3.3: inside a Bubble Card pop-up (it closes on any Escape on window) Esc
// closes the clean dialog only; with the dialog closed it reaches the page.
test('Esc closes the clean dialog without reaching the page (a Bubble pop-up stays open)', async ({ page }) => {
  await openCard(page);
  await page.evaluate(() => { (window as any).__esc = 0; window.addEventListener('keydown', e => { if (e.key === 'Escape') (window as any).__esc++; }); });
  const card = page.locator('roomba-plus-card');
  await card.locator('[data-action="open-clean"]').click();
  await expect(card.locator('dialog.rpc-clean-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card.locator('dialog.rpc-clean-dialog')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__esc)).toBe(0);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => (window as any).__esc)).toBe(1);
});

// v3.4: five tabs fit a phone in any of the eight languages; the tabs
// without a word still have their name for a screen reader.
for (const [lang, width] of [['fr', 320], ['de', 320], ['pl', 320], ['fr', 380], ['pl', 380]] as const) {
  test(`five tabs fit a ${width} px card in ${lang}`, async ({ page }) => {
    await openCard(page, { lang, width });
    const bar = page.locator('roomba-plus-card .rpc-tab-bar');
    await bar.waitFor();
    const { scroll, client, names } = await bar.evaluate((el: HTMLElement) => ({
      scroll: el.scrollWidth, client: el.clientWidth,
      names: [...el.querySelectorAll('[role=tab]')].map(b => b.getAttribute('aria-label')),
    }));
    expect(names).toHaveLength(5);
    expect(names.every(n => !!n)).toBe(true);
    expect(scroll).toBeLessThanOrEqual(client);
    // The open tab's word is whole, not cut to "Ca…".
    const label = page.locator('roomba-plus-card .rpc-tab-btn--active .rpc-tab-label');
    expect(await label.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}


// v3.4 b3: the plan editor fits a phone: no sideways scroll, seven day
// toggles a finger can hit, the buttons wrap instead of overflowing.
const LEGACY = {
  format: 'classic_legacy', can_create: true, cannot_create_reason: null,
  limits: { one_per_day: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false, enabled: false },
  hold: { on: false, source: null, entity_id: null }, quiet_hours: [],
  schedules: [
    { id: 'mon', enabled: true, days: ['mon'], time: '08:30', rooms: [] },
    { id: 'sat', enabled: true, days: ['sat'], time: '10:00', rooms: [] },
  ],
};
for (const lang of ['de', 'pl', 'fr'] as const) {
  test(`the plan editor fits a 320 px card in ${lang}`, async ({ page }) => {
    await openCard(page, { lang, width: 320, schedules: LEGACY });
    await page.locator('roomba-plus-card [role=tab][data-tab="plan"]').click();
    await page.locator('roomba-plus-card [data-plan-edit="mon"]').click();
    await page.locator('roomba-plus-card [data-plan-day="sat"]').click();
    const editor = page.locator('roomba-plus-card .rpc-plan-editor');
    await editor.locator('.rpc-plan-warn').waitFor();
    const m = await editor.evaluate((el: HTMLElement) => ({
      overflow: el.scrollWidth - el.clientWidth,
      card: (el.closest('ha-card') as HTMLElement).scrollWidth - (el.closest('ha-card') as HTMLElement).clientWidth,
      days: [...el.querySelectorAll('[data-plan-day]')].map(b => b.getBoundingClientRect().width),
      right: Math.max(...[...el.querySelectorAll('button, input')].map(b => b.getBoundingClientRect().right)),
      edge: el.getBoundingClientRect().right,
    }));
    expect(m.overflow).toBeLessThanOrEqual(0);
    expect(m.card).toBeLessThanOrEqual(0);
    expect(m.days).toHaveLength(7);
    expect(Math.min(...m.days)).toBeGreaterThanOrEqual(24);
    expect(m.right).toBeLessThanOrEqual(m.edge);
  });
}

// v3.5: the last run, a day and the bar of robots on a phone, in the
// languages with the longest words: nothing sticks out, the buttons are
// large enough, and the calendar's day opens by keyboard.
for (const lang of ['de', 'pl', 'fr'] as const) {
  test(`history and robots fit a 320 px card in ${lang}`, async ({ page }) => {
    const errors = await openCard(page, { lang, width: 320, history: true });
    const card = page.locator('roomba-plus-card');
    await card.locator('[role=tab][data-tab="history"]').click();
    await card.locator('.rpc-last-run').waitFor();
    await card.locator('[role="gridcell"][tabindex="0"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    const day = card.locator('.rpc-day-mission');
    await day.waitFor();
    await day.locator('summary').click();
    const m = await card.locator('ha-card').evaluate((el: HTMLElement) => {
      const edge = el.getBoundingClientRect().right;
      const all = [...el.querySelectorAll('.rpc-last-run *, .rpc-day-popover *, .rpc-robot-bar *')] as HTMLElement[];
      return {
        overflow: el.scrollWidth - el.clientWidth,
        out: all.filter(x => x.getBoundingClientRect().right > edge + 0.5).map(x => x.className),
        targets: [...el.querySelectorAll('.rpc-mission-actions button, .rpc-robot-pick')].map(b => b.getBoundingClientRect().height),
      };
    });
    expect(m.overflow).toBeLessThanOrEqual(0);
    expect(m.out).toEqual([]);
    expect(m.targets.length).toBe(3 + 3 + 3);
    expect(Math.min(...m.targets)).toBeGreaterThanOrEqual(32);
    expect(errors).toEqual([]);
  });
}

test('Details stays open while the robot reports', async ({ page }) => {
  await openCard(page, { history: true });
  const card = page.locator('roomba-plus-card');
  await card.locator('[role=tab][data-tab="history"]').click();
  await card.locator('.rpc-last-run summary').click();
  await page.evaluate(() => {
    const h = (window as any).__hass, el = document.querySelector('roomba-plus-card') as any;
    el.hass = { ...h, states: { ...h.states, 'sensor.i7_battery': { ...h.states['sensor.i7_battery'], state: '87', last_updated: 'later' } } };
  });
  await expect(card.locator('.rpc-battery')).toContainText('87');
  expect(await card.locator('.rpc-last-run details').evaluate((d: HTMLDetailsElement) => d.open)).toBe(true);
});

test('skipping a room: asked first, then sent once, for the room confirmed', async ({ page }) => {
  await openCard(page, { vacuum: 'cleaning', skip: true, width: 320 });
  const button = page.locator('roomba-plus-card [data-skip-room]');
  await button.click();
  await expect(page.locator('roomba-plus-card .rpc-skip-note')).toContainText('estimates');
  expect(await page.evaluate(() => (window as any).__calls ?? [])).toEqual([]);
  await page.waitForTimeout(600);          // longer than a double click
  await button.click();
  await page.waitForFunction(() => (window as any).__calls?.length === 1);
  expect(await page.evaluate(() => (window as any).__calls[0].slice(0, 3))).toEqual(['vacuum', 'send_command', { entity_id: 'vacuum.i7', command: 'skip', params: { room: 'Kitchen' } }]);
  await expect(button).toBeDisabled();
  await expect(page.locator('roomba-plus-card [data-action="pause"]')).toBeEnabled();
});

// v3.5: only a browser shows this — an option someone picked no longer
// follows its `selected` attribute.
test('a menu follows its entity also after someone picked from it', async ({ page }) => {
  await openCard(page, { boost: true });
  const card = page.locator('roomba-plus-card');
  await card.locator('[role=tab][data-tab="settings"]').click();
  await card.locator('[data-settings-toggle]').click();
  const menu = card.locator('[data-select-entity="select.i7_carpet_boost_select"]');
  await menu.selectOption('Eco');
  const setTo = (state: string) => page.evaluate(s => {
    const h = (window as any).__hass, el = document.querySelector('roomba-plus-card') as any, id = 'select.i7_carpet_boost_select';
    (window as any).__hass = { ...h, states: { ...h.states, [id]: { ...h.states[id], state: s, last_updated: s } } };
    el.hass = (window as any).__hass;
  }, state);
  await setTo('Eco');
  await expect(menu).toHaveValue('Eco');
  await setTo('Performance');
  await expect(menu).toHaveValue('Performance');
  await setTo('Eco');                              // the option picked before
  await expect(menu).toHaveValue('Eco');
});

const SAME_DAY = { ...LEGACY, format: 'classic_rooms', limits: { ...LEGACY.limits, enabled: true, same_day_gap_h: 3 } };
const QUIET = { format: 'prime', can_create: false, cannot_create_reason: 'no_template', hold: null, schedules: [],
  limits: { one_per_day: false, rooms: true, frequency: ['weekly'], name: true, pad_wetness: false, enabled: true },
  quiet_hours: [{ start: '22:00', end: '07:00', enabled: null }] };
for (const lang of ['de', 'pl', 'fr'] as const) {
  test(`left-out rooms, two cleans a day and quiet hours fit a 320 px card in ${lang}`, async ({ page }) => {
    const fits = (root: string) => page.locator(`roomba-plus-card ${root}`).evaluate((el: HTMLElement) => {
      const edge = (el.closest('ha-card') as HTMLElement).getBoundingClientRect().right;
      return [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > edge + 0.5).map(x => x.className);
    });
    let card = page.locator('roomba-plus-card');
    await openCard(page, { lang, width: 320, leftOut: true, schedules: SAME_DAY });
    await card.locator('[role=tab][data-tab="history"]').click();
    await card.locator('[data-retry-rooms]').waitFor();
    expect(await fits('.rpc-last-run')).toEqual([]);
    await card.locator('[role=tab][data-tab="plan"]').click();
    await card.locator('[data-plan-new]').click();
    await card.locator('[data-plan-time]').fill('15:00');
    await card.locator('[data-plan-time]').blur();
    await card.locator('[data-plan-day="mon"]').click();
    await card.locator('[data-plan-same-day="keep"][aria-pressed="true"]').waitFor();
    expect(await fits('.rpc-plan')).toEqual([]);

    await openCard(page, { lang, width: 320, prime: true, schedules: QUIET });
    card = page.locator('roomba-plus-card');
    await card.locator('[role=tab][data-tab="plan"]').click();
    await card.locator('[data-quiet-edit]').click();
    await card.locator('[data-quiet-time="end"]').waitFor();
    expect(await fits('.rpc-plan')).toEqual([]);
  });
}

// ── v3.6 (L12): zoom ──────────────────────────────────────────────────

const frameOf = (page: Page) => page.locator('roomba-plus-card [data-map-frame]');
const zoomOf = (page: Page) => page.locator('roomba-plus-card .rpc-map-content').evaluate(c => c.getBoundingClientRect().width / c.parentElement!.getBoundingClientRect().width);
const picked = (page: Page) => page.locator('roomba-plus-card .rpc-map-selbar-item').evaluateAll(xs => xs.map(x => x.textContent!.replace(/^\d+/, '')));

/** The room under a page point, worked out from where the content lies: the
 *  polygons' own boxes, not what the browser says is under the pointer. */
const roomAt = (page: Page, x: number, y: number) => page.locator('roomba-plus-card polygon[data-room-poly]').evaluateAll((ps, p) =>
  ps.filter(e => { const r = e.getBoundingClientRect(); return p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom; })
    .map(e => e.getAttribute('data-room-poly')), { x, y });

for (const turn of [0, 90] as Turn[]) {
  test(`zoomed and moved, a tap picks the room under it, and the labels stay on their rooms (${turn}°)`, async ({ page }) => {
    const errors = await openCard(page, { turn, mirror: turn === 90 });
    const card = page.locator('roomba-plus-card');
    for (let i = 0; i < 2; i++) await card.locator('[data-map-zoom="in"]').click();
    expect(await zoomOf(page)).toBeCloseTo(2.25, 1);
    const f = (await frameOf(page).boundingBox())!;
    // Drag towards a corner: the excerpt moves, and the drag's own click picks nothing.
    const from = { x: f.x + f.width * 0.3, y: f.y + f.height * 0.3 };
    const kitchen = (await card.locator('polygon[data-room-poly="Kitchen"]').boundingBox())!;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
    await page.mouse.up();
    const after = (await card.locator('polygon[data-room-poly="Kitchen"]').boundingBox())!;
    expect(after.x - kitchen.x).toBeCloseTo(40, 0);
    expect(after.y - kitchen.y).toBeCloseTo(30, 0);
    expect(await picked(page)).toEqual([]);
    for (const name of Object.keys(ROOMS)) {
      const label = await centre(page, `roomba-plus-card [data-room-label="${name}"]`);
      expect(inside(label, (await card.locator(`polygon[data-room-poly="${name}"]`).boundingBox())!), name).toBe(true);
    }
    // The robot's marker keeps its place in the kitchen and its size.
    const robot = (await card.locator('.rpc-map-robot').boundingBox())!;
    expect(inside({ x: robot.x + robot.width / 2, y: robot.y + robot.height / 2 }, after)).toBe(true);
    expect(robot.width).toBeLessThan(26);
    const p = { x: f.x + f.width * 0.85, y: f.y + f.height * 0.8 };
    const there = await roomAt(page, p.x, p.y);
    expect(there).toHaveLength(1);
    await page.waitForTimeout(80);
    await page.mouse.click(p.x, p.y);
    expect(await picked(page)).toEqual(there);
    expect(errors).toEqual([]);
  });
}

test('Ctrl + wheel zooms where the pointer is; the wheel alone scrolls the page', async ({ page }) => {
  await openCard(page);
  const f = (await frameOf(page).boundingBox())!;
  const p = { x: f.x + f.width * 0.8, y: f.y + f.height * 0.2 };
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, -30);
  await page.waitForTimeout(100);
  expect(await zoomOf(page)).toBeCloseTo(1, 2);
  const p2 = await frameOf(page).evaluate((el, at) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width * at.fx, y = r.top + r.height * at.fy;
    const c = el.querySelector('.rpc-map-content')!;
    const share = () => { const b = c.getBoundingClientRect(); return [(x - b.left) / b.width, (y - b.top) / b.height]; };
    const before = share();
    const e = new WheelEvent('wheel', { deltaY: -30, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return { before, after: share(), prevented: e.defaultPrevented };
  }, { fx: 0.8, fy: 0.2 });
  expect(p2.prevented).toBe(true);
  expect(await zoomOf(page)).toBeGreaterThan(1.2);
  p2.after.forEach((v, i) => expect(v).toBeCloseTo(p2.before[i], 3));
});

test('a slow trackpad pinch, in steps under 2 %, zooms in from the whole map', async ({ page }) => {
  await openCard(page);
  await frameOf(page).evaluate(el => {
    const r = el.getBoundingClientRect();
    for (let i = 0; i < 60; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: -1.5, ctrlKey: true, clientX: r.left + 9, clientY: r.top + 9, bubbles: true, cancelable: true }));
  });
  expect(await zoomOf(page)).toBeCloseTo(Math.exp(0.9), 1);
});

test('a press let go outside the map is over: a later drag from elsewhere leaves the map', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  for (let i = 0; i < 2; i++) await card.locator('[data-map-zoom="in"]').click();
  const content = card.locator('.rpc-map-content');
  const f = (await frameOf(page).boundingBox())!;
  const y = f.y + f.height / 2;
  const before = await content.getAttribute('style');
  await page.mouse.move(f.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(1, f.y + f.height + 200);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.move(f.x + 100, y);
  await page.mouse.move(f.x + 200, y);
  await page.mouse.up();
  expect(await content.getAttribute('style')).toBe(before);
});

test('a double click on the dialog\'s Start does not press what lies under it', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  await card.locator('[data-action="open-clean"]').click();
  await card.locator('dialog [data-clean-seg]').first().click();
  const s = (await card.locator('[data-clean-start]').boundingBox())!;
  const h = (await card.locator('[data-action="start"]').boundingBox())!;
  await page.evaluate(dy => { document.getElementById('host')!.style.marginTop = `${dy}px`; }, s.y + s.height / 2 - h.y - h.height / 2);
  const under = (await card.locator('[data-action="start"]').boundingBox())!;
  const x = Math.max(s.x, under.x) + 8, y = under.y + under.height / 2;
  expect(inside({ x, y }, under) && inside({ x, y }, s)).toBe(true);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(60);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await page.waitForTimeout(100);
  const calls = await page.evaluate(() => (window as any).__calls.map((c: any) => c[1]));
  expect(calls).toEqual(['clean_room']);
});

/** Two clicks at one spot, `gap` ms apart, as the second of a double click. */
async function twice(page: Page, selector: string, gap: number): Promise<string[]> {
  const b = (await page.locator(`roomba-plus-card ${selector}`).first().boundingBox())!;
  await page.evaluate(() => { (window as any).__calls = []; });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(gap);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await page.waitForTimeout(100);
  return page.evaluate(() => (window as any).__calls.map((c: any) => c[1]));
}

test('a double click on Cancel of a waiting start does not start a full clean; a click after a pause does', async ({ page }) => {
  await openCard(page);
  const wait = () => page.evaluate(() => {
    let n = Date.now();                  // the card looks at last_updated
    const w = window as any, el = document.querySelector('roomba-plus-card') as any;
    const set = (waiting_start: unknown) => {
      const v = w.__hass.states['vacuum.i7'];
      w.__hass = { ...w.__hass, states: { ...w.__hass.states, 'vacuum.i7': { ...v, last_updated: `t${++n}`, attributes: { ...v.attributes, waiting_start } } } };
      el.hass = w.__hass;
    };
    w.__hass.callService = async (...a: unknown[]) => { w.__calls.push(a); if (a[1] === 'cancel_waiting_start') set(null); };
    set({ waiting_for: 'battery', needed_battery: 95, rooms: ['Kitchen'], until: null });
  });
  await wait();
  await expect(page.locator('[data-action="cancel-waiting"]')).toBeVisible();
  expect(await twice(page, '[data-action="cancel-waiting"]', 200)).toEqual(['cancel_waiting_start']);
  await page.waitForTimeout(600);
  await wait();
  await expect(page.locator('[data-action="cancel-waiting"]')).toBeVisible();
  expect(await twice(page, '[data-action="cancel-waiting"]', 700)).toEqual(['cancel_waiting_start', 'start']);
});

/** Shift + Tab from the zoom buttons back to a room, with the real key. Not
 *  after a mouse click on a button: WebKit then finds the way back to that
 *  same button, on any page, when the button holds an element. */
async function tabBackTo(page: Page, room: string): Promise<void> {
  const card = page.locator('roomba-plus-card');
  const at = () => card.evaluate(el => {
    const a = el.shadowRoot!.activeElement;
    return a && (a.getAttribute('data-room-label') ?? a.getAttribute('data-map-zoom') ?? a.className);
  });
  if (!await card.locator('[data-room-label]:focus').count()) await card.locator('[data-map-zoom="in"]').focus();
  const way = [await at()];
  while (way[way.length - 1] !== room && way.length < 15) {
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(50);       // the focus may follow the key a moment later
    way.push(await at());
  }
  expect(way[way.length - 1], `the way back: ${way.join(' < ')}`).toBe(room);
}

test('keyboard: a room outside the excerpt comes into view with the focus, without shifting the map in its frame', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  for (let i = 0; i < 4; i++) await card.locator('[data-map-zoom="in"]').press('Enter');
  expect(await zoomOf(page)).toBeCloseTo(4, 1);
  await expect(card.locator('[data-map-zoom="in"]')).toHaveAttribute('aria-disabled', 'true');
  const f = (await frameOf(page).boundingBox())!;
  for (const name of Object.keys(ROOMS).reverse()) {
    await tabBackTo(page, name);
    expect(inside(await centre(page, `roomba-plus-card [data-room-label="${name}"]`), f), name).toBe(true);
    expect(await frameOf(page).evaluate(e => [e.scrollLeft, e.scrollTop])).toEqual([0, 0]);
  }
});

test('a press on a label that is mostly cut off picks its room; the map does not move under it', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  for (let i = 0; i < 2; i++) await card.locator('[data-map-zoom="in"]').click();
  const f = (await frameOf(page).boundingBox())!;
  const at = await centre(page, 'roomba-plus-card [data-room-label="Office"]');
  // Drag until the label's centre is 6 px outside the right edge.
  const y = f.y + f.height * 0.4, dx = f.x + f.width + 6 - at.x;
  await page.mouse.move(f.x + 60, y);
  await page.mouse.down();
  await page.mouse.move(f.x + 60 + dx, y + 1, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(800);       // well after the drag
  const label = (await card.locator('[data-room-label="Office"]').boundingBox())!;
  expect(label.x + label.width / 2).toBeGreaterThan(f.x + f.width);
  const before = await card.locator('.rpc-map-content').getAttribute('style');
  await page.mouse.click(f.x + f.width - 4, label.y + label.height / 2, { delay: 60 });
  expect(await picked(page)).toEqual(['Office']);
  expect(await card.locator('.rpc-map-content').getAttribute('style')).toBe(before);
});

test('the focus coming back to a tapped label, or with the window, leaves the map where it is', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  const label = card.locator('[data-room-label="Living"]');
  const style = () => card.locator('.rpc-map-content').getAttribute('style');
  const away = () => frameOf(page).evaluate(el => {   // Ctrl + wheel takes no focus away
    const r = el.getBoundingClientRect();
    for (const deltaY of [40, 40, 40, 40, -40, -40, -40, -40]) el.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey: true, clientX: r.right - 2, clientY: r.bottom - 2, bubbles: true, cancelable: true }));
  });
  await label.click();
  await label.evaluate(b => (b as HTMLElement).focus());
  await away();
  await page.waitForTimeout(800);
  const zoomed = await style();
  expect(inside(await centre(page, 'roomba-plus-card [data-room-label="Living"]'), (await frameOf(page).boundingBox())!)).toBe(false);
  await label.evaluate(b => { (b as HTMLElement).blur(); (b as HTMLElement).focus({ preventScroll: true }); });
  expect(await style()).toBe(zoomed);
  // From the keyboard, but the window went and came back: the label stays the active element.
  await label.evaluate(b => (b as HTMLElement).blur());
  await tabBackTo(page, 'Living');
  await away();
  await page.waitForTimeout(400);
  const again = await style();
  expect(inside(await centre(page, 'roomba-plus-card [data-room-label="Living"]'), (await frameOf(page).boundingBox())!)).toBe(false);
  await label.evaluate(b => {
    const say = (type: string) => b.dispatchEvent(new FocusEvent(type, { bubbles: true, composed: true }));
    say('focusout'); say('focusin');
  });
  expect(await style()).toBe(again);
});

test('the click after a drag picks nothing, however late it comes and wherever the browser sends it', async ({ page }) => {
  await openCard(page);
  const card = page.locator('roomba-plus-card');
  for (let i = 0; i < 2; i++) await card.locator('[data-map-zoom="in"]').click();
  // A slow tablet, and a browser that sends the click to the room, not to the frame that captured the pointer.
  await card.evaluate(el => {
    el.shadowRoot!.addEventListener('pointerup', () => {
      const end = Date.now() + 600;
      while (Date.now() < end) { /* busy */ }
      el.shadowRoot!.querySelector('polygon[data-room-poly="Kitchen"]')!.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, composed: true, cancelable: true }));
    }, { once: true });
  });
  const f = (await frameOf(page).boundingBox())!;
  const p = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 30, p.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await picked(page)).toEqual([]);
  // The keyboard's click right after it still picks.
  await card.locator('[data-room-label="Kitchen"]').press('Enter');
  await expect.poll(() => picked(page)).toEqual(['Kitchen']);
});

test('mode: companion: a tap in History › Coverage picks nothing, and Choose … starts with no room', async ({ page }) => {
  await openCard(page);
  await page.evaluate(async () => {
    const el = document.querySelector('roomba-plus-card') as any, h = (window as any).__hass ?? el._hass;
    const { entity_picture, rooms } = h.states['image.i7_rooms_map'].attributes;
    const add = (id: string, key: string, attributes: Record<string, unknown>) => {
      h.states[id] = { entity_id: id, state: 'idle', attributes };
      h.entities[id] = { entity_id: id, device_id: h.entities['vacuum.i7'].device_id, platform: 'roomba_plus', translation_key: key };
    };
    add('image.i7_coverage_map', 'coverage_map', { entity_picture, frame: 'pose', x_min_mm: 0, x_max_mm: 10000, y_min_mm: 0, y_max_mm: 8000, cell_size_mm: 100 });
    add('image.i7_map', 'map', { entity_picture, rooms });
    el.setConfig({ type: 'custom:roomba-plus-card', entity: 'vacuum.i7', mode: 'companion', default_tab: 'history' });
    el.hass = { ...h, entities: { ...h.entities }, states: { ...h.states } };
  });
  const card = page.locator('roomba-plus-card');
  await card.locator('[data-history-tab="coverage"]').click();
  await expect(card.locator('[data-map-frame] polygon')).toHaveCount(Object.keys(ROOMS).length);
  const f = (await frameOf(page).boundingBox())!;
  await page.mouse.click(f.x + f.width * 0.3, f.y + f.height * 0.7);
  await card.locator('[data-map-zoom="in"]').click();
  expect(await zoomOf(page)).toBeCloseTo(1.5, 1);
  await card.locator('[data-action="open-clean"]').click();
  await expect(card.locator('dialog')).toBeVisible();
  await expect(card.locator('dialog [data-clean-focus]')).toHaveCount(0);
});

test.describe('fingers', () => {
  // Real touches need Chromium's own protocol; WebKit runs the rest.
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input through CDP');
  test.use({ hasTouch: true });

  test('a pinch goes on when the card draws again without the element under a finger', async ({ page }) => {
    await openCard(page, { width: 320 });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...xs: number[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y, id })) });
    const redraw = (more: string) => page.evaluate(m => {
      const el = document.querySelector('roomba-plus-card') as any, h = el._hass, states = structuredClone(h.states);
      if (m) states['image.i7_rooms_map'].attributes.rooms['5'] = { name: m, outline: [[6000, 3300], [7600, 3300], [7600, 4300], [6000, 4300]], x: 6800, y: 3800 };
      states['sensor.i7_battery'].state = m ? '51' : '52';
      el.hass = { ...h, states };
    }, more);
    let y = 0;
    await redraw('Bathroom');
    const dot = page.locator('roomba-plus-card .rpc-room-dot');
    await expect(dot).toHaveCount(1);
    const d = (await dot.boundingBox())!;
    const x = d.x + d.width / 2;
    y = d.y + d.height / 2;
    await touch('touchStart', x);
    await touch('touchStart', x, x + 40);
    for (let i = 1; i <= 5; i++) await touch('touchMove', x - i * 4, x + 40 + i * 8);
    await redraw('');
    await expect(dot).toHaveCount(0);
    for (let i = 6; i <= 9; i++) await touch('touchMove', x - i * 4, x + 40 + i * 8);
    expect(await zoomOf(page)).toBeCloseTo(3.7, 1);
    await touch('touchEnd');
  });

  test('two fingers zoom and move the map and pick nothing; one finger scrolls the page; a double tap beside the rooms shows all', async ({ page }) => {
    await openCard(page);
    await page.evaluate(() => { document.body.style.paddingBottom = '2000px'; });
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...pts: [number, number][]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const f = (await frameOf(page).boundingBox())!;
    const cx = f.x + f.width / 2, cy = f.y + f.height / 2;

    await touch('touchStart', [cx - 30, cy]);
    await touch('touchStart', [cx - 30, cy], [cx + 30, cy]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [cx - 30 - i * 5, cy + i * 2], [cx + 30 + i * 5, cy + i * 2]);
    await touch('touchEnd');
    expect(await zoomOf(page)).toBeCloseTo(2, 1);
    expect(await picked(page)).toEqual([]);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // A pinch has no click of its own; a screen reader's (no pointer, detail 0) counts.
    const living = page.locator('roomba-plus-card [data-room-label="Living"]');
    await living.evaluate(b => (b as HTMLElement).click());
    expect(await picked(page)).toEqual(['Living']);
    await living.evaluate(b => (b as HTMLElement).click());
    expect(await picked(page)).toEqual([]);

    // One finger, on the zoomed map: the page moves, the map does not.
    const before = await page.locator('roomba-plus-card .rpc-map-content').getAttribute('style');
    await touch('touchStart', [cx, cy]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [cx, cy - i * 12]); await page.waitForTimeout(16); }
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);
    expect(await page.locator('roomba-plus-card .rpc-map-content').getAttribute('style')).toBe(before);
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(450);

    // Tapping still picks.
    const spot = { x: cx + 40, y: cy + 60 };
    const there = await roomAt(page, spot.x, spot.y);
    await page.touchscreen.tap(spot.x, spot.y);
    await expect.poll(() => picked(page)).toEqual(there);

    // The strip beside the rooms, right and below: go to that corner.
    for (const key of ['ArrowRight', 'ArrowDown']) for (let i = 0; i < 6; i++) await page.locator('roomba-plus-card [data-map-zoom="in"]').press(key);
    const now = (await frameOf(page).boundingBox())!;       // the keys may have scrolled the page
    const free = { x: now.x + now.width - 4, y: now.y + now.height - 4 };
    expect(await roomAt(page, free.x, free.y)).toEqual([]);
    // Once more than needed: by then another room lies there.
    for (let i = 0; i < 3; i++) await page.touchscreen.tap(free.x, free.y);
    await expect.poll(() => zoomOf(page)).toBeCloseTo(1, 2);
    expect(await picked(page)).toEqual(there);
    await expect(page.locator('roomba-plus-card [data-map-zoom="reset"]')).toHaveCount(0);
  });
});

// v3.7: a disabled button drops the focus in a browser; it comes back once
// the command is answered.
for (const nested of [false, true]) test(`Pause keeps the focus over its command, also where it is Resume then${nested ? ', inside another shadow root' : ''}`, async ({ page }) => {
  await openCard(page, { vacuum: 'cleaning' });
  // Home Assistant's dashboards hold the cards in shadow roots.
  if (nested) await page.evaluate(() => {
    const host = document.createElement('div');
    document.body.append(host);
    host.attachShadow({ mode: 'open' }).append(document.querySelector('roomba-plus-card')!);
    (window as any).__card = host.shadowRoot!.querySelector('roomba-plus-card');
  });
  else await page.evaluate(() => { (window as any).__card = document.querySelector('roomba-plus-card'); });
  const pause = page.locator('roomba-plus-card [data-action="pause"]');
  const focused = () => page.evaluate(() => ((window as any).__card.shadowRoot!.activeElement as HTMLElement | null)?.dataset.action ?? null);
  const slow = () => page.evaluate(() => {
    const el = (window as any).__card;
    const wait = () => new Promise(r => { (window as any).__answer = r; });
    (window as any).__hass = { ...(window as any).__hass, callService: wait };
    el.hass = (window as any).__hass;
  });
  const answer = () => page.evaluate(() => (window as any).__answer());
  await slow();
  await pause.focus();
  await page.keyboard.press('Enter');
  await expect(pause).toBeDisabled();
  await page.waitForTimeout(400);           // the spinner: one more render
  await answer();
  await expect(pause).toBeEnabled();
  expect(await focused()).toBe('pause');
  // Paused at once: before the browser has dropped the focus.
  await page.evaluate(() => {
    ((window as any).__card.shadowRoot!.activeElement as HTMLElement).click();
    const h = (window as any).__hass; const id = 'vacuum.i7';
    ((window as any).__card).hass = { ...h, states: { ...h.states, [id]: { ...h.states[id], state: 'paused' } } };
  });
  await answer();
  await expect.poll(focused).toBe('resume');
});

for (const [vacuum, action] of [['docked', 'start'], ['cleaning', 'pause']] as const) {
  test(`one main button: ${action} gives way to the rooms picked on the map`, async ({ page }) => {
    await openCard(page, { vacuum });
    const main = page.locator('roomba-plus-card .rpc-actions .rpc-btn-primary');
    await expect(main).toHaveAttribute('data-action', action);
    await page.locator('roomba-plus-card [data-room-label="Office"]').click();
    await expect(page.locator('roomba-plus-card .rpc-map-selbar')).toBeVisible();
    await expect(main).toHaveCount(0);
  });
}
