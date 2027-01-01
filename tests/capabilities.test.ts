import { describe, it, expect } from 'vitest';
import { detectCapabilities } from '../src/capabilities';
import { makeHass, st } from './helpers';

const n = 'roomba';

describe('detectCapabilities()', () => {
  it('hasArea false when sensor absent', () =>
    expect(detectCapabilities(makeHass(), n).hasArea).toBe(false));

  it('hasArea true when sensor present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_area_cleaned_today`]: st('42') }), n).hasArea).toBe(true));

  it('isMop = false when only brush present', () => {
    const hass = makeHass({ [`sensor.${n}_brush_remaining_hours`]: st('80', { threshold_hours: 100 }) });
    expect(detectCapabilities(hass, n).isMop).toBe(false);
  });

  it('isMop = true when pad present and no brush', () => {
    const hass = makeHass({ [`sensor.${n}_mop_pad`]: st('Wet (reusable)') });
    const caps = detectCapabilities(hass, n);
    expect(caps.isMop).toBe(true);
  });

  // Roomba+ creates the main brush's sensor on a Braava too; the side
  // brush's only on a robot with brushes.
  it('isMop with a pad: a Braava, also with the main brush\'s sensor; not a Combo', () => {
    const braava = {
      [`sensor.${n}_mop_pad`]:              st('Wet (reusable)'),
      [`sensor.${n}_brush_remaining_hours`]: st('80', { threshold_hours: 100 }),
    };
    expect(detectCapabilities(makeHass(braava), n).isMop).toBe(true);
    expect(detectCapabilities(makeHass({ ...braava, [`sensor.${n}_part_edge_brush`]: st('90') }), n).isMop).toBe(false);
  });

  // v2.5.0 F3 — the normal cloud setup: one select per map, active one used.
  it('hasSmartZones true from the active map\'s select.*_cloud_zone_{pmap_id}', () => {
    const caps = detectCapabilities(makeHass({
      [`select.${n}_cloud_zone_pmapa`]: st('Kitchen', { options: ['Kitchen'], is_active_map: true }),
    }), n);
    expect(caps.hasSmartZones).toBe(true);
  });

  it('hasSmartZones false when the only cloud_zone select is for an inactive map', () =>
    expect(detectCapabilities(makeHass({
      [`select.${n}_cloud_zone_pmapb`]: st('Attic', { options: ['Attic'], is_active_map: false }),
    }), n).hasSmartZones).toBe(false));

  it('hasMissionActive true from binary_sensor', () =>
    expect(detectCapabilities(makeHass({ [`binary_sensor.${n}_mission_active`]: st('on') }), n).hasMissionActive).toBe(true));

});

// ── hasCoverageImage (v2.2+ Tier 1) ──────────────────────────────────────────
describe('detectCapabilities() — hasCoverageImage', () => {
  it('hasCoverageImage false when image entity absent', () =>
    expect(detectCapabilities(makeHass(), n).hasCoverageImage).toBe(false));

  it('hasCoverageImage true when image.*_coverage_map entity present', () =>
    expect(detectCapabilities(
      makeHass({ [`image.${n}_coverage_map`]: st('idle') }), n
    ).hasCoverageImage).toBe(true));
});

// ── v1.6: hasCleanedRooms ─────────────────────────────────────────────────────
describe('detectCapabilities() — hasCleanedRooms (v1.6)', () => {
  it('hasCleanedRooms false when vacuum entity absent', () => {
    const caps = detectCapabilities(makeHass(), n);
    expect(caps.hasCleanedRooms).toBe(false);
  });

  it('hasCleanedRooms false when last_cleaned_rooms attribute absent', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked') });
    expect(detectCapabilities(hass, n).hasCleanedRooms).toBe(false);
  });

  it('hasCleanedRooms false when last_cleaned_rooms is empty array', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked', { last_cleaned_rooms: [] }) });
    expect(detectCapabilities(hass, n).hasCleanedRooms).toBe(false);
  });

  it('hasCleanedRooms true when last_cleaned_rooms has entries', () => {
    const hass = makeHass({ [`vacuum.${n}`]: st('docked', { last_cleaned_rooms: ['Kitchen', 'Hallway'] }) });
    expect(detectCapabilities(hass, n).hasCleanedRooms).toBe(true);
  });
});

