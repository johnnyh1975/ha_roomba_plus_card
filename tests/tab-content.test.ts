// @vitest-environment happy-dom
/**
 * R1 — renderTabContent dispatch tests.
 *
 * Verifies each tab id routes to the right zone composition, without
 * re-testing the zones themselves (they have their own suites). Assertions key
 * on distinguishing markers: which injected strings appear, and tab-specific
 * structure.
 */
import { describe, it, expect } from 'vitest';
import { renderTabContent, TabContentContext } from '../src/tab-content';
import { makeHass, fullCaps, baseConfig, st } from './helpers';
import { toHtml } from './lit-string';

const n = 'roomba';

function ctx(overrides: Partial<TabContentContext> = {}): TabContentContext {
  return {
    hass: makeHass({ 'vacuum.roomba': st('docked') }),
    config: { ...baseConfig },
    caps: fullCaps,
    robotName: n,
    isMetric: false,
    missionData: null, historyLoading: false, historyError: null,
    openDay: null, dayMissions: null, openDaySummary: null,
    openExplain: null, openReplay: null, openMissionMap: null,
    lifetimeExpanded: false, historyTab: 'calendar', hazards: [],
    mapOrder: new Map<string, number>(), hiddenMapLayers: new Set(),
    openPopover: null, resetting: null, resetError: null,
    legendShown: false, healthDetailsExpanded: false, openMaintPopover: null, navDetailsExpanded: false,
    settingsPanelOpen: false,
    alertZoneHtml: '<!--ALERT-ZONE-->',
    ...overrides,
  };
}

/** v3.2 (R6): the Map tab is a lit template; its markup for the tests. */
const mapHtml = (c: TabContentContext): string => {
  const r = renderTabContent('map', c);
  return typeof r === 'string' ? r : toHtml(r);
};

describe('renderTabContent — dispatch', () => {
  it('returns empty string for null tab', () => {
    expect(renderTabContent(null, ctx())).toBe('');
  });

  it('returns empty string for an unknown tab', () => {
    expect(renderTabContent('nope' as any, ctx())).toBe('');
  });

  it('health tab includes the injected alert zone', () => {
    const r = renderTabContent('health', ctx({ alertZoneHtml: '<div id="ALERT-ZONE"></div>' }));
    expect(typeof r === 'string' ? r : toHtml(r)).toContain('id="ALERT-ZONE"');
  });

  it('v3.3: the Care tab says how to get the maintenance status when there is none', () => {
    const r = renderTabContent('health', ctx());
    expect(toHtml(r as never)).toContain('rpc-care-missing');
  });

  it('v3.3: the Care tab lists what is due, from the maintenance status', () => {
    const r = renderTabContent('health', ctx({ care: { armed: null, pending: () => false, items: [
      { id: 'replace.filter', action: 'replace', part: 'filter', level: 'overdue', used: 1.1, remaining: 0, unit: 'hours',
        due: '2026-11-20T08:00:00+00:00', interval: 52, interval_unit: 'hours', last_done: null, wear_rate: null, part_id: null,
        guide_url: null, help_url: null, done: 'local', snoozed_until: null, error: null, reason: null },
    ] } }));
    const out = toHtml(r as never);
    expect(out).toContain('rpc-care-todo');
    expect(out).toContain('Replace filter');
    expect(out).not.toContain('rpc-care-missing');
  });

  it('#70: care_time_unit: days reaches the Care tab', () => {
    const filter = { id: 'replace.filter', action: 'replace' as const, part: 'filter', level: 'ok' as const, used: 0.5, remaining: 86, unit: 'hours',
      due: null, interval: 172, interval_unit: 'hours', last_done: null, wear_rate: 2.3, part_id: null,
      guide_url: null, help_url: null, done: 'local', snoozed_until: null, error: null, reason: null };
    const care = { armed: null, pending: () => false, items: [filter] };
    expect(toHtml(renderTabContent('health', ctx({ care, config: { ...baseConfig, care_time_unit: 'days' } })) as never)).toContain('37 days left');
    expect(toHtml(renderTabContent('health', ctx({ care })) as never)).toContain('86 h left');
  });

  it('v3.3: the ⚙ tab has no Developer Tools maintenance rows any more', () => {
    const html = renderTabContent('settings', ctx()) as string;
    expect(html).not.toContain('roomba_plus.reset_');
  });

  // v3.4 (Z8): the schedule moved to the Plan tab; ⚙ keeps the settings.
  it('settings tab no longer carries the schedule', () => {
    const html = String(renderTabContent('settings', ctx()));
    expect(html).not.toContain('rpc-zone4');
    expect(html).not.toContain('rpc-settings-divider');
  });

  it('map and history tabs do not leak the alert zone', () => {
    expect(mapHtml(ctx())).not.toContain('<!--ALERT-ZONE-->');
    expect(renderTabContent('history', ctx())).not.toContain('<!--ALERT-ZONE-->');
  });

  it('map tab produces content (coverage context)', () => {
    const html = mapHtml(ctx());
    expect(html.length).toBeGreaterThan(0);
  });
});

