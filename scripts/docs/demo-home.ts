/**
 * An invented home for the documentation's screenshots: a Classic robot
 * ("Downstairs") with six rooms, a zone, coverage, a stuck spot, a schedule
 * and four weeks of missions, and a Prime robot ("Upstairs") beside it.
 * Everything here is made up — no real home, no picture from the iRobot
 * apps. The floor plan is drawn the way integration 4.7 draws its rooms map:
 * transparent outside the rooms, mid-grey walls.
 */

export type Row = [entityId: string, translationKey: string | null, state: string, attributes?: Record<string, unknown>];

/** Rooms in robot mm (y up), 11 × 8 m. */
export const ROOMS: Record<string, [number, number][]> = {
  'Living room': [[0, 0], [6500, 0], [6500, 4500], [0, 4500]],
  Kitchen:       [[6500, 0], [11000, 0], [11000, 3500], [6500, 3500]],
  Hallway:       [[6500, 3500], [11000, 3500], [11000, 5000], [6500, 5000]],
  Bedroom:       [[0, 4500], [4500, 4500], [4500, 8000], [0, 8000]],
  Bathroom:      [[4500, 4500], [6500, 4500], [6500, 8000], [4500, 8000]],
  Office:        [[6500, 5000], [11000, 5000], [11000, 8000], [6500, 8000]],
};
export const ICONS: Record<string, string> = {
  'Living room': 'mdi:sofa', Kitchen: 'mdi:fridge', Hallway: 'mdi:door', Bedroom: 'mdi:bed',
  Bathroom: 'mdi:shower', Office: 'mdi:desk',
};
const area = (o: [number, number][]) => ((o[1][0] - o[0][0]) * (o[2][1] - o[1][1])) / 1e6;
export const AREAS: Record<string, number> = Object.fromEntries(Object.entries(ROOMS).map(([k, o]) => [k, Math.round(area(o) * 10) / 10]));

// The integration's rooms map is a 600 px square canvas; the home sits in
// its middle at 20 mm per px (550 × 400 px).
const MM_PER_PX = 20;
const W = 600, H = 600, X0 = 25, Y0 = 100;
const px = (x: number, y: number) => [X0 + x / MM_PER_PX, Y0 + 400 - y / MM_PER_PX];

const TINT: Record<string, string> = {
  'Living room': '#9ec5e8', Kitchen: '#f3c98b', Hallway: '#c9c9c9', Bedroom: '#b9d8a8', Bathroom: '#a9dcd6', Office: '#d6b8e0',
};

/** The rooms map picture: tinted rooms, walls, door gaps; transparent elsewhere. */
export function floorPlanSvg(): string {
  const rooms = Object.entries(ROOMS).map(([name, o]) => {
    const pts = o.map(([x, y]) => px(x, y).join(',')).join(' ');
    return `<polygon points="${pts}" fill="${TINT[name]}" fill-opacity="0.55" stroke="#7a7a7a" stroke-width="4"/>`;
  }).join('');
  // Door gaps: short strokes in the room colour over the walls.
  const doors: [number, number, number, number, string][] = [
    [6500, 1200, 6500, 2200, TINT.Kitchen], [8000, 3500, 9200, 3500, TINT.Hallway], [8000, 5000, 9200, 5000, TINT.Office],
    [1500, 4500, 2600, 4500, TINT.Bedroom], [5000, 4500, 6000, 4500, TINT.Bathroom], [6500, 3800, 6500, 4400, TINT.Hallway],
  ];
  const gaps = doors.map(([x1, y1, x2, y2, c]) => {
    const [a, b] = px(x1, y1), [cc, d] = px(x2, y2);
    return `<line x1="${a}" y1="${b}" x2="${cc}" y2="${d}" stroke="${c}" stroke-opacity="0.9" stroke-width="6"/>`;
  }).join('');
  // Furniture outlines, as the integration draws obstacles it learned.
  const furniture = `<rect x="${px(1200, 3200)[0]}" y="${px(1200, 3200)[1]}" width="110" height="45" rx="6" fill="none" stroke="#8a8a8a" stroke-width="2" stroke-dasharray="4 3"/>`
    + `<rect x="${px(8200, 2400)[0]}" y="${px(8200, 2400)[1]}" width="60" height="40" rx="4" fill="none" stroke="#8a8a8a" stroke-width="2" stroke-dasharray="4 3"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${rooms}${gaps}${furniture}</svg>`;
}

