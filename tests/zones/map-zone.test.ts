// @vitest-environment happy-dom
/** v3.0 C — map-zone.ts: the Map tab on image.*_rooms_map. */
import { describe, it, expect } from 'vitest';
import { nothing, render } from 'lit-html';
import {
  renderMapZone as renderMapTemplate, roomsMapUsable, contentBoxPx, toBoxPct, frameStyles, coverageLayerMatrix, trackerOwnPose, MapLayer,
} from '../../src/zones/map-zone';
import { buildCalibrationTransform, applyAffine } from '../../src/calibration';
import { classicI7, primeCombo } from '../fixtures/robots';
import { baseConfig, defaultCaps, escapeRegExp } from '../helpers';
import type { HazardRecord } from '../../src/types';
import { toHtml } from '../lit-string';
import { COVERAGE_LEGEND_HIGH, COVERAGE_LEGEND_LOW } from '../../src/heatmap';

/** v3.2 (R6): the zone is a lit template; the tests read its markup. */
const renderMapZone = (...a: Parameters<typeof renderMapTemplate>): string => {
  const r = renderMapTemplate(...a);
  return r === nothing ? '' : toHtml(r);
};

// The integration's own rooms-map render (image.py _render_rooms_png):
// square 600 px, one scale from the larger span, y flipped.
function integrationCal(polys: [number, number][][]) {
  const xs = polys.flat().map(p => p[0]), ys = polys.flat().map(p => p[1]);
  const xMin = Math.min(...xs), xMax = Math.max(...xs), yMin = Math.min(...ys), yMax = Math.max(...ys);
  const scale = 600 / Math.max(xMax - xMin, yMax - yMin, 1);
  const toPx = (x: number, y: number) => ({ x: (x - xMin) * scale, y: 600 - (y - yMin) * scale });
  const anchors: [number, number][] = [[xMin, yMin], [xMax, yMin], [xMax, yMax]];
  return {
    toPx,
    points: anchors.map(([x, y]) => ({ vacuum: { x, y }, map: toPx(x, y) })),
  };
}

// A long, narrow home: 8 m × 3 m, two rooms, pose mm.
const KITCHEN: [number, number][] = [[0, 0], [4000, 0], [4000, 3000], [0, 3000]];
const HALL: [number, number][] = [[4000, 0], [8000, 0], [8000, 3000], [4000, 3000]];
const CAL = integrationCal([KITCHEN, HALL]);

const roomsAttrs = (aligned: boolean, extra: Record<string, unknown> = {}) => ({
  entity_picture: '/api/image_proxy/image.i7_rooms_map?token=x',
  alignment_pending: !aligned,
  calibration_points: CAL.points,
  rooms: {
    Kitchen: { outline: KITCHEN, name: 'Kitchen', room_id: 'kitchen', icon: 'mdi:fridge', x: 2000, y: 1500 },
    Hall: { outline: HALL, name: 'Hall', room_id: 'hall', icon: 'mdi:door', x: 6000, y: 1500 },
  },
  ...extra,
});

const classicMap = (aligned = true, extra: Record<string, unknown> = {}, rows: Parameters<typeof classicI7>[0] = []) =>
  classicI7([
    ['image.i7_rooms_map', 'rooms_map', 'idle', roomsAttrs(aligned, extra)],
    ['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Hall', 'Rug zone'], is_active_map: true,
      region_icons: { Kitchen: 'mdi:fridge', Hall: 'mdi:door' },
    }],
    ...rows,
  ]);

// Where the card puts a map point: % of the rendered box (12 px margin).
const CALT = buildCalibrationTransform(CAL.points)!;
const BOX = contentBoxPx(CALT, [{ outline: KITCHEN }, { outline: HALL }])!;
const at = (x: number, y: number) => {
  const p = toBoxPct(CALT, BOX, x, y);
  return escapeRegExp(`left:${p.x.toFixed(2)}%;top:${p.y.toFixed(2)}%`);
};

const caps = { ...defaultCaps, hasSmartZones: true, hasRoomsMap: true };
const state = (o: Partial<{ mapOrder: Map<string, number>; hazards: HazardRecord[]; hiddenLayers: Set<MapLayer>; widthPx: number }> = {}) => ({
  mapOrder: new Map<string, number>(), hazards: [] as HazardRecord[], hiddenLayers: new Set<MapLayer>(), ...o,
});