describe('renderTabContent — companion vs standalone history', () => {
  // Provide a zone select entity so the standalone room selector actually
  // renders (it returns '' without one, regardless of caps).
  const withZoneSelect = () => makeHass({
    'vacuum.roomba': st('docked'),
    'select.roomba_smart_zone_select': { ...st('Kitchen'), attributes: { options: ['Kitchen', 'Hall'] } },
  });

  // v3.2 (R1): choosing rooms and favourites moved into the clean dialog;
  // the ⚙ tab keeps settings only.
  it('the settings tab carries no room selector and no favourites', () => {
    const hass = withZoneSelect();
    hass.states['button.roomba_fav_a'] = { ...st('idle'), entity_id: 'button.roomba_fav_a', attributes: { friendly_name: 'Alpha' } };
    const html = renderTabContent('settings', ctx({ hass, config: { ...baseConfig, mode: 'standalone' } }));
    expect(html).not.toContain('data-room=');
    expect(html).not.toContain('clean-selected');
    expect(html).not.toContain('data-fav-entity');
  });
});

// ── v3.0 C — Map tab routing ─────────────────────────────────────────────
import { classicI7 } from './fixtures/robots';
describe('renderTabContent — v3.0 map routing', () => {
  const cal = [
    { vacuum: { x: 0, y: 0 }, map: { x: 0, y: 600 } },
    { vacuum: { x: 1000, y: 0 }, map: { x: 600, y: 600 } },
    { vacuum: { x: 1000, y: 1000 }, map: { x: 600, y: 0 } },
  ];
  const hass = classicI7([['image.i7_rooms_map', 'rooms_map', 'idle', {
    entity_picture: '/rooms', calibration_points: cal, alignment_pending: false,
    rooms: { Kitchen: { outline: [[0, 0], [1000, 0], [1000, 1000]], name: 'Kitchen', x: 600, y: 300 } } }]]);
  it('rooms map present → map zone', () => {
    const html = mapHtml(ctx({ hass, robotName: 'i7', caps: { ...fullCaps, hasRoomsMap: true } }));
    expect(html).toContain('rpc-map-zone');
  });
  it('no rooms map → the coverage view as before', () => {
    const html = mapHtml(ctx({ hass, robotName: 'i7', caps: { ...fullCaps, hasRoomsMap: false } }));
    expect(html).not.toContain('rpc-map-zone');
  });
});

describe('renderTabContent — v3.0 bug hunt 2', () => {
  const cal = [
    { vacuum: { x: 0, y: 0 }, map: { x: 0, y: 600 } },
    { vacuum: { x: 1000, y: 0 }, map: { x: 600, y: 600 } },
    { vacuum: { x: 1000, y: 1000 }, map: { x: 600, y: 0 } },
  ];
  const mk = (aligned: boolean) => classicI7([
    ['image.i7_rooms_map', 'rooms_map', 'idle', {
      entity_picture: '/rooms', calibration_points: cal, alignment_pending: !aligned,
      rooms: { Kitchen: { outline: [[0, 0], [1000, 0], [1000, 1000]], name: 'Kitchen', x: 600, y: 300 } } }],
    ['image.i7_coverage_map', 'coverage_map', 'idle', { entity_picture: '/cov.png' }],
  ]);
  const caps = { ...fullCaps, hasRoomsMap: true, hasCoverageImage: true };
  it('Classic not yet aligned: rooms map AND the coverage view (no loss vs 2.5)', () => {
    const html = mapHtml(ctx({ hass: mk(false), robotName: 'i7', caps }));
    expect(html).toContain('rpc-map-zone');
    expect(html).toContain('/cov.png');
  });
  it('aligned: rooms map only (coverage is a layer on it)', () => {
    const html = mapHtml(ctx({ hass: mk(true), robotName: 'i7', caps }));
    expect(html).toContain('rpc-map-zone');
    expect(html).not.toContain('rpc-zone6');
  });
  it('map column of a wide card: no day popover (the History panel has it)', () => {
    const hass = classicI7([['image.i7_coverage_map', 'coverage_map', 'idle', { entity_picture: '/cov.png' }]]);
    const base = { hass, robotName: 'i7', caps: { ...fullCaps, hasRoomsMap: false, hasCoverageImage: true },
      openDay: '2026-10-01', openDaySummary: { date: '2026-10-01', total: 0, completed: 0 } as never, dayMissions: [] };
    expect(mapHtml(ctx({ ...base, mapColumn: true }))).not.toContain('rpc-day');
    expect(mapHtml(ctx(base))).toContain('rpc-day'); // negative control
  });
});
