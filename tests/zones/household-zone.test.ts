// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import * as T from '../../src/zones/household-zone';
import { toHtml } from '../lit-string';
import { makeHass, baseConfig, st } from '../helpers';
import type { HouseholdSummary, HomeAssistant, CardConfig } from '../../src/types';

/** The view as markup; the two robots of the card are the summary's two. */
function renderHouseholdZone(hass: HomeAssistant, config: CardConfig, data: HouseholdSummary | null, isMetric: boolean, over: Partial<T.HouseholdProps> = {}): string {
  return toHtml(T.renderHouseholdZone({ hass, config, data, isMetric, loading: false,
    entries: new Map([['vacuum.roomba1', 'abc'], ['vacuum.roomba2', 'def']]), entriesKnown: true, ...over }));
}

const multiConfig = { ...baseConfig, entities: ['vacuum.roomba1', 'vacuum.roomba2'] };

const sampleData: HouseholdSummary = {
  period_days: 28,
  total: { missions: 9, completed: 8, completion_pct: 88.9, area_sqft: 2100 },
  robots: [
    { entry_id: 'abc', name: 'Downstairs', floor: 'Ground Floor', missions: 5, completed: 5, completion_pct: 100, area_sqft: 1240 },
    { entry_id: 'def', name: 'Upstairs',   floor: 'First Floor',  missions: 4, completed: 3, completion_pct: 75,  area_sqft: 860  },
  ],
  floors: [
    { label: 'Ground Floor', missions: 5, completed: 5, area_sqft: 1240 },
    { label: 'First Floor',  missions: 4, completed: 3, area_sqft: 860  },
  ],
};

describe('renderHouseholdZone() — visibility gates', () => {
  it('returns empty string when fewer than 2 robots configured', () => {
    expect(renderHouseholdZone(makeHass(), baseConfig, sampleData, false)).toBe('');
  });

  it('without the summary the robots are there, live', () => {
    const html = renderHouseholdZone(makeHass({ 'vacuum.roomba1': st('docked', { friendly_name: 'Downstairs' }) }), multiConfig, null, false);
    expect(html).toContain('Downstairs');
    expect(html).not.toContain('rpc-household-combined');
  });
});

describe('renderHouseholdZone() — content', () => {
  const html = renderHouseholdZone(makeHass({
    'vacuum.roomba1': st('docked', { friendly_name: 'Downstairs' }), 'vacuum.roomba2': st('docked', { friendly_name: 'Upstairs' }),
  }), multiConfig, sampleData, false);

  it('renders robot rows with name and completion percentage', () => {
    expect(html).toContain('Downstairs');
    expect(html).toContain('Upstairs');
    expect(html).toContain('100%');
    expect(html).toContain('75%');
  });

  it('renders mission count in robot row metadata', () => {
    expect(html).toContain('5 missions');
    expect(html).toContain('4 missions');
  });

  it('combined row always rendered when data present', () => {
    expect(html).toContain('rpc-household-combined');
    expect(html).toContain('Combined');
    expect(html).toContain('89%');   // Math.round(88.9)
  });

  it('floor section rendered when floors array has multiple entries', () => {
    expect(html).toContain('rpc-household-floors');
    expect(html).toContain('Ground Floor');
    expect(html).toContain('First Floor');
  });

  it('floor section absent when floors array has single entry', () => {
    const singleFloor: HouseholdSummary = {
      ...sampleData,
      floors: [{ label: 'Ground Floor', missions: 9, completed: 8, area_sqft: 2100 }],
    };
    const h = renderHouseholdZone(makeHass(), multiConfig, singleFloor, false);
    expect(h).not.toContain('rpc-household-floors');
  });

  it('floor section absent when floors property absent', () => {
    const noFloors: HouseholdSummary = { ...sampleData, floors: undefined };
    const h = renderHouseholdZone(makeHass(), multiConfig, noFloors, false);
    expect(h).not.toContain('rpc-household-floors');
  });

  it('area converts to m² when isMetric true', () => {
    const h = renderHouseholdZone(makeHass(), multiConfig, sampleData, true);
    expect(h).toContain('m²');
    expect(h).not.toContain('ft²');
  });

  it('completion percentage colour-coded: green ≥90, amber 70–89, red <70', () => {
    // Downstairs=100% → green, Upstairs=75% → amber
    expect(html).toContain('rpc-cov-green');
    expect(html).toContain('rpc-cov-amber');
  });
});