describe('geometry', () => {
  const cal = buildCalibrationTransform(CAL.points)!;
  const box = contentBoxPx(cal, [{ outline: KITCHEN }, { outline: HALL }], 0)!;

  it('content box is the rooms\' extent on the canvas (wide home → wide box)', () => {
    expect(box.x0).toBeCloseTo(0); expect(box.w).toBeCloseTo(600);
    expect(box.y0).toBeCloseTo(375); expect(box.h).toBeCloseTo(225);
  });
  it('corners map to the box corners (y flipped like the renderer)', () => {
    const tl = toBoxPct(cal, box, 0, 3000), br = toBoxPct(cal, box, 8000, 0);
    expect(tl.x).toBeCloseTo(0); expect(tl.y).toBeCloseTo(0);
    expect(br.x).toBeCloseTo(100); expect(br.y).toBeCloseTo(100);
  });
  it('frame styles: aspect of the box, picture shifted up by the cropped band', () => {
    const f = frameStyles(box);
    expect(f.wrap).toContain('aspect-ratio:2.6667');
    expect(f.img).toContain('top:-166.667%');
    expect(f.img).toContain('height:266.667%');
  });
  it('the margin is clamped to the canvas', () => {
    const b = contentBoxPx(cal, [{ outline: KITCHEN }, { outline: HALL }], 12)!;
    expect(b.x0).toBe(0); expect(b.x0 + b.w).toBe(600);
  });

  // The coverage heatmap's own frame (GridStore.render_heatmap): square of
  // side totalMm, top-left at (x_min − ½cell, y_max + ½cell).
  it('coverage layer: a pose point lands on the same spot in both pictures', () => {
    const cov = { x_min_mm: 100, x_max_mm: 7900, y_min_mm: 100, y_max_mm: 2900, cell_size_mm: 200 };
    const m = coverageLayerMatrix(cal, box, cov)!;
    const total = Math.max(7800, 2800) + 200;
    for (const [x, y] of [[3000, 1000], [7900, 2900], [100, 100]]) {
      const inSquare = { x: (x - 100 + 100) / total, y: (2900 - y + 100) / total };
      const onMap = toBoxPct(cal, box, x, y);
      const got = applyAffine(m, inSquare.x, inSquare.y);
      expect(got.x).toBeCloseTo(onMap.x, 6);
      expect(got.y).toBeCloseTo(onMap.y, 6);
    }
  });
  it('coverage layer: no cell size → none', () =>
    expect(coverageLayerMatrix(cal, box, { x_min_mm: 0, x_max_mm: 1, y_min_mm: 0, y_max_mm: 1 })).toBeNull());
});

