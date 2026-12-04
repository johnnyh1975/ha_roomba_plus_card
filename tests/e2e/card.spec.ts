import { test, expect } from '@playwright/test';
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

test('tapping a room selects it and offers to clean it', async ({ page }) => {
  await openCard(page);
  const label = page.locator('roomba-plus-card [data-room-label="Office"]');
  await label.click();
  await expect(label).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('roomba-plus-card [data-action="clean-selected"]')).toContainText('Clean 1 room');
  await page.locator('roomba-plus-card [data-action="clean-selected"]').click();
  const calls = await page.evaluate(() => (window as any).__calls);
  expect(calls).toContainEqual(['roomba_plus', 'clean_room', { entity_id: 'vacuum.i7', room_name: ['Office'], ordered: false }, undefined, false]);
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