/** Calibration: three robot points and where they are on the picture. */
export function calibration() {
  return [[0, 0], [11000, 0], [11000, 8000]].map(([x, y]) => {
    const [mx, my] = px(x, y);
    return { vacuum: { x, y }, map: { x: mx, y: my } };
  });
}

/** Coverage heatmap in the integration's frame (render_extent_mm), drawn
 *  as GridStore.render_heatmap draws it: 150 mm cells, (30·(1−w), 100·(1−w),
 *  255·w) at alpha 200, stuck hotspots red. */
export const COVERAGE = { xMin: 0, xMax: 11000, yMin: 0, yMax: 8000, cell: 150 };
const HOTSPOT_MM: [number, number] = [9800, 2900];
export function coverageSvg(): string {
  const side = COVERAGE.xMax - COVERAGE.xMin;
  const cells: string[] = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let x = 250; x < 11000; x += COVERAGE.cell) for (let y = 250; y < 8000; y += COVERAGE.cell) {
    const hot = Math.abs(x - HOTSPOT_MM[0]) < 200 && Math.abs(y - HOTSPOT_MM[1]) < 200;
    if (x > 1000 && x < 3600 && y > 2600 && y < 3500) continue;            // under the sofa
    // The robot keeps its body's half-width from the walls.
    const m = 160;
    const room = Object.keys(ROOMS).find(k => { const o = ROOMS[k]; return x > o[0][0] + m && x < o[1][0] - m && y > o[0][1] + m && y < o[2][1] - m; });
    if (!room) continue;
    const base = room === 'Kitchen' || room === 'Hallway' ? 0.85 : room === 'Bathroom' ? 0.35 : 0.6;
    const w = Math.max(0.05, Math.min(1, base + (rnd() - 0.5) * 0.5));
    const p = (x - COVERAGE.xMin) / side, q = (COVERAGE.yMax - y) / side, s = COVERAGE.cell / side;
    const [r, g, b, a] = hot ? [220, 50, 50, 220]
      : [Math.round(30 * (1 - w)), Math.round(100 * (1 - w)), Math.round(255 * w), 200];
    cells.push(`<rect x="${(p * 1000).toFixed(1)}" y="${(q * 1000).toFixed(1)}" width="${(s * 1000).toFixed(1)}" height="${(s * 1000).toFixed(1)}" fill="rgb(${r},${g},${b})" fill-opacity="${(a / 255).toFixed(2)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">${cells.join('')}</svg>`;
}

const dataUrl = (svg: string) => 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');

export interface DemoOptions {
  cleaning?: boolean;
  /** Robot position in mm. */
  robotAt?: [number, number];
}

const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString();

/** Maintenance entries (maintenance_model.py MaintenanceItem): the wheels due
 *  for cleaning, the filter soon, the rest fine, the battery without an
 *  interval. Guides are relative links of the integration (here: none). */
export function maintenanceItems(): Record<string, unknown>[] {
  const base = { interval_source: 'profile', wear_rate: null, part_id: null, guide_url: null, buy_url: null, help_url: null,
    done: 'local', snoozed_until: null, error: null, reason: null };
  const days = (d: number) => iso(d * 86400e3);
  return [
    { ...base, id: 'replace.filter', action: 'replace', part: 'filter', level: 'soon', used: 0.83, remaining: 9, unit: 'hours', due: days(6), interval: 52, interval_unit: 'hours', last_done: days(-41) },
    { ...base, id: 'replace.main_brush', action: 'replace', part: 'main_brush', level: 'ok', used: 0.29, remaining: 212, unit: 'hours', due: null, interval: 300, interval_unit: 'hours', last_done: days(-58) },
    { ...base, id: 'replace.side_brush', action: 'replace', part: 'side_brush', level: 'ok', used: 0.55, remaining: 90, unit: 'hours', due: null, interval: 200, interval_unit: 'hours', last_done: days(-77) },
    { ...base, id: 'replace.battery', action: 'replace', part: 'battery', level: 'ok', used: null, remaining: null, unit: null, due: null, interval: null, interval_unit: null, last_done: days(-210) },
    { ...base, id: 'clean.wheel', action: 'clean', part: 'wheel', level: 'due', used: 1, remaining: 0, unit: 'days', due: days(-2), interval: 14, interval_unit: 'days', last_done: days(-16) },
    { ...base, id: 'clean.brushes', action: 'clean', part: 'brushes', level: 'ok', used: 0.57, remaining: 3, unit: 'days', due: days(3), interval: 7, interval_unit: 'days', last_done: days(-4) },
    { ...base, id: 'clean.contact', action: 'clean', part: 'contact', level: 'ok', used: 0.2, remaining: 24, unit: 'days', due: days(24), interval: 30, interval_unit: 'days', last_done: days(-6) },
  ];
}

export function classicRows(o: DemoOptions = {}): Row[] {
  const names = [...Object.keys(ROOMS), 'Under the table'];
  const rooms = Object.fromEntries(Object.entries(ROOMS).map(([name, outline], i) => {
    const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
    return [String(i + 1), { name, outline, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, icon: ICONS[name] }];
  }));
  const [rx, ry] = o.robotAt ?? (o.cleaning ? [8400, 1900] : [700, 500]);
  const cleaning = !!o.cleaning;
  return [
    ['vacuum.downstairs', null, cleaning ? 'cleaning' : 'docked', {
      friendly_name: 'Downstairs', supported_features: 16383,
      favorites: [{ id: 'f1', name: 'After dinner' }, { id: 'f2', name: 'Kitchen and hallway' }],
      ...(cleaning ? { mission_elapsed_min: 21, mission_area_sqft: 280 } : {}),
    }],
    ['sensor.downstairs_battery', null, cleaning ? '71' : '96', { device_class: 'battery', unit_of_measurement: '%' }],
    ['sensor.downstairs_phase', 'phase', cleaning ? 'run' : 'charge'],
    ['sensor.downstairs_readiness', 'readiness', 'ready'],
    ['binary_sensor.downstairs_mission_active', 'mission_active', cleaning ? 'on' : 'off'],
    ['binary_sensor.downstairs_maintenance_due', 'maintenance_due', 'off'],
    ['binary_sensor.downstairs_bin_full', 'bin_full', 'off'],
    ['sensor.downstairs_filter_remaining_hours', 'filter_remaining_hours', '38', { threshold_hours: 150, max_hours: 150 }],
    ['sensor.downstairs_brush_remaining_hours', 'brush_remaining_hours', '212', { threshold_hours: 300, max_hours: 300 }],
    ['sensor.downstairs_part_edge_brush', 'part_edge_brush', '90'],
    // v3.3: the integration's maintenance model, as sensor.*_maintenance_status carries it.
    ['sensor.downstairs_maintenance_status', 'maintenance_status', 'due', { items: maintenanceItems() }],
    ['sensor.downstairs_mop_pad', 'mop_pad', 'reusable'],
    ['select.downstairs_reusable_pad_wetness', 'reusable_pad_wetness', '2', { options: ['1', '2', '3'] }],
    ['select.downstairs_cleaning_passes', 'cleaning_passes', 'Auto', { options: ['Auto', 'One pass', 'Two passes'] }],
    ['select.downstairs_carpet_boost_select', 'carpet_boost_select', 'Auto', { options: ['Auto', 'Eco', 'Performance'] }],
    ['switch.downstairs_edge_clean', 'edge_clean', 'on'],
    ['switch.downstairs_always_finish', 'always_finish', 'off'],
    ['select.downstairs_cloud_zone_abc', 'cloud_smart_zone_select', names[0], {
      options: names, is_active_map: true,
      segment_type: { ...Object.fromEntries(Object.keys(ROOMS).map(k => [k, 'room'])), 'Under the table': 'zone' },
      zone_room: { 'Under the table': 'Kitchen' },
      region_areas_m2: AREAS, region_icons: ICONS,
    }],
    ['sensor.downstairs_rooms_overdue', 'rooms_overdue', '2', {
      overdue_rooms: ['Bathroom', 'Hallway'],
      rooms: {
        Bathroom: { days_since_last: 9, expected_interval_days: 5, source: 'learned', status: 'overdue', overdue_factor: 1.8 },
        Hallway: { days_since_last: 4, expected_interval_days: 3, source: 'learned', status: 'overdue', overdue_factor: 1.3 },
      },
    }],
    ['device_tracker.downstairs', 'position', cleaning ? 'not_home' : 'home', { map_x_mm: rx, map_y_mm: ry, x_mm: ry, y_mm: rx }],
    ['image.downstairs_rooms_map', 'rooms_map', 'idle', {
      entity_picture: dataUrl(floorPlanSvg()), calibration_points: calibration(), rooms, alignment_pending: false,
      door_markers: [{ id: 'd1', cx: 8600, cy: 3500, label: 'Kitchen ↔ Hallway', mission_count: 14 }],
    }],
    ['image.downstairs_coverage_map', 'coverage_map', 'idle', {
      entity_picture: dataUrl(coverageSvg()), x_min_mm: 250, x_max_mm: 10750, y_min_mm: 250, y_max_mm: 7750, cell_size_mm: COVERAGE.cell,
      render_extent_mm: { x_min: COVERAGE.xMin, x_max: COVERAGE.xMax, y_max: COVERAGE.yMax, quarter_turns: 0, mirror_x: false },
      last_mission_end: iso(-3 * 3600e3),
    }],
    ['sensor.downstairs_next_clean', 'next_clean', nextScheduled()],
    // v3.4: the robot's own schedule — Mon, Wed, Fri 08:30 and Sat 10:00
    // (`scheduleEvents`), with the pause off.
    ['calendar.downstairs_schedule', 'schedule', 'off'],
    ['switch.downstairs_schedule_hold', 'schedule_hold', 'off'],
    ['binary_sensor.downstairs_schedule_hold_active', 'schedule_hold_active', 'off'],
    // v3.5: the last run, as sensor.*_last_mission_summary carries it.
    ['sensor.downstairs_last_mission_summary', 'last_mission_summary', LAST.result, lastSummary()],
    ['button.downstairs_skip_room', 'skip_room', cleaning ? 'unknown' : 'unavailable'],
    ['button.downstairs_repeat_mission', 'repeat_mission', 'unknown'],
    ['button.downstairs_locate', 'locate', 'unknown'],
    ...(cleaning ? [
      ['sensor.downstairs_mission_progress', 'mission_progress', '46', {
        current_room: 'Kitchen', estimated_remaining_min: 24, mission_duration_min: 21, recharge_min: 0,
      }],
      ['sensor.downstairs_current_room', 'current_room', 'Kitchen', {
        current_room_source: 'position', next_room: 'Living room',
        room_states: [{ room: 'Hallway', state: 'completed' }, { room: 'Kitchen', state: 'operating' }, { room: 'Living room', state: 'pending' }],
      }],
      ['sensor.downstairs_estimated_end_time', 'estimated_end_time', iso(24 * 60e3)],
    ] as Row[] : [
      ['sensor.downstairs_mission_progress', 'mission_progress', 'unknown', {}],
    ] as Row[]),
  ];
}

/**
 * A 900-series robot (980) in its three states the card can meet:
 *  - `no-position`: firmware that reports no position of its own (3.20 and
 *    later) — the integration draws no map, the card has no Map tab;
 *  - `coverage`: its own position, no cloud map matched — the coverage view;
 *  - `room-map`: its own position and the iRobot cloud's map matched to it —
 *    the room map, rooms named but not tappable (a 900 cleans no rooms).
 * No mop, no room select, no overdue rooms; carpet boost and favorites
 * (with the cloud) as on the real robot.
 */
export type Variant900 = 'no-position' | 'coverage' | 'room-map';
export function classic900Rows(variant: Variant900): Row[] {
  const drop = new Set(['mop_pad', 'reusable_pad_wetness', 'cloud_smart_zone_select', 'rooms_overdue', 'mission_progress']);
  if (variant !== 'room-map') drop.add('rooms_map');
  if (variant === 'no-position') drop.add('coverage_map');
  return classicRows().filter(r => !drop.has(String(r[1]))).map(r => {
    if (r[1] === 'rooms_map') {
      // Integration 4.8 (I24): the 900's own layout — areas on the map, its source said.
      const a = r[3] as Record<string, unknown>;
      const rooms = Object.fromEntries(Object.entries(a.rooms as Record<string, Record<string, unknown>>)
        .map(([k, v]) => [k, { ...v, area_m2: AREAS[String(v.name)] }]));
      return [r[0], r[1], r[2], { ...a, rooms, layout_source: 'local', frame: 'pose' }] as Row;
    }
    // It cleans the whole floor and has no Clean Base.
    if (r[1] === 'last_mission_summary') return [r[0], r[1], r[2], { ...r[3], cleaned_rooms: [], room_coverage: null, evacuations: 0 }] as Row;
    if (r[1] !== 'position') return r;
    // The tracker: the pose in the robot's frame, nothing without a position.
    return variant === 'no-position'
      ? [r[0], r[1], 'home', {}] as Row
      : [r[0], r[1], 'home', { x_mm: 500, y_mm: 700 }] as Row;
  });
}

export function primeRows(): Row[] {
  return [
    ['vacuum.upstairs', null, 'docked', { friendly_name: 'Upstairs', supported_features: 16383, favorites: [{ id: '42', name: 'Weekly deep clean' }], pad_wetness_levels: 3 }],
    ['sensor.upstairs_battery', null, '100', { device_class: 'battery', unit_of_measurement: '%' }],
    ['sensor.upstairs_prime_phase', 'phase', 'charging', {}],
    ['sensor.upstairs_prime_readiness', 'readiness', 'ready', { code: 0 }],
    ['binary_sensor.upstairs_prime_start_blocked', 'prime_start_blocked', 'off', {}],
    ['binary_sensor.upstairs_connected', 'connected', 'on'],
    // v3.4: three plans — two on, one off — and quiet hours (Prime keeps
    // each plan with its own switch).
    ['calendar.upstairs_schedule', 'schedule', 'off'],
    ['sensor.upstairs_next_clean', 'next_clean', primeScheduleEvents()[0]?.start.dateTime ?? 'unknown'],
    ['sensor.upstairs_last_mission_summary', 'last_mission_summary', 'completed', { result: 'completed', started_at: new Date(Date.now() - 2.5 * 3600e3).toISOString(), duration_min: 31, area_sqft: 330 }],
    ['switch.upstairs_schedule_01aaa', 'prime_schedule', 'on', { friendly_name: 'Upstairs Schedule – Kitchen, Hallway Mon-Fri 09:00' }],
    ['switch.upstairs_schedule_01bbb', 'prime_schedule', 'on', { friendly_name: 'Upstairs Schedule – Living room, Bedroom Sat 10:00' }],
    ['switch.upstairs_schedule_01ccc', 'prime_schedule', 'off', { friendly_name: 'Upstairs Schedule – Office Wed 14:00' }],
    ['binary_sensor.upstairs_prime_quiet_hours', 'prime_quiet_hours', 'off', { windows: [{ start: '22:00:00', end: '07:00:00', enabled: true }] }],
    // v3.4 b4: one map, so every room is on a plan's floor; the room list a plan picks from.
    ['select.upstairs_prime_map', 'prime_map', 'follow_robot', { options: ['follow_robot', 'Home'] }],
    ['select.upstairs_prime_zone_select', 'prime_zone_select', 'Kitchen', {
      options: ['Bedroom', 'Hallway', 'Kitchen', 'Living room', 'Office'],
      segment_type: { Bedroom: 'room', Hallway: 'room', Kitchen: 'room', 'Living room': 'room', Office: 'room' } }],
  ];
}

/** v3.5: the last run, the same in the history and in the sensor. */
const LAST = { result: 'completed', rooms: { Kitchen: 0.94, Hallway: 0.88, 'Living room': 0.71 } as Record<string, number> };
const lastStart = () => new Date(Math.floor((Date.now() - 86400e3) / 86400e3) * 86400e3 + 7.5 * 3600e3);
function lastSummary(): Record<string, unknown> {
  return { result: LAST.result, started_at: lastStart().toISOString(), ended_at: null, duration_min: 47, area_sqft: 495,
    cleaned_rooms: Object.keys(LAST.rooms), cleaned_rooms_source: 'timeline', room_coverage: LAST.rooms,
    battery_start_pct: 98, battery_end_pct: 46, recharges: 0, evacuations: 1, dirt_events: 4, error_code: null, ended_by: null, initiator: 'schedule' };
}

/** v3.5: the missions themselves — yesterday's, and the day it got stuck. */
export function missionRecords(): Record<string, unknown>[] {
  const base = { ended_at: null, run_min: null, error_code: null, ended_by: null, recharges: 0, evacuations: 1, dirt_events: 4, source: 'cloud', zones: [] };
  const at = (daysAgo: number, h: number) => new Date(lastStart().getTime() - (daysAgo - 1) * 86400e3 + (h - 7.5) * 3600e3).toISOString();
  return [
    { ...base, id: 'c_1', n_mssn: 301, started_at: at(9, 7.5), duration_min: 18, area_sqft: 150, result: 'stuck', initiator: 'schedule',
      room_coverage: { Kitchen: 0.52, Hallway: 0.9 }, wifi_signal: [2, 6, 4, 1, 0], alignment_confidence: 0.8 },
    { ...base, id: 'c_3', n_mssn: 302, started_at: at(9, 9), duration_min: 26, area_sqft: 270, result: 'completed', initiator: 'manual', evacuations: 0,
      room_coverage: { Kitchen: 0.93 }, wifi_signal: [1, 6, 5, 0, 0] },
    { ...base, id: 'c_2', n_mssn: 310, started_at: at(1, 7.5), duration_min: 47, area_sqft: 495, result: 'completed', initiator: 'schedule',
      room_coverage: LAST.rooms, wifi_signal: [2, 8, 3, 0, 0] },
  ];
}

/** v3.5: the household summary of the two robots. */
export function household(): Record<string, unknown> {
  return { period_days: 28, total: { missions: 47, completed: 46, completion_pct: 97.9, area_sqft: 17850 },
    robots: [
      { entry_id: 'd1', name: 'Downstairs', floor: 'Ground floor', missions: 27, completed: 26, completion_pct: 96.3, area_sqft: 11200, maintenance_due: true, needs_attention: true, health_trend: 'stable', battery_capacity_retention_pct: 91 },
      { entry_id: 'd2', name: 'Upstairs', floor: 'First floor', missions: 20, completed: 20, completion_pct: 100, area_sqft: 6650, maintenance_due: false, needs_attention: false, health_trend: 'stable', battery_capacity_retention_pct: 97 },
    ],
    fleet_health: { robot_count: 2, robots_needing_attention: ['Downstairs'] } };
}

/** Four weeks of missions, oldest first, with a stuck day and a skipped one. */
export function missionDays(): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let i = 27; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400e3);
    const date = d.toISOString().slice(0, 10);
    const dow = d.getDay();
    const total = i === 0 ? 0 : dow === 0 ? 0 : dow === 3 || dow === 6 ? 2 : 1;
    const stuck = i === 9 ? 1 : 0;
    out.push({
      date, total, completed: total - stuck, stuck, area_sqft: total ? 420 + (i % 5) * 35 : null,
      result: total === 0 ? 'none' : stuck ? 'stuck' : 'completed',
    });
  }
  return out;
}

