/**
 * A page with the built card and a hand-made Home Assistant: a Classic robot
 * on a 10 × 8 m rooms map whose picture can be turned and mirrored as the
 * integration does it (#38), described by its calibration points.
 */
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BUNDLE = join(__dirname, '..', '..', 'dist', 'roomba-plus-card.js');
/** card-mod 4.2.1 as released (MIT, see THIRD_PARTY_NOTICES), for the
 *  scenario that styles the card with it. */
const CARD_MOD = join(__dirname, 'vendor', 'card-mod.js');

export const ROOMS = {
  Living:  [[0, 0], [5500, 0], [5500, 4500], [0, 4500]],
  Kitchen: [[5500, 0], [10000, 0], [10000, 3000], [5500, 3000]],
  Bedroom: [[0, 4500], [5500, 4500], [5500, 8000], [0, 8000]],
  Office:  [[5500, 3000], [10000, 3000], [10000, 8000], [5500, 8000]],
} as const;

export type Turn = 0 | 90 | 180 | 270;

/** Robot mm → picture px for a picture turned by `turn` and maybe mirrored. */
function toPx(x: number, y: number, turn: Turn, mirror: boolean): [number, number] {
  // Upright: 500 × 400 px, 20 mm per px, y up.
  let px = x / 20, py = 400 - y / 20;
  if (mirror) px = 500 - px;
  switch (turn) {
    case 90:  return [400 - py, px];
    case 180: return [500 - px, 400 - py];
    case 270: return [py, 500 - px];
    default:  return [px, py];
  }
}