// ── v1.6: hasDemandBlocked, hasEnergyConsumption, hasOptimalWindow ────────────
describe('detectCapabilities() — v1.6 entity flags', () => {
  it('hasDemandBlocked false when entity absent', () => {
    expect(detectCapabilities(makeHass(), n).hasDemandBlocked).toBe(false);
  });

  it('hasDemandBlocked true when entity present', () => {
    const hass = makeHass({ [`binary_sensor.${n}_demand_clean_blocked`]: st('off') });
    expect(detectCapabilities(hass, n).hasDemandBlocked).toBe(true);
  });

  it('hasEnergyConsumption true when entity present', () => {
    const hass = makeHass({ [`sensor.${n}_total_energy_consumed`]: st('42.3') });
    expect(detectCapabilities(hass, n).hasEnergyConsumption).toBe(true);
  });

  it('hasOptimalWindow false when entity absent', () => {
    expect(detectCapabilities(makeHass(), n).hasOptimalWindow).toBe(false);
  });

  it('hasOptimalWindow true when entity present', () => {
    const hass = makeHass({ [`sensor.${n}_optimal_clean_window`]: st('2026-06-12T10:30:00Z') });
    expect(detectCapabilities(hass, n).hasOptimalWindow).toBe(true);
  });

  // A1 (v2.1.0) — navigation health detail
  it('hasNavStats false when no detail nav sensors present', () =>
    expect(detectCapabilities(makeHass(), n).hasNavStats).toBe(false));

  it('hasNavStats false when only nav_quality present (used for alert, not the detail)', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_nav_quality`]: st('85') }), n).hasNavStats).toBe(false));

  it('hasNavStats true when nav_panics present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_nav_panics`]: st('3') }), n).hasNavStats).toBe(true));

  it('hasNavStats true when nav_landmark_quality present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_nav_landmark_quality`]: st('72') }), n).hasNavStats).toBe(true));

  // v2.3.0 — Rooms-Overdue widget
  it('hasRoomsOverdue false when sensor absent', () =>
    expect(detectCapabilities(makeHass(), n).hasRoomsOverdue).toBe(false));

  it('hasRoomsOverdue true when sensor present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_rooms_overdue`]: st('2') }), n).hasRoomsOverdue).toBe(true));

  // v2.4.0 ROOM-ACCESS
  it('hasRoomAccess false when sensor absent', () =>
    expect(detectCapabilities(makeHass(), n).hasRoomAccess).toBe(false));

  it('hasRoomAccess true when sensor present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_room_accessibility_scores`]: st('2') }), n).hasRoomAccess).toBe(true));
});

describe('detectCapabilities() — v2.3.0 CORRECTION: hasAlignment reads image.*_map', () => {
  it('false when image.*_map is absent entirely', () =>
    expect(detectCapabilities(makeHass(), n).hasAlignment).toBe(false));

  it('false when image.*_map exists but has no rooms attribute', () =>
    expect(detectCapabilities(makeHass({ [`image.${n}_map`]: st('idle', {}) }), n).hasAlignment).toBe(false));

  it('false when rooms is an empty object', () =>
    expect(detectCapabilities(makeHass({ [`image.${n}_map`]: st('idle', { rooms: {} }) }), n).hasAlignment).toBe(false));

  it('true when image.*_map has a non-empty rooms dict', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_map`]: st('idle', { rooms: { Kitchen: { outline: [[0, 0]], name: 'Kitchen', room_id: 'kitchen', icon: '', x: 0, y: 0 } } }),
    }), n).hasAlignment).toBe(true));

  it('regression guard: rooms on image.*_coverage_map does NOT set hasAlignment (that entity never carries rooms in production)', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_coverage_map`]: st('idle', { rooms: { Kitchen: { outline: [[0, 0]], name: 'Kitchen', room_id: 'kitchen', icon: '', x: 0, y: 0 } } }),
    }), n).hasAlignment).toBe(false));
});