// ── v3.0.2 #38 (@ojschumann): mirrored and turned pictures ──────────────
// The integration's own conversions, written out from its code:
//   map_renderer.mm_to_view: mirror (x, y) → (−x, y), then turn_view
//   (k=1: (v, −u), k=2: (−u, −v), k=3: (−v, u)); pixel = (cx + u/s, cy − v/s).
//   umf_aligner.calibration_points: anchors (minX,minY), (maxX,minY), (maxX,maxY).
//   grid_store.render_extent_mm / render_heatmap: cell centre's position is
//   the cell box's top-left corner, x from the right edge when mirrored, the
//   cell box turned on the canvas: (px, py) → (size − py − cell, px).
function viewOf(x: number, y: number, mirror: boolean, turns: number): [number, number] {
  let u = mirror ? -x : x, v = y;
  for (let i = 0; i < turns; i++) [u, v] = [v, -u];
  return [u, v];
}
function roomsCalFor(mirror: boolean, turns: number) {
  const toPx = (x: number, y: number) => { const [u, v] = viewOf(x, y, mirror, turns); return { x: 300 + u / 15, y: 300 - v / 15 }; };
  const anchors: [number, number][] = [[0, 0], [8000, 0], [8000, 3000]];
  return anchors.map(([x, y]) => ({ vacuum: { x, y }, map: toPx(x, y) }));
}
const CELL = 200;
const CENTRES: [number, number][] = [[100, 100], [7900, 100], [100, 2900], [4100, 1500], [7900, 2900]];
function coverageFor(mirror: boolean, turns: number) {
  const xs = CENTRES.map(c => c[0]), ys = CENTRES.map(c => c[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
  const side = Math.max(bx1 - bx0, by1 - by0) + CELL;
  const xLo = mirror ? bx1 - side : bx0, xHi = mirror ? bx1 : bx0 + side;
  const size = 400, scale = size / side, cellPx = CELL * scale;
  // Where the integration draws the cell whose centre is (x, y): the centre
  // of its box, as a fraction of the picture.
  const drawnAt = (x: number, y: number) => {
    let px = mirror ? (xHi - x) * scale : (x - xLo) * scale;
    let py = (by1 - y) * scale;
    for (let i = 0; i < turns; i++) [px, py] = [size - py - cellPx, px];
    return { x: (px + cellPx / 2) / size, y: (py + cellPx / 2) / size };
  };
  return {
    attrs: {
      entity_picture: '/cov', cell_size_mm: CELL, x_min_mm: bx0, x_max_mm: bx1, y_min_mm: by0, y_max_mm: by1,
      render_extent_mm: { x_min: xLo, x_max: xHi, y_min: by1 - side, y_max: by1, size_px: size, mirror_x: mirror, quarter_turns: turns },
    },
    drawnAt,
  };
}

describe('#38 — mirrored and turned maps (integration ≥ 4.3.2)', () => {
  for (const mirror of [false, true]) for (const turns of [0, 1, 2, 3]) {
    const label = `mirror=${mirror}, ${turns * 90}°`;
    const cal = buildCalibrationTransform(roomsCalFor(mirror, turns))!;
    const box = contentBoxPx(cal, [{ outline: KITCHEN }, { outline: HALL }], 0)!;
    it(`${label}: room corners land where the integration draws them`, () => {
      const pts = roomsCalFor(mirror, turns);
      expect(box).not.toBeNull();
      // A point that is no anchor: the middle of the hall's top edge.
      const [u, v] = viewOf(6000, 3000, mirror, turns);
      const want = { x: 300 + u / 15, y: 300 - v / 15 };
      const got = cal.toPx(6000, 3000);
      expect(got.x).toBeCloseTo(want.x, 6); expect(got.y).toBeCloseTo(want.y, 6);
      expect(pts.length).toBe(3);
    });
    it(`${label}: every grid cell of the heatmap lies on its spot of the rooms map`, () => {
      const cov = coverageFor(mirror, turns);
      const m = coverageLayerMatrix(cal, box, cov.attrs)!;
      for (const [x, y] of CENTRES) {
        const d = cov.drawnAt(x, y);
        const got = applyAffine(m, d.x, d.y);
        const want = toBoxPct(cal, box, x, y);
        expect(got.x).toBeCloseTo(want.x, 6);
        expect(got.y).toBeCloseTo(want.y, 6);
      }
    });
  }
});

describe('#38 — positions the robot was asked for (trackerOwnPose)', () => {
  it('own pose: yes; asked for (position_source request): no; no x_mm: no', () => {
    expect(trackerOwnPose({ x_mm: 1, y_mm: 2, map_x_mm: 2, map_y_mm: 1 })).toBe(true);
    expect(trackerOwnPose({ x_mm: 1, y_mm: 2, map_x_mm: 2, map_y_mm: 1, position_source: 'request' })).toBe(false);
    expect(trackerOwnPose({})).toBe(false);
    expect(trackerOwnPose(undefined)).toBe(false);
  });
  const cov = ['image.i7_coverage_map', 'coverage_map', 'idle', {
    entity_picture: '/cov', x_min_mm: 100, x_max_mm: 7900, y_min_mm: 100, y_max_mm: 2900, cell_size_mm: 200 }] as const;
  it('@ojschumann (i8+, asked for its position): neither the robot nor the heatmap on the rooms map', () => {
    const hass = classicMap(true, {}, [[...cov], ['device_tracker.i7', 'position', 'Cleaning',
      { x_mm: 1500, y_mm: 6000, map_x_mm: 6000, map_y_mm: 1500, position_source: 'request' }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).not.toContain('rpc-map-robot');
    expect(html).not.toContain('rpc-map-coverage');
    expect(html).not.toContain('data-map-layer="coverage"');
    expect(html).toContain('data-room-poly="Kitchen"');
  });
  it('no tracker entity (disabled): the heatmap stays, as up to 3.0.1', () => {
    const hass = classicMap(true, {}, [[...cov]]);
    delete hass.states['device_tracker.i7'];
    if (hass.entities) delete (hass.entities as Record<string, unknown>)['device_tracker.i7'];
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).toContain('rpc-map-coverage');
    expect(html).not.toContain('rpc-map-robot');
  });
  it('v3.2.1: the legend dots are the heatmap\'s own colours, the same as in the coverage view', () => {
    const hass = classicMap(true, {}, [[...cov], ['device_tracker.i7', 'position', 'Cleaning',
      { x_mm: 1500, y_mm: 6000, map_x_mm: 6000, map_y_mm: 1500 }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).toContain('rpc-map-coverage');
    expect(html).toContain(`color:${COVERAGE_LEGEND_HIGH}`);
    expect(html).toContain(`color:${COVERAGE_LEGEND_LOW}`);
    expect(html).not.toContain('#1e3a5f');
  });
  it('a robot with its own pose keeps both', () => {
    const hass = classicMap(true, {}, [[...cov], ['device_tracker.i7', 'position', 'Cleaning',
      { x_mm: 1500, y_mm: 6000, map_x_mm: 6000, map_y_mm: 1500 }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).toContain('rpc-map-robot');
    expect(html).toContain('rpc-map-coverage');
  });
});

describe('roomsMapUsable', () => {
  it('needs picture, calibration and rooms', () => {
    expect(roomsMapUsable(classicMap(), 'i7')).toBe(true);
    expect(roomsMapUsable(classicI7(), 'i7')).toBe(false); // fixture: no calibration
    expect(roomsMapUsable(classicMap(true, { calibration_points: [] }), 'i7')).toBe(false);
    expect(roomsMapUsable(classicMap(true, { rooms: {} }), 'i7')).toBe(false);
  });
});

describe('renderMapZone — Classic, aligned', () => {
  const pin = (o: Partial<HazardRecord>): HazardRecord => ({
    gx: null, gy: null, x_mm: 1000, y_mm: 1000, stuck_count: 4, room_name: null,
    bearing_deg: null, distance_mm: null, source: 'stuck_events', ...o,
  } as HazardRecord);
  const hass = classicMap(true, {
    door_markers: [{ id: 'd1', cx: 4000, cy: 1500, label: 'Kitchen ↔ Hall', mission_count: 5 }],
  }, [
    ['image.i7_coverage_map', 'coverage_map', 'idle', {
      entity_picture: '/api/image_proxy/image.i7_coverage_map', x_min_mm: 100, x_max_mm: 7900, y_min_mm: 100, y_max_mm: 2900, cell_size_mm: 200,
    }],
    // Raw pose from the tracker (x = point.x); the map frame swaps the
    // axes (image.py:2034) — this robot stands at map (6000, 1500).
    ['device_tracker.i7', 'position', 'Docked', { x_mm: 1500, y_mm: 6000 }],
  ]);
  const hazards = [pin({}), pin({ source: 'keepout', space: 'umf', x_umf: 5, y_umf: 5 })];
  const html = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, mapOrder: new Map([['Hall', 1]]) }));

  it('rooms map is the base picture', () => expect(html).toContain('image.i7_rooms_map'));
  it('a redrawn picture is asked for anew, the heatmap too: the address stays the same (Roomba+ #321)', () => {
    const drawn = { ...hass, states: { ...hass.states } };
    for (const id of ['image.i7_rooms_map', 'image.i7_coverage_map']) drawn.states[id] = { ...drawn.states[id], state: '2026-12-27T16:00:00+00:00' };
    const out = renderMapZone(drawn, baseConfig, caps, 'i7', state({ hazards }));
    expect(out).toMatch(/image\.i7_rooms_map\?token=x&(amp;)?state=2026-12-27T16/);
    expect(out).toMatch(/image\.i7_coverage_map\?state=2026-12-27T16/);
  });
  it('a picture still loading is not cut off by the next drawing', () => {
    const box = document.createElement('div');
    const drawnAt = (state: string) => {
      const states = { ...hass.states, 'image.i7_rooms_map': { ...hass.states['image.i7_rooms_map'], state } };
      render(renderMapTemplate({ ...hass, states }, baseConfig, caps, 'i7', state0), box);
      return box.querySelector('.rpc-map-base')!.getAttribute('src');
    };
    const state0 = state({ hazards });
    const first = drawnAt('2026-12-27T16:00:00+00:00');
    expect(drawnAt('2026-12-27T16:00:02+00:00')).toBe(first);
    box.querySelector('.rpc-map-base')!.dispatchEvent(new Event('load'));
    expect(box.querySelector('.rpc-map-base')!.getAttribute('src')).toContain('16%3A00%3A02');
  });
  it('rooms are selectable polygons, the selected one marked', () => {
    expect(html).toContain('data-room-poly="Kitchen"');
    expect(html).toMatch(/rpc-room-poly--selected" points="[^"]+" data-room-poly="Hall"/);
  });
  // v3.2 (X2, E2): a picked room carries its number; the bar below the map
  // lists the run and opens the dialog — it does not start on its own.
  it('a picked room shows its place in the run; the bar opens the dialog', () => {
    const two = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, mapOrder: new Map([['Kitchen', 2], ['Hall', 1]]) }));
    expect(two).toMatch(/data-room-label="Hall" aria-pressed="true"[^>]*><span class="rpc-room-num" aria-hidden="true">1<\/span>/);
    const bar = two.match(/<div class="rpc-map-selbar"[^]*?<\/div>/)?.[0] ?? '';
    expect(bar.indexOf('Hall')).toBeLessThan(bar.indexOf('Kitchen'));
    expect(bar).toContain('data-clean-open="rooms"');
    expect(bar).toContain('data-clean-clear');
    expect(bar).not.toContain('data-clean-start');
  });
  // v3.2 (U15): on a narrow map, labels step down to what fits; a mark
  // still names its room to screen readers and on hover.
  it('narrow map: labels that do not fit become marks with the room\'s name', () => {
    const narrow = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, widthPx: 120 }));
    const mark = narrow.match(/<button class="rpc-room-label rpc-room-label--mark"[^>]*>/)?.[0] ?? '';
    expect(mark).toMatch(/aria-label="(Kitchen|Hall)"/);
    expect(mark).toMatch(/title="(Kitchen|Hall)/);
    // negative control: a wide map keeps the text
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, widthPx: 900 }))).not.toContain('rpc-room-label--mark');
  });
  it('picking rooms dims the heatmap', () => {
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, mapOrder: new Map([['Hall', 1]]) }))).toContain('rpc-map-wrap--picking');
  });
  it('no bar while nothing is picked', () => {
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards }))).not.toContain('rpc-map-selbar');
  });
  it('labels sit at the centroids', () => {
    expect(html).toMatch(new RegExp(`${at(2000, 1500)}"[^>]*data-room-label="Kitchen"`));
    expect(html).toContain('<span aria-hidden="true">🧊</span> Kitchen');
    expect(html).toMatch(/<button class="rpc-room-label"[^>]*data-room-label="Kitchen" aria-pressed="false"/);
  });
  it('coverage, pose pin, door, robot are drawn; the umf pin is not (map is pose space)', () => {
    expect(html).toContain('rpc-map-coverage');
    expect(html).toContain('rpc-pin-stuck_events');
    expect(html).not.toContain('rpc-pin-keepout');
    expect(html).toContain('🚪');
    expect(html).toMatch(new RegExp(`rpc-map-robot"[^>]*style="${at(6000, 1500)}`));
  });
  it('layer chips for what exists', () => {
    for (const l of ['coverage', 'stuck', 'details', 'robot']) expect(html).toContain(`data-map-layer="${l}"`);
  });
  it('a hidden layer is not drawn, its chip stays', () => {
    const h = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards, hiddenLayers: new Set<MapLayer>(['coverage', 'robot']) }));
    expect(h).not.toContain('rpc-map-coverage');
    expect(h).not.toContain('rpc-map-robot');
    expect(h).toContain('data-map-layer="coverage" aria-pressed="false"');
  });
  it('companion mode: rooms not selectable', () => {
    const h = renderMapZone(hass, { ...baseConfig, mode: 'companion' }, caps, 'i7', state());
    expect(h).not.toContain('data-room-poly');
  });
});