function picture(turn: Turn): { w: number; h: number; url: string } {
  const [w, h] = turn === 90 || turn === 270 ? [400, 500] : [500, 400];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#333"/></svg>`;
  return { w, h, url: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') };
}

export interface Scenario {
  turn?: Turn; mirror?: boolean; vacuum?: string; robotAt?: [number, number]; lang?: string; width?: number; areas?: boolean;
  /** A `card_mod` config: the card is then made the way a dashboard makes
   *  it — inside a `hui-card` — with card-mod loaded. */
  cardMod?: Record<string, unknown>;
  /** Theme variables on the page, as a theme sets them (`--bubble-…: …;`). */
  themeVars?: string;
  /** The card's `look` option. */
  look?: string;
  /** v3.4 b3: the integration's `/schedules` answer (Roomba+ 4.9). */
  schedules?: unknown;
  /** v3.5: a history with a stuck mission, and a second robot. */
  history?: boolean;
  /** v3.5: cleaning rooms, with Roomba+'s skip button. */
  skip?: boolean;
  /** v3.5: the last run left rooms out, and a carpet boost menu. */
  leftOut?: boolean;
  boost?: boolean;
  /** v3.5: a Prime robot. */
  prime?: boolean;
}

export async function openCard(page: Page, sc: Scenario = {}): Promise<string[]> {
  const turn = sc.turn ?? 0, mirror = !!sc.mirror;
  const pic = picture(turn);
  const cal = [[0, 0], [10000, 0], [10000, 8000]].map(([x, y]) => {
    const [px, py] = toPx(x, y, turn, mirror);
    return { vacuum: { x, y }, map: { x: px, y: py } };
  });
  const rooms = Object.fromEntries(Object.entries(ROOMS).map(([name, outline], i) => {
    const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
    return [String(i + 1), { name, outline, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }];
  }));
  const names = Object.keys(ROOMS);
  const [rx, ry] = sc.robotAt ?? [7750, 1500];
  const rows: [string, string | null, string, Record<string, unknown>][] = [
    ['vacuum.i7', null, sc.vacuum ?? 'docked', { friendly_name: 'i7', supported_features: 16383 }],
    ['sensor.i7_battery', null, '88', { device_class: 'battery', unit_of_measurement: '%' }],
    ['sensor.i7_phase', 'phase', 'charging', {}],
    ['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', names[0], { options: names, is_active_map: true,
      ...(sc.areas ? { region_areas_m2: { Living: 24.8, Kitchen: 13.5, Bedroom: 19.3, Office: 22.5 } } : {}) }],
    // The integration gives the map-frame position (map_x_mm) beside the
    // robot's own pose, whose axes are swapped (trackerMapPosition).
    ['device_tracker.i7', 'position', 'home', { map_x_mm: rx, map_y_mm: ry, x_mm: ry, y_mm: rx }],
    ['image.i7_rooms_map', 'rooms_map', 'idle', { entity_picture: pic.url, calibration_points: cal, rooms, alignment_pending: false }],
    // v3.4: a schedule, so the card has all five tabs.
    ['calendar.i7_schedule', 'schedule', 'off', {}],
    ...(sc.skip ? [
      ['sensor.i7_current_room', 'current_room', 'Kitchen', { current_room_source: 'estimate', next_room: 'Bedroom',
        room_states: [{ room: 'Living', state: 'completed' }, { room: 'Kitchen', state: 'operating' }, { room: 'Bedroom', state: 'pending' }] }],
      ['button.i7_skip_room', 'skip_room', 'unknown', {}],
    ] as [string, string | null, string, Record<string, unknown>][] : []),
    ...(sc.leftOut ? [['sensor.i7_last_mission_summary', 'last_mission_summary', 'completed', { result: 'completed', started_at: new Date(Date.now() - 3600e3).toISOString(),
      duration_min: 40, area_sqft: 400, mission_id: 'c_1', rooms_to_retry: ['Bedroom', 'Office with the long name'], cleaned_rooms: ['Kitchen', 'Living'], cleaned_rooms_source: 'timeline' }]] as [string, string | null, string, Record<string, unknown>][] : []),
    ...(sc.boost ? [['select.i7_carpet_boost_select', 'carpet_boost_select', 'Auto', { options: ['Auto', 'Eco', 'Performance'] }]] as [string, string | null, string, Record<string, unknown>][] : []),
    ...(sc.prime ? [
      ['binary_sensor.i7_prime_start_blocked', 'prime_start_blocked', 'off', {}],
      ['switch.i7_prime_quiet_hours_active', 'prime_quiet_hours_active', 'unknown', {}],
    ] as [string, string | null, string, Record<string, unknown>][] : []),
    ...(sc.history ? [['vacuum.upstairs_bedroom', null, 'docked', { friendly_name: 'Upstairs bedroom' }]] as [string, string | null, string, Record<string, unknown>][] : []),
  ];
  // Yesterday, in the harness's time zone, whatever the hour.
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() - 86400e3));
  const history = !sc.history ? null : {
    days: [{ date: yesterday, total: 1, completed: 0, stuck: 1, area_sqft: 300, result: 'stuck' }],
    records: [{ id: 'c_1', n_mssn: 9, started_at: `${yesterday}T11:00:00+00:00`, ended_at: null, duration_min: 31, area_sqft: 300, result: 'stuck', initiator: 'schedule',
      zones: [], recharges: 2, evacuations: 3, error_code: 17, wifi_signal: [0, 1, 4, 6, 2], alignment_confidence: 0.7, source: 'cloud',
      room_coverage: { 'Living room with the long name': 0.55, Kitchen: 0.9 } }],
  };
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(`<!doctype html><html lang="${sc.lang ?? 'en'}"><head><meta charset="utf-8"><style>
    html { --primary-color:#03a9f4; --primary-text-color:#212121; --secondary-text-color:#727272; --card-background-color:#fff; --text-primary-color:#fff; ${sc.themeVars ?? ''} }
    body { margin:0; padding:16px; font-family: sans-serif } #host { width: ${sc.width ?? 400}px }</style></head><body><div id="host"></div></body></html>`);
  if (sc.cardMod) {
    await page.addScriptTag({ content: readFileSync(CARD_MOD, 'utf-8') });
    // What card-mod waits for before it styles anything: the
    // home-assistant element with a hass that has themes and a connection.
    await page.evaluate(() => {
      customElements.define('home-assistant', class extends HTMLElement {});
      const base = document.createElement('home-assistant') as HTMLElement & { hass?: unknown };
      base.hass = {
        themes: { themes: {}, theme: 'default' }, user: { name: 'test' },
        connection: { subscribeEvents: async () => () => undefined, subscribeMessage: async () => () => undefined },
      };
      document.body.appendChild(base);
    });
    // The part of Home Assistant's hui-card card-mod hooks into: it makes
    // the card element in `_loadElement` and keeps it in `_element`.
    await page.evaluate(() => customElements.define('hui-card', class extends HTMLElement {
      _element?: HTMLElement;
      _loadElement(config: { type: string }) {
        const el = document.createElement(config.type.replace(/^custom:/, '')) as HTMLElement & { setConfig(c: unknown): void };
        el.setConfig(config);
        this._element = el;
        this.appendChild(el);
      }
    }));
  }
  await page.addScriptTag({ content: readFileSync(BUNDLE, 'utf-8'), type: 'module' });
  await page.waitForFunction(() => !!customElements.get('roomba-plus-card'));
  await page.evaluate(({ rows, lang, cardMod, look, schedules, history, version }) => {
    const states: Record<string, unknown> = {}, entities: Record<string, unknown> = {};
    for (const [id, tk, state, attributes] of rows) {
      states[id] = { entity_id: id, state, attributes, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
      entities[id] = { entity_id: id, device_id: 'd1', platform: 'roomba_plus', translation_key: tk };
    }
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    const hass = {
      language: lang, states, entities, devices: { d1: { id: 'd1', name: 'i7' } },
      config: { unit_system: { length: 'km' }, version: '2026.11.0', time_zone: 'Europe/Berlin' },
      callService: async (...a: unknown[]) => { ((window as any).__calls ??= []).push(a); },
      callWS: async (m: { type: string }) => (m.type === 'manifest/get' ? { version } : { config_entry_id: 'e1' }),
      fetchWithAuth: async (url: string) => (schedules && url.includes('/schedules') ? json(schedules)
        : history && url.includes('format=summary') ? json(history.days) : history && url.includes('format=records') ? json(history.records) : json([])),
    };
    const config = { type: 'custom:roomba-plus-card', entity: 'vacuum.i7', default_tab: 'map', ...(cardMod ? { card_mod: cardMod } : {}), ...(look ? { look } : {}),
      ...(history ? { entities: ['vacuum.i7', 'vacuum.upstairs_bedroom'] } : {}) };
    let el: any;
    if (cardMod) {
      const wrapper = document.createElement('hui-card') as any;
      document.getElementById('host')!.appendChild(wrapper);
      wrapper._loadElement(config);
      el = wrapper._element;
    } else {
      el = document.createElement('roomba-plus-card');
      document.getElementById('host')!.appendChild(el);
      el.setConfig(config);
    }
    el.hass = hass;
    (window as any).__hass = hass;
  }, { rows, lang: sc.lang ?? 'en', cardMod: sc.cardMod, look: sc.look, schedules: sc.schedules ?? null, history, version: sc.skip ? '4.9.1b7' : '4.6.13' });
  await page.locator('roomba-plus-card .rpc-room-label').first().waitFor();
  return errors;
}

/** Centre of an element's box. */
export async function centre(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