export const HAZARDS = [{
  gx: null, gy: null, x_mm: HOTSPOT_MM[0], y_mm: HOTSPOT_MM[1], space: 'pose', stuck_count: 4, room_name: 'Kitchen',
  bearing_deg: 30, distance_mm: 2100, source: 'stuck_events', last_seen: new Date(Date.now() - 2 * 86400e3).toISOString(),
}];

/** v3.4: the schedule calendar's events over the coming week, as Home
 *  Assistant's `/api/calendars/<id>` answers (Classic: one per weekday) —
 *  Mon, Wed, Fri 08:30 and Sat 10:00 in Home Assistant's Europe/Berlin
 *  (07:30 and 09:00 UTC in winter). */
export function scheduleEvents(now = new Date()): { uid: string; start: { dateTime: string }; end: { dateTime: string }; summary: string }[] {
  const plan: [number, string, number, number][] = [[1, 'mon', 7, 30], [3, 'wed', 7, 30], [5, 'fri', 7, 30], [6, 'sat', 9, 0]];
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const out: { uid: string; start: { dateTime: string }; end: { dateTime: string }; summary: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(start.getTime() + i * 86_400_000);
    for (const [wd, uid, h, m] of plan) {
      if (day.getUTCDay() !== wd) continue;
      const s = new Date(day); s.setUTCHours(h, m, 0, 0);
      out.push({ uid, start: { dateTime: s.toISOString() }, end: { dateTime: new Date(s.getTime() + 3600e3).toISOString() }, summary: 'Cleaning' });
    }
  }
  return out;
}