describe('renderMapZone — Classic, not yet aligned (map units)', () => {
  const hass = classicMap(false, {}, [
    ['image.i7_coverage_map', 'coverage_map', 'idle', {
      entity_picture: '/x', x_min_mm: 0, x_max_mm: 1, y_min_mm: 0, y_max_mm: 1, cell_size_mm: 200 }],
    ['device_tracker.i7', 'position', 'Docked', { x_mm: 6000, y_mm: 1500 }],
  ]);
  const hazards: HazardRecord[] = [
    { gx: null, gy: null, x_mm: 1, y_mm: 1, space: 'umf', x_umf: 2000, y_umf: 1500, stuck_count: null, room_name: null,
      bearing_deg: null, distance_mm: null, source: 'robot_learned' } as HazardRecord,
    { gx: 1, gy: 1, x_mm: 2000, y_mm: 1500, space: 'pose', stuck_count: 5, room_name: null,
      bearing_deg: 0, distance_mm: 1, source: 'stuck_events' } as HazardRecord,
  ];
  const html = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards }));
  it('rooms still selectable', () => expect(html).toContain('data-room-poly="Kitchen"'));
  it('no pose-space layers (coverage, robot, stuck pin), a note says why', () => {
    expect(html).not.toContain('rpc-map-coverage');
    expect(html).not.toContain('rpc-map-robot');
    expect(html).not.toContain('rpc-pin-stuck_events');
    expect(html).toContain('not yet matched');
  });
  it('map-sourced pins are not drawn (cloud centroid unit unconfirmed)', () =>
    expect(html).not.toContain('rpc-pin-robot_learned'));
});