describe('detectCapabilities() — v2.3.0 ZONE-OVERLAY / F24', () => {
  it('hasZoneOverlays false when image.*_map has no zones', () =>
    expect(detectCapabilities(makeHass({ [`image.${n}_map`]: st('idle', {}) }), n).hasZoneOverlays).toBe(false));

  it('hasZoneOverlays true when zones is a non-empty array', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_map`]: st('idle', { zones: [{ type: 'observed', x: 100, y: 200 }] }),
    }), n).hasZoneOverlays).toBe(true));

  it('hasDoorMarkers true when door_markers is a non-empty array', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_map`]: st('idle', { door_markers: [{ id: 'dm_1', cx: 0, cy: 0, label: 'Door', mission_count: 3 }] }),
    }), n).hasDoorMarkers).toBe(true));

  it('hasFurnitureShadows true when furniture_candidates is a non-empty array', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_map`]: st('idle', { furniture_candidates: [{ x_mm: 100, y_mm: 200 }] }),
    }), n).hasFurnitureShadows).toBe(true));

  it('all three false when image.*_map is absent entirely', () => {
    const caps = detectCapabilities(makeHass(), n);
    expect(caps.hasZoneOverlays).toBe(false);
    expect(caps.hasDoorMarkers).toBe(false);
    expect(caps.hasFurnitureShadows).toBe(false);
  });
});

describe('detectCapabilities() — v2.3.0 dirt/sensor correlation', () => {
  it('hasDirtCorrelation false when sensor absent', () =>
    expect(detectCapabilities(makeHass(), n).hasDirtCorrelation).toBe(false));

  it('hasDirtCorrelation true when sensor present', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_dirt_weather_correlation`]: st('0.61') }), n).hasDirtCorrelation).toBe(true));
});

// ── v2.5.0 — resolved ids (entity-ids.ts) feed the capability flags ────────
describe('detectCapabilities() — v2.5.0 F4/F5/F8', () => {
  it('F4: hasPositionTracker true from device_tracker.{n} (integration naming)', () =>
    expect(detectCapabilities(makeHass({ [`device_tracker.${n}`]: st('Kitchen') }), n).hasPositionTracker).toBe(true));

  it('F4: hasPositionTracker still true for a user-renamed device_tracker.{n}_position', () =>
    expect(detectCapabilities(makeHass({ [`device_tracker.${n}_position`]: st('Kitchen') }), n).hasPositionTracker).toBe(true));

  it('F5: hasCoveragePct true from cleaning_performance.coverage_pct', () =>
    expect(detectCapabilities(makeHass({
      [`sensor.${n}_cleaning_performance`]: st('stable', { coverage_pct: 92.5 }),
    }), n).hasCoveragePct).toBe(true));

  it('F5: hasCoveragePct false from the removed recent_coverage_pct sensor alone', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_recent_coverage_pct`]: st('80') }), n).hasCoveragePct).toBe(false));

  it('F8: hasAlignment true from image.{n}_cleaning_map (schema-21 migrated install)', () =>
    expect(detectCapabilities(makeHass({
      [`image.${n}_cleaning_map`]: st('idle', { rooms: { Kitchen: { outline: [[0, 0]], name: 'Kitchen', room_id: 'kitchen', icon: '', x: 0, y: 0 } } }),
    }), n).hasAlignment).toBe(true));

});

describe('detectCapabilities() — integration 4.2.19', () => {
  it('hasRoomsOverdue true from the Prime sensor', () =>
    expect(detectCapabilities(makeHass({ [`sensor.${n}_prime_rooms_overdue`]: st('0') }), n).hasRoomsOverdue).toBe(true));
});

// ── v3.0 B5 — Prime rooms count as smart zones ───────────────────────────
import { primeCombo, classicI7 } from './fixtures/robots';
describe('detectCapabilities() — v3.0 rooms role', () => {
  it('Prime prime_zone_select → hasSmartZones', () =>
    expect(detectCapabilities(primeCombo(), 'combo').hasSmartZones).toBe(true));
  it('Classic cloud select → hasSmartZones', () =>
    expect(detectCapabilities(classicI7(), 'i7').hasSmartZones).toBe(true));
  it('negative control: a select with no options → false', () => {
    const hass = classicI7([['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', 'unknown', {
      options: [], is_active_map: true }]]);
    expect(detectCapabilities(hass, 'i7').hasSmartZones).toBe(false);
  });
});