/** The next run of that schedule (what `next_clean` reports). */
const nextScheduled = () => scheduleEvents().map(e => e.start.dateTime).find(t => new Date(t).getTime() > Date.now())
  ?? scheduleEvents(new Date(Date.now() + 7 * 86_400_000))[0].start.dateTime;

/** v3.4: the Prime robot's plans as its calendar answers — 01AAA Mon–Fri
 *  09:00, 01BBB Sat 10:00 (Europe/Berlin); 01CCC is off and has none. */
export function primeScheduleEvents(now = new Date()): { uid: string; start: { dateTime: string }; end: { dateTime: string }; summary: string }[] {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const out: { uid: string; start: { dateTime: string }; end: { dateTime: string }; summary: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(start.getTime() + i * 86_400_000);
    const wd = day.getUTCDay();
    const at = (uid: string, h: number) => { const s = new Date(day); s.setUTCHours(h, 0, 0, 0);
      if (s.getTime() > now.getTime()) out.push({ uid, start: { dateTime: s.toISOString() }, end: { dateTime: new Date(s.getTime() + 3600e3).toISOString() }, summary: 'Cleaning' }); };
    if (wd >= 1 && wd <= 5) at('01AAA', 8);
    if (wd === 6) at('01BBB', 9);
  }
  return out;
}