describe('renderMapZone — Prime', () => {
  const ROOMS = { 7: { outline: KITCHEN, name: 'Kitchen', room_id: '7' }, 9: { outline: HALL, name: 'Bath', room_id: '9' } };
  const hass = primeCombo([
    ['image.combo_rooms_map', 'rooms_map', 'idle', {
      entity_picture: '/api/image_proxy/image.combo_rooms_map', calibration_points: CAL.points, rooms: ROOMS }],
    ['select.combo_prime_map', 'prime_map', 'follow_robot', { options: ['follow_robot', 'Ground', 'Upstairs'] }],
  ]);
  const html = renderMapZone(hass, baseConfig, caps, 'combo', state());
  it('rooms by name, labels at the vertex mean', () => {
    expect(html).toContain('data-room-poly="Kitchen"');
    expect(html).toMatch(new RegExp(`${at(2000, 1500)}"[^>]*data-room-label="Kitchen"`));
  });
  // v3.2 (U16): a real menu, not a button that steps to the next floor.
  it('floor selector from prime_map is a select with every floor', () => {
    const sel = html.match(/<select[^>]*data-select-entity="select.combo_prime_map"[^>]*>[^]*?<\/select>/)?.[0] ?? '';
    expect(sel).toContain('aria-labelledby="rpc-map-floor-label"');
    expect((sel.match(/<option/g) ?? []).length).toBeGreaterThan(2);
    expect(html).not.toContain('data-cycle-entity');
  });
  it('no Classic-only layers', () => {
    expect(html).not.toContain('rpc-map-coverage');
    expect(html).not.toContain('data-map-layer');
    expect(html).not.toContain('not yet matched');
  });
  it('a room the select does not list is drawn but not selectable', () => {
    const h = renderMapZone(primeCombo([
      ['image.combo_rooms_map', 'rooms_map', 'idle', {
        entity_picture: '/p', calibration_points: CAL.points,
        rooms: { ...ROOMS, 11: { outline: [[0, 0], [10, 0], [10, 10]], name: 'Garage', room_id: '11' } } }],
    ]), baseConfig, caps, 'combo', state());
    expect(h).not.toContain('data-room-poly="Garage"');
    expect(h).toContain('Garage');
  });
});