// v2.5.0 FLEET-1 (integration ≥ 3.4.3) — fleet-health rollup
describe('renderHouseholdZone() — v2.5.0 FLEET-1 fleet-health rollup', () => {
  it('no fleet-health line at all when fleet_health is absent (integration < 3.4.3)', () => {
    const html = renderHouseholdZone(makeHass(), multiConfig, sampleData, false);
    expect(html).not.toContain('rpc-household-fleet-health');
  });

  it('"all healthy" line, same calm-answer philosophy as Rooms-Overdue, when nothing needs attention', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      fleet_health: { robot_count: 2, robots_needing_attention: [] },
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toContain('rpc-household-fleet-ok');
    expect(html).toContain('All 2 robots healthy');
  });

  it('not "all healthy" above a robot with an error', () => {
    const data: HouseholdSummary = { ...sampleData, fleet_health: { robot_count: 2, robots_needing_attention: [] } };
    const first = multiConfig.entities![0];
    expect(renderHouseholdZone(makeHass({ [first]: st('error') }), multiConfig, data, false)).not.toContain('healthy');
  });

  it('singular "1 robot healthy" for a single-robot fleet_health count', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      fleet_health: { robot_count: 1, robots_needing_attention: [] },
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toContain('1 robot healthy');
    expect(html).not.toContain('All 1 robots healthy');
  });

  it('"N need attention" line listing names when robots_needing_attention is non-empty', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      fleet_health: { robot_count: 2, robots_needing_attention: ['Upstairs'] },
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toContain('rpc-household-fleet-warn');
    expect(html).toContain('1 of 2 need attention: Upstairs');
  });

  it('escapes robot names in the "need attention" list (defensive)', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      fleet_health: { robot_count: 1, robots_needing_attention: ['<script>alert(1)</script>'] },
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('a robot that needs attention says why in words', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      robots: [
        { ...sampleData.robots[0], maintenance_due: true, needs_attention: true },
        sampleData.robots[1],
      ],
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toContain('rpc-household-attention');
    expect(html).toMatch(/rpc-household-attention[\s\S]*?maintenance due<\/span>/);
  });

  it('the reason can be a declining health trend, or both, joined', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      robots: [
        { ...sampleData.robots[0], health_trend: 'declining', needs_attention: true },
        { ...sampleData.robots[1], maintenance_due: true, health_trend: 'declining', needs_attention: true },
      ],
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toMatch(/>health trend declining<\/span>|[^;] ?health trend declining<\/span>/);
    expect(html).toContain('maintenance due; health trend declining</span>');
  });

  it('no ⚠ badge when needs_attention is false or absent', () => {
    const html = renderHouseholdZone(makeHass(), multiConfig, sampleData, false);
    expect(html).not.toContain('rpc-household-attention');
  });

  it('shows battery retention in robot meta when present', () => {
    const data: HouseholdSummary = {
      ...sampleData,
      robots: [
        { ...sampleData.robots[0], battery_capacity_retention_pct: 87.4 },
        sampleData.robots[1],
      ],
    };
    const html = renderHouseholdZone(makeHass(), multiConfig, data, false);
    expect(html).toContain('87% battery health');
  });

  it('no battery meta text when battery_capacity_retention_pct is absent', () => {
    const html = renderHouseholdZone(makeHass(), multiConfig, sampleData, false);
    expect(html).not.toContain('battery');
  });
});

// v2.5.0 — placeholders while the summary loads
describe('renderHouseholdZone() — loading', () => {
  it('pulsing rows below the live robots, gone with the summary', () => {
    const loading = renderHouseholdZone(makeHass(), multiConfig, null, false, { loading: true });
    expect((loading.match(/rpc-household-skel-row/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(renderHouseholdZone(makeHass(), multiConfig, sampleData, false, { loading: true })).not.toContain('rpc-household-skel-row');
  });
});

// ── v3.5 (V6): what each robot does now ──────────────────────────────────
describe('renderHouseholdZone() — live rows (3.5)', () => {
  const hass = makeHass({
    'vacuum.roomba1': st('cleaning', { friendly_name: 'Ground' }),
    'sensor.roomba1_battery': st('71', { device_class: 'battery' }),
    'vacuum.roomba2': st('error', { friendly_name: 'Attic' }),
    'sensor.roomba2_last_mission_summary': st('stuck', { result: 'stuck', started_at: new Date().toISOString(), duration_min: 9 }),
  });
  const rows = (html: string) => {
    const d = document.createElement('div'); d.innerHTML = html;
    return [...d.querySelectorAll<HTMLElement>('.rpc-household-robot')];
  };
  const text = (e: Element) => e.textContent!.replace(/\s+/g, ' ');

  it('each robot is a button with its state, battery and last run', () => {
    const [a, b] = rows(renderHouseholdZone(hass, multiConfig, sampleData, false));
    expect(a.tagName).toBe('BUTTON');
    expect(a.dataset.householdRobot).toBe('vacuum.roomba1');
    expect(text(a)).toContain('Cleaning');
    expect(text(a)).toContain('71 %');
    expect(text(b)).toContain('Last run · Today');
    expect(text(b)).toContain('stuck');
  });

  it('the summary belongs to a robot by its config entry, whatever the names are', () => {
    const [a, b] = rows(renderHouseholdZone(hass, multiConfig, sampleData, false));
    expect(text(a)).toContain('100%');      // entry abc, there called "Downstairs"
    expect(text(b)).toContain('75%');
    const swapped = new Map([['vacuum.roomba1', 'def'], ['vacuum.roomba2', 'abc']]);
    expect(text(rows(renderHouseholdZone(hass, multiConfig, sampleData, false, { entries: swapped }))[0])).toContain('75%');
  });

  it('a robot of another card keeps its sums and is no button; before the entries are known it is left out', () => {
    const three = { ...sampleData, robots: [...sampleData.robots, { entry_id: 'ghi', name: 'Garage', floor: null, missions: 2, completed: 2, completion_pct: 100, area_sqft: 90 }] };
    const all = rows(renderHouseholdZone(hass, multiConfig, three, false));
    expect(all).toHaveLength(3);
    expect(all[2].tagName).toBe('DIV');
    expect(text(all[2])).toContain('Garage');
    expect(rows(renderHouseholdZone(hass, multiConfig, three, false, { entries: new Map(), entriesKnown: false }))).toHaveLength(2);
  });
});