/** v3.4 b3: the same Classic schedule as Roomba+ 4.9 sends it (`/schedules`,
 *  900 series: one entry a weekday, the id is the day). */
export function legacySchedules(): unknown {
  const day = (id: string, time: string) => ({ id, enabled: true, name: null, days: [id], time, frequency: 'weekly',
    rooms: [], mode: null, pad_wetness: null, switch: null, next_run: null });
  return {
    format: 'classic_legacy', can_create: true, cannot_create_reason: null,
    limits: { one_per_day: true, rooms: false, frequency: ['weekly'], name: false, pad_wetness: false, enabled: false },
    hold: { on: false, source: null, entity_id: 'switch.downstairs_schedule_hold' },
    quiet_hours: [],
    schedules: [day('mon', '08:30'), day('wed', '08:30'), day('fri', '08:30'), day('sat', '10:00')],
  };
}

/** v3.4 b3: the Prime robot's plans as Roomba+ 4.9 sends them, its own. */
export function primeSchedules(): unknown {
  const room = (id: string, name: string) => ({ id: `map1/${id}`, name, kind: 'room' });
  const plan = (id: string, days: string[], time: string, enabled: boolean, rooms: unknown[]) => ({
    id, enabled, name: id === '01AAA' ? 'Weekday mornings' : null, days, time, frequency: 'weekly', rooms,
    mode: id === '01AAA' ? 'vacuum_and_mop' : 'vacuum', pad_wetness: id === '01AAA' ? 2 : null,
    switch: `switch.upstairs_schedule_${id.toLowerCase()}`, next_run: null, robot: 'own', robot_entity: null });
  return {
    format: 'prime', can_create: true, cannot_create_reason: null,
    limits: { one_per_day: false, rooms: true, frequency: ['weekly', 'bi_weekly', 'monthly', 'once'], name: true, pad_wetness: true, enabled: true },
    hold: { on: false, source: null, entity_id: null },
    quiet_hours: [{ start: '22:00', end: '07:00', enabled: true, frequency: 'daily', schedule_id: null }],
    schedules: [
      plan('01AAA', ['mon', 'tue', 'wed', 'thu', 'fri'], '09:00', true, [room('1', 'Kitchen'), room('2', 'Hallway')]),
      plan('01BBB', ['sat'], '10:00', true, [room('3', 'Living room'), room('4', 'Bedroom')]),
      plan('01CCC', ['wed'], '14:00', false, [room('5', 'Office')]),
    ],
  };
}