describe('negative controls', () => {
  it('a mirrored calibration moves the labels (the render reads the transform)', () => {
    const mirrored = CAL.points.map(p => ({ vacuum: p.vacuum, map: { x: 600 - p.map.x, y: p.map.y } }));
    const html = renderMapZone(classicMap(true, { calibration_points: mirrored }), baseConfig, caps, 'i7', state());
    expect(html).toMatch(new RegExp(`${at(6000, 1500)}"[^>]*data-room-label="Kitchen"`));
    expect(html).not.toMatch(new RegExp(`${at(2000, 1500)}"[^>]*data-room-label="Kitchen"`));
  });
  it('without a rooms map → empty (the tab falls back to the coverage view)', () =>
    expect(renderMapZone(classicI7(), baseConfig, caps, 'i7', state())).toBe(''));
});

describe('renderMapZone — v3.0 bug-hunt fixes', () => {
  it('robot pose: axes swapped into the map frame (negative control: unswapped is off-map)', () => {
    const swapped = classicMap(true, {}, [['device_tracker.i7', 'position', 'Docked', { x_mm: 1500, y_mm: 6000 }]]);
    expect(renderMapZone(swapped, baseConfig, caps, 'i7', state())).toMatch(new RegExp(`rpc-map-robot"[^>]*style="${at(6000, 1500)}`));
    const raw = classicMap(true, {}, [['device_tracker.i7', 'position', 'Docked', { x_mm: 6000, y_mm: 1500 }]]);
    expect(renderMapZone(raw, baseConfig, caps, 'i7', state())).not.toContain('rpc-map-robot');
  });
  it('I14: only stuck hotspots are drawn — learned obstacles, keep-outs and map zones wait', () => {
    const hass = classicMap(true, {
      zones: [{ type: 'observed', x: 1000, y: 1000 }, { type: 'keepout', polygon: [[4500, 300], [5500, 300], [5500, 900]] }],
    });
    const hz = [
      { gx: 1, gy: 1, x_mm: 1000, y_mm: 1000, space: 'pose', source: 'stuck_events', stuck_count: 5, room_name: null, bearing_deg: 0, distance_mm: 1 },
      { gx: null, gy: null, x_mm: 5000, y_mm: 500, space: 'pose', source: 'keepout', stuck_count: null, room_name: null, bearing_deg: 0, distance_mm: 1 },
      { gx: null, gy: null, x_mm: 5000, y_mm: 600, space: 'pose', source: 'robot_learned', stuck_count: null, room_name: null, bearing_deg: 0, distance_mm: 1 },
    ] as HazardRecord[];
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state({ hazards: hz }));
    expect(html).toContain('rpc-pin-stuck_events');
    expect(html).not.toContain('rpc-pin-keepout');
    expect(html).not.toContain('rpc-pin-robot_learned');
    expect(html).not.toContain('rpc-zone-keepout');
  });
});

describe('renderMapZone — v3.0 bug hunt 2', () => {
  it('room accessibility tooltip on the label (Classic, 2.4 ROOM-ACCESS)', () => {
    const hass = classicMap(true, {}, [['sensor.i7_room_accessibility_scores', 'room_accessibility_scores', '2',
      { Kitchen: { score: 42.4, limiting_factor: 'narrow_passages' }, friendly_name: 'x' }]]);
    const html = renderMapZone(hass, baseConfig, { ...caps, hasRoomAccess: true }, 'i7', state());
    expect(html).toMatch(/data-room-label="Kitchen" aria-pressed="false" title="[^"]*42[^"]*"/);
  });
  it('"Updated" follows the heatmap\'s last mission, not the rooms picture', () => {
    const when = new Date(Date.now() - 2 * 3600e3).toISOString();
    const hass = classicMap(true, {}, [['image.i7_coverage_map', 'coverage_map', 'idle', {
      entity_picture: '/cov', x_min_mm: 100, x_max_mm: 7900, y_min_mm: 100, y_max_mm: 2900, cell_size_mm: 200, last_mission_end: when }],
      ['device_tracker.i7', 'position', 'Docked', { x_mm: 1500, y_mm: 6000 }]]);
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state())).toContain('Updated 2 hours ago');
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state({ hiddenLayers: new Set<MapLayer>(['coverage']) }))).not.toContain('Updated');
  });
  it('degenerate outlines → not usable (tab, caps and diagnostics agree)', () => {
    const flat = { A: { outline: [[0, 0], [0, 0], [0, 0]], name: 'A', x: 0, y: 0 } };
    expect(roomsMapUsable(classicMap(true, { rooms: flat }), 'i7')).toBe(false);
  });
});

// ── I11 (integration 4.2.20): position in the map frame from the tracker ──
import { trackerMapPosition, trackerFrame } from '../../src/zones/map-zone';
describe('trackerMapPosition — I11', () => {
  it('uses map_x_mm/map_y_mm when published (no swap)', () =>
    expect(trackerMapPosition({ x_mm: 100, y_mm: 200, map_x_mm: 6000, map_y_mm: 1500 })).toEqual({ x: 6000, y: 1500 }));
  it('older integration: swaps the raw pose into the map frame', () =>
    expect(trackerMapPosition({ x_mm: 1500, y_mm: 6000 })).toEqual({ x: 6000, y: 1500 }));
  it('nothing usable → null', () => {
    expect(trackerMapPosition({})).toBeNull();
    expect(trackerMapPosition({ map_x_mm: NaN, map_y_mm: 1 })).toBeNull();
  });
  it('render: the map-frame pair wins over the raw pose (negative control: raw alone would be off-map)', () => {
    const hass = classicMap(true, {}, [['device_tracker.i7', 'position', 'Cleaning', { x_mm: 6000, y_mm: 1500, map_x_mm: 6000, map_y_mm: 1500 }]]);
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state())).toMatch(new RegExp(`rpc-map-robot"[^>]*style="${at(6000, 1500)}`));
    const raw = classicMap(true, {}, [['device_tracker.i7', 'position', 'Cleaning', { x_mm: 6000, y_mm: 1500 }]]);
    expect(renderMapZone(raw, baseConfig, caps, 'i7', state())).not.toContain('rpc-map-robot');
  });
});

// ── I12 (4.2.20): room-map names = select names, so an aliased room is tappable ──
describe('renderMapZone — I12 aliased Classic room', () => {
  it('a room named by its alias on both sides is selectable', () => {
    const hass = classicMap(true, {
      rooms: {
        'Küche (neu)': { outline: KITCHEN, name: 'Küche (neu)', room_id: 'kuche_neu', region_id: '7', x: 2000, y: 1500 },
        Hall: { outline: HALL, name: 'Hall', room_id: 'hall', region_id: '8', x: 6000, y: 1500 },
      },
    }, [['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', 'Hall', {
      options: ['Küche (neu)', 'Hall'], is_active_map: true }]]);
    expect(renderMapZone(hass, baseConfig, caps, 'i7', state())).toContain('data-room-poly="Küche (neu)"');
  });
});

// 4.2.20 notes: the Prime room map can list a zone among its rooms; segment_type says so.
describe('renderMapZone — I13 zone among the room map\'s rooms (Prime)', () => {
  it('drawn, not selectable', () => {
    const hass = primeCombo([
      ['image.combo_rooms_map', 'rooms_map', 'idle', { entity_picture: '/p', calibration_points: CAL.points,
        rooms: { 1: { outline: KITCHEN, name: 'Kitchen', room_id: 'kitchen', region_id: '1' },
                 2: { outline: HALL, name: 'Couch zone', room_id: 'couch_zone', region_id: 'z2' } } }],
      ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
        options: ['Couch zone', 'Kitchen'], segment_type: { Kitchen: 'room', 'Couch zone': 'zone' } }],
    ]);
    const html = renderMapZone(hass, baseConfig, caps, 'combo', state());
    expect(html).toContain('data-room-poly="Kitchen"');
    expect(html).not.toContain('data-room-poly="Couch zone"');
    expect(html).toContain('Couch zone');
  });
});

// ── v3.0.1 map_room_labels (community request: many rooms crowd the map) ──
describe('renderMapZone — v3.0.1 map_room_labels', () => {
  const hass = () => classicMap(true, {}, [['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', 'Kitchen', {
    options: ['Kitchen', 'Hall'], is_active_map: true, region_icons: { Kitchen: 'mdi:fridge', Hall: 'mdi:door' },
    region_areas_m2: { Kitchen: 18.2, Hall: 9 } }]]);
  it('default: name and area', () =>
    expect(renderMapZone(hass(), baseConfig, caps, 'i7', state())).toMatch(/Kitchen \/ \d/));
  it('name: names without area', () => {
    const h = renderMapZone(hass(), { ...baseConfig, map_room_labels: 'name' }, caps, 'i7', state());
    expect(h).toContain('data-room-label="Kitchen"');
    expect(h).not.toMatch(/Kitchen \/ /);
  });
  it('v3.3 (K1): a room\'s area from the map itself where there is no room select (a 900\'s learned rooms)', () => {
    const h = classicMap(true, { layout_source: 'local', rooms: {
      Kitchen: { outline: KITCHEN, name: 'Kitchen', room_id: 'r1', icon: 'mdi:fridge', x: 2000, y: 1500, area_m2: 12.4 },
      Hall: { outline: HALL, name: 'Hall', room_id: 'r2', icon: 'mdi:door', x: 6000, y: 1500 },
    } });
    delete h.states['select.i7_cloud_zone_abc'];
    if (h.entities) delete (h.entities as Record<string, unknown>)['select.i7_cloud_zone_abc'];
    const out = renderMapZone(h, baseConfig, { ...caps, hasSmartZones: false }, 'i7', state());
    expect(out).toContain('Kitchen / 133 ft²');   // 12.4 m² in the fixture's imperial units
    expect(out).not.toMatch(/Hall \/ /);
  });
  it('none: no labels; rooms stay tappable and named on hover', () => {
    const h = renderMapZone(hass(), { ...baseConfig, map_room_labels: 'none' }, caps, 'i7', state());
    expect(h).not.toContain('rpc-room-label');
    expect(h).toMatch(/data-room-poly="Kitchen"><title>Kitchen<\/title>/);
  });
});

describe('v3.3 — the frame the integration names (4.8, card I18)', () => {
  const cov = ['image.i7_coverage_map', 'coverage_map', 'idle', {
    entity_picture: '/cov', x_min_mm: 100, x_max_mm: 7900, y_min_mm: 100, y_max_mm: 2900, cell_size_mm: 200 }] as const;
  const asked = { x_mm: 1500, y_mm: 6000, map_x_mm: 6000, map_y_mm: 1500, position_source: 'request' };
  it('trackerFrame: the integration\'s word first; without it the 3.0.2 inference', () => {
    expect(trackerFrame({ ...asked, frame: 'pose' })).toBe('pose');
    expect(trackerFrame(asked)).toBe('cloud_map');
    expect(trackerFrame({ x_mm: 1, y_mm: 2 })).toBe('pose');
    expect(trackerFrame({})).toBeNull();
  });
  it('a position the robot was asked for, in the pose frame (aligned map, 4.8): the robot and the heatmap are drawn', () => {
    const hass = classicMap(true, { frame: 'pose' }, [[cov[0], cov[1], cov[2], { ...cov[3], frame: 'pose' }],
      ['device_tracker.i7', 'position', 'Cleaning', { ...asked, frame: 'pose' }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).toContain('rpc-map-robot');
    expect(html).toContain('rpc-map-coverage');
  });
  it('negative control: the same position without `frame` (before 4.8) is not drawn', () => {
    const hass = classicMap(true, {}, [[...cov], ['device_tracker.i7', 'position', 'Cleaning', asked]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).not.toContain('rpc-map-robot');
    expect(html).not.toContain('rpc-map-coverage');
  });
  it('review b1 F11: the heatmap goes by the coverage map\'s own frame, not the robot\'s', () => {
    // A position asked for before the map was matched (cloud frame, not drawn),
    // but a coverage grid the integration says is in the pose frame (4.8).
    const hass = classicMap(true, { frame: 'pose' }, [[cov[0], cov[1], cov[2], { ...cov[3], frame: 'pose' }],
      ['device_tracker.i7', 'position', 'Cleaning', { ...asked, frame: 'cloud_map' }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).toContain('rpc-map-coverage');
    expect(html).not.toContain('rpc-map-robot');
  });
  it('a rooms map in the cloud map\'s frame carries neither, whatever its alignment flag says', () => {
    const hass = classicMap(true, { frame: 'cloud_map' }, [[cov[0], cov[1], cov[2], { ...cov[3], frame: 'pose' }],
      ['device_tracker.i7', 'position', 'Cleaning', { x_mm: 1500, y_mm: 6000, map_x_mm: 6000, map_y_mm: 1500, frame: 'pose' }]]);
    const html = renderMapZone(hass, baseConfig, caps, 'i7', state());
    expect(html).not.toContain('rpc-map-robot');
    expect(html).not.toContain('rpc-map-coverage');
  });
});

describe('v3.6 — zoom (L12)', () => {
  const at2 = { z: 2.5, x: 0.4, y: 0.5 };
  const key = (html: string) => html.match(/data-map-frame="([^"]+)"/)![1];
  it('labels that only fitted as marks get their name once the map is larger', () => {
    const small = renderMapZone(classicMap(), baseConfig, caps, 'i7', state({ widthPx: 120 }));
    expect(small).toContain('rpc-room-label--mark');
    const large = renderMapTemplate(classicMap(), baseConfig, caps, 'i7', { ...state({ widthPx: 120 }), zoomOf: () => at2 });
    expect(toHtml(large)).not.toContain('rpc-room-label--mark');
    expect(toHtml(large)).toContain('width:250.000%');
  });
  it('"whole map" only while zoomed; − and + say where they end', () => {
    const btn = (html: string, what: string) => html.match(new RegExp(`<button[^>]*data-map-zoom="${what}"[^>]*>`))?.[0];
    const whole = renderMapZone(classicMap(), baseConfig, caps, 'i7', state());
    expect(btn(whole, 'reset')).toBeUndefined();
    expect(btn(whole, 'out')).toContain('aria-disabled="true"');
    expect(btn(whole, 'in')).not.toContain('aria-disabled');
    const max = toHtml(renderMapTemplate(classicMap(), baseConfig, caps, 'i7', { ...state(), zoomOf: () => ({ z: 4, x: 0.5, y: 0.5 }) }));
    expect(btn(max, 'reset')).toBeDefined();
    expect(btn(max, 'in')).toContain('aria-disabled="true"');
  });
  it('two floors are two maps, also where their room numbers repeat (#321); a redraw is the same map', () => {
    const floor = (kitchen: string, extra = {}) => renderMapZone(primeCombo([
      ['image.combo_rooms_map', 'rooms_map', 'idle', { entity_picture: '/p', calibration_points: CAL.points,
        rooms: { 1: { outline: KITCHEN, name: kitchen, room_id: '1' }, 2: { outline: HALL, name: 'Hall', room_id: '2' } }, ...extra }],
    ]), baseConfig, caps, 'combo', state());
    expect(key(floor('Kitchen'))).not.toBe(key(floor('Bedroom')));
    expect(key(floor('Kitchen'))).toBe(key(floor('Kitchen', { map_version: 2 })));
  });
});
