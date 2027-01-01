/** v3.0 A2 — robot-model.ts: generation-neutral roles from Classic and Prime. */
import { describe, it, expect } from 'vitest';
import {
  statusRole, errorRole, startCheckRole, roomsRole, primePartsRole, primeDockRole, robotModel,
} from '../src/robot-model';
import { classicI7, primeCombo } from './fixtures/robots';

describe('statusRole', () => {
  it('Classic: phase from the phase sensor, no dock activity', () => {
    const s = statusRole(classicI7(), 'i7');
    expect(s.phase).toBe('charging');
    expect(s.phaseId).toBe('sensor.i7_phase');
    expect(s.dockActivityPhase).toBeNull();
    expect(s.offline).toBe(false);
  });
  it('Prime: dock activity maps onto the matching phase slug', () => {
    const hass = primeCombo([['vacuum.combo', null, 'docked', { friendly_name: 'Combo', dock_activity: 'pad_washing' }]]);
    expect(statusRole(hass, 'combo').dockActivityPhase).toBe('washing_pad');
  });
  it('Prime: unknown dock activity yields null, not a raw slug', () => {
    const hass = primeCombo([['vacuum.combo', null, 'docked', { friendly_name: 'Combo', dock_activity: 'teleporting' }]]);
    expect(statusRole(hass, 'combo').dockActivityPhase).toBeNull();
  });
  it('Prime: cleaning mode and its translating sensor', () => {
    const hass = primeCombo([
      ['vacuum.combo', null, 'cleaning', { friendly_name: 'Combo', cleaning_mode: 'vacuuming_and_mopping' }],
      ['sensor.combo_cleaning_mode', 'prime_cleaning_mode', 'vacuuming_and_mopping'],
    ]);
    const s = statusRole(hass, 'combo');
    expect(s.cleaningMode).toBe('vacuuming_and_mopping');
    expect(s.cleaningModeId).toBe('sensor.combo_cleaning_mode');
  });
  it('Prime: connected off → offline', () => {
    const hass = primeCombo([['binary_sensor.combo_connected', 'connected', 'off']]);
    expect(statusRole(hass, 'combo').offline).toBe(true);
    expect(statusRole(primeCombo(), 'combo').offline).toBe(false);
  });
  it('Classic: connected off does NOT mean offline (it is the local MQTT link)', () => {
    const hass = classicI7([['binary_sensor.i7_connected', 'connected', 'off']]);
    expect(statusRole(hass, 'i7').offline).toBe(false);
  });
});

describe('errorRole', () => {
  it('no error on either generation', () => {
    expect(errorRole(classicI7(), 'i7').active).toBe(false);
    expect(errorRole(primeCombo(), 'combo').active).toBe(false);
  });
  it('Prime: title, description, severity, available modes from the error sensor', () => {
    const hass = primeCombo([['sensor.combo_prime_error', 'error', 'Error 18', {
      error_code: 18, error_title: 'Docking issue', error_description: 'Clear the area around the dock.',
      severity: 'stuck', partially_operable: true, available_modes: ['vacuum'],
    }]]);
    const e = errorRole(hass, 'combo');
    expect(e).toMatchObject({
      active: true, code: '18', title: 'Docking issue', description: 'Clear the area around the dock.',
      severity: 'stuck', partiallyOperable: true, availableModes: ['vacuum'], action: null,
    });
  });
  it('Prime: attributes alone (state unknown) are not an active error', () => {
    const hass = primeCombo([['sensor.combo_prime_error', 'error', 'unknown', { error_code: 18, error_title: 'stale' }]]);
    expect(errorRole(hass, 'combo').active).toBe(false);
  });
  it('Classic: live error from the vacuum, words from last_error_code', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'error', { friendly_name: 'i7', error_code: 15 }],
      ['sensor.i7_last_error_code', 'last_error_code', '15', { description: 'Reboot required', action: 'Restart the robot' }],
    ]);
    expect(errorRole(hass, 'i7')).toMatchObject({ active: true, code: '15', title: 'Reboot required', action: 'Restart the robot' });
  });
  // v3.3: the label in the UI language as title where the integration sends
  // it, the description under it, the help article; https only.
  it('Classic: label as title, description and action under it, the help article', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'error', { friendly_name: 'i7', error_code: 2 }],
      ['sensor.i7_last_error_code', 'last_error_code', '2', {
        label: 'Bürsten reinigen', description: 'Haare blockieren die Bürsten.', action: 'Bürsten herausnehmen und reinigen.',
        help_url: 'https://homesupport.irobot.com/article/0000',
      }],
    ]);
    expect(errorRole(hass, 'i7')).toMatchObject({
      title: 'Bürsten reinigen', description: 'Haare blockieren die Bürsten.',
      action: 'Bürsten herausnehmen und reinigen.', helpUrl: 'https://homesupport.irobot.com/article/0000',
    });
  });
  it('Prime: what to do and the help article when the integration sends them', () => {
    const hass = primeCombo([['sensor.combo_prime_error', 'error', 'Error 44', {
      error_code: 44, error_title: 'Pump blocked', error_description: 'The pump cannot draw water.',
      error_action: 'Rinse the tank.', help_url: 'https://homesupport.irobot.com/article/0044',
    }]]);
    expect(errorRole(hass, 'combo')).toMatchObject({ action: 'Rinse the tank.', helpUrl: 'https://homesupport.irobot.com/article/0044' });
  });
  // Review R6: a Classic error's article from the error sensor where
  // last_error_code has none.
  it('Classic: the help article from the error sensor where last_error_code has none', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'error', { friendly_name: 'i7', error_code: 15 }],
      ['sensor.i7_last_error_code', 'last_error_code', '15', { description: 'Reboot required' }],
      ['sensor.i7_error', 'error', 'Reboot required', { help_url: 'https://homesupport.irobot.com/article/0015' }],
    ]);
    expect(errorRole(hass, 'i7').helpUrl).toBe('https://homesupport.irobot.com/article/0015');
  });
  it('a help link that is not https is not offered', () => {
    for (const url of ['javascript:alert(1)', 'http://example.com/x', 'https://example.com/"onmouseover=x']) {
      const hass = primeCombo([['sensor.combo_prime_error', 'error', 'Error 44', { error_code: 44, help_url: url }]]);
      expect(errorRole(hass, 'combo').helpUrl).toBeNull();
    }
  });
  it('Classic: a stored last error without a live one is not active', () => {
    const hass = classicI7([['sensor.i7_last_error_code', 'last_error_code', '15', { description: 'old' }]]);
    expect(errorRole(hass, 'i7').active).toBe(false);
  });
  it('Classic: stale vacuum error_code after docking is NOT live (error sensor suppresses it)', () => {
    // The firmware keeps cleanMissionStatus.error after a failed run; the
    // `error` sensor reads None while the robot rests (sensor_helpers.py:150).
    const hass = classicI7([
      ['vacuum.i7', null, 'docked', { friendly_name: 'i7', error_code: 1, error: 'Left wheel off floor' }],
      ['sensor.i7_error', 'error', 'unknown'],
    ]);
    expect(errorRole(hass, 'i7').active).toBe(false);
  });
  it('Classic: error sensor live → active, its label as title when last_error_code lags', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'paused', { friendly_name: 'i7', error_code: 7 }],
      ['sensor.i7_error', 'error', 'Wheel stuck'],
      ['sensor.i7_last_error_code', 'last_error_code', '15', { description: 'older one' }],
    ]);
    expect(errorRole(hass, 'i7')).toMatchObject({ active: true, code: '7', title: 'Wheel stuck' });
  });
  it('Classic without an error sensor (older install): vacuum attribute decides', () => {
    const hass = classicI7([['vacuum.i7', null, 'docked', { friendly_name: 'i7', error_code: 7, error: 'Wheel stuck' }]]);
    delete hass.states['sensor.i7_error']; delete hass.entities!['sensor.i7_error'];
    expect(errorRole(hass, 'i7')).toMatchObject({ active: true, code: '7', title: 'Wheel stuck' });
  });
});

describe('startCheckRole', () => {
  it('Classic has no start check role', () => expect(startCheckRole(classicI7(), 'i7')).toBeNull());
  it('Prime not blocked', () => expect(startCheckRole(primeCombo(), 'combo')).toMatchObject({ blocked: false }));
  it('Prime blocked with reason and remaining modes', () => {
    const hass = primeCombo([['binary_sensor.combo_prime_start_blocked', 'prime_start_blocked', 'on',
      { blocked_reason: 'Mop pad missing', available_modes: ['vacuum'] }]]);
    expect(startCheckRole(hass, 'combo')).toEqual({ blocked: true, reason: 'Mop pad missing', availableModes: ['vacuum'] });
  });
  it('unavailable sensor → null (no false "ready")', () => {
    const hass = primeCombo([['binary_sensor.combo_prime_start_blocked', 'prime_start_blocked', 'unavailable']]);
    expect(startCheckRole(hass, 'combo')).toBeNull();
  });
});

describe('roomsRole', () => {
  it('Classic: every option — clean_room takes rooms and zones (zid)', () => {
    const hass = classicI7([['select.i7_cloud_zone_abc', 'cloud_smart_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Hall', 'Rug zone'], is_active_map: true,
      region_icons: { Kitchen: 'mdi:fridge', Hall: 'mdi:door' }, region_areas_m2: { Kitchen: 12 },
    }]]);
    const r = roomsRole(hass, 'i7');
    expect(r.selectId).toBe('select.i7_cloud_zone_abc');
    expect(r.rooms).toEqual(['Kitchen', 'Hall', 'Rug zone']);
    expect(r.areasM2).toEqual({ Kitchen: 12 });
  });
  it('Classic local select without icons: all options are rooms', () => {
    const hass = classicI7([['select.i7_smart_zone_select', 'smart_zone_select', 'A', { options: ['A', 'B'] }]]);
    expect(roomsRole(hass, 'i7').rooms).toEqual(['A', 'B']);
  });
  it('Prime: rooms of OTHER floors are kept; zones on the shown floor are dropped', () => {
    const hass = primeCombo([
      ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
        options: ['Kitchen', 'Couch zone', 'Bedroom', 'Attic zone'],
        segment_map: { Kitchen: 'Ground', 'Couch zone': 'Ground', Bedroom: 'Upstairs', 'Attic zone': 'Upstairs' },
      }],
      ['image.combo_rooms_map', 'rooms_map', 'idle', { rooms: { '1': { name: 'Kitchen' } } }],
    ]);
    // 'Attic zone' cannot be told apart from a room (other floor) — kept.
    expect(roomsRole(hass, 'combo').rooms).toEqual(['Kitchen', 'Bedroom', 'Attic zone']);
  });
  it('Prime: prime_zone_select options ∩ rooms map names, plus floors', () => {
    const hass = primeCombo([
      ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
        options: ['Kitchen', 'Bath', 'Couch zone'], segment_map: { Kitchen: 'Ground', Bath: 'Upstairs' },
        robot_on_map: 'Ground', robot_map_is_live: true,
      }],
      ['image.combo_rooms_map', 'rooms_map', 'idle', { rooms: { '1': { name: 'Kitchen' }, '2': { name: 'Bath' } } }],
    ]);
    const r = roomsRole(hass, 'combo');
    expect(r.rooms).toEqual(['Kitchen', 'Bath']);
    expect(r.floors).toEqual({ Kitchen: 'Ground', Bath: 'Upstairs' });
    expect(r.robotFloor).toBe('Ground');
    expect(r.robotFloorIsLive).toBe(true);
  });
  it('Prime without rooms map: options as they are', () =>
    expect(roomsRole(primeCombo(), 'combo').rooms).toEqual(['Kitchen', 'Bath']));
  it('Prime unavailable select → empty', () => {
    const hass = primeCombo([['select.combo_prime_zone_select', 'prime_zone_select', 'unavailable', {}]]);
    expect(roomsRole(hass, 'combo')).toMatchObject({ selectId: null, rooms: [] });
  });
});

describe('primePartsRole', () => {
  const parts = primeCombo([
    ['sensor.combo_prime_part_filter', 'prime_part_filter', '30', {
      friendly_name: 'Combo Filter', unit_of_measurement: 'h', category: 'replacement', count_used: 90, raw_count_remaining: 30,
    }],
    ['sensor.combo_prime_part_dock_clean', 'prime_part_dock_clean', '12', {
      friendly_name: 'Combo Dock cleaning', unit_of_measurement: 'd', category: 'maintenance', count_used: 12, raw_count_remaining: 18,
    }],
    ['sensor.combo_prime_part_gone', 'prime_part_gone', 'unavailable', {}],
  ]);
  const list = primePartsRole(parts, 'combo');

  it('lists live parts sorted by label, device name stripped', () =>
    expect(list.map(p => p.label)).toEqual(['Dock cleaning', 'Filter']));
  it('replacement part: percentage of life left', () =>
    expect(list.find(p => p.label === 'Filter')).toMatchObject({ remaining: 30, unit: 'h', pct: 25 }));
  it('maintenance part: no percentage (counts since last done)', () =>
    expect(list.find(p => p.label === 'Dock cleaning')?.pct).toBeNull());
  it('Classic: none', () => expect(primePartsRole(classicI7(), 'i7')).toEqual([]));
});

describe('primeDockRole', () => {
  it('Classic: null', () => expect(primeDockRole(classicI7(), 'i7')).toBeNull());
  it('Prime: collects what the dock offers', () => {
    const hass = primeCombo([
      ['sensor.combo_prime_dock_status', 'prime_dock_status', 'idle'],
      ['button.combo_prime_wash_pad', 'prime_wash_pad', 'unknown'],
      ['switch.combo_prime_pad_dry', 'prime_pad_dry', 'off'],
    ]);
    expect(primeDockRole(hass, 'combo')).toMatchObject({
      statusId: 'sensor.combo_prime_dock_status',
      tankLevelId: 'sensor.combo_prime_dock_tank_level',
      emptyBinButton: 'button.combo_prime_empty_bin',
      washPadButton: 'button.combo_prime_wash_pad',
      padDrySwitch: 'switch.combo_prime_pad_dry',
      padWashId: null,
    });
  });
  it('unavailable entities are left out', () => {
    const hass = primeCombo([['button.combo_prime_empty_bin', 'prime_empty_bin', 'unavailable']]);
    expect(primeDockRole(hass, 'combo')?.emptyBinButton).toBeNull();
  });
});

describe('robotModel', () => {
  it('aggregates per generation', () => {
    const c = robotModel(classicI7(), 'i7');
    const p = robotModel(primeCombo(), 'combo');
    expect(c.generation).toBe('classic');
    expect(p.generation).toBe('prime');
    expect(c.favorites.map(f => f.name)).toEqual(['Kitchen quick']);
    expect(p.favorites.map(f => f.favoriteId)).toEqual(['42']);
    expect(c.dock).toBeNull();
    expect(p.dock).not.toBeNull();
  });
});

// ── I13 (integration 4.2.20): Prime select marks rooms and zones ─────────
describe('roomsRole — I13 segment_type', () => {
  const sel = (segment_type?: Record<string, string>) => primeCombo([
    ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Couch zone', 'Bedroom', 'Attic zone'],
      segment_map: { Kitchen: 'Ground', 'Couch zone': 'Ground', Bedroom: 'Upstairs', 'Attic zone': 'Upstairs' },
      ...(segment_type ? { segment_type } : {}),
    }],
    ['image.combo_rooms_map', 'rooms_map', 'idle', { rooms: { '1': { name: 'Kitchen' } } }],
  ]);
  it('zones on every floor are dropped, rooms kept', () =>
    expect(roomsRole(sel({ Kitchen: 'room', 'Couch zone': 'zone', Bedroom: 'room', 'Attic zone': 'zone' }), 'combo').rooms)
      .toEqual(['Kitchen', 'Bedroom']));
  it('a name segment_type does not cover falls back to the heuristic', () =>
    expect(roomsRole(sel({ Kitchen: 'room', 'Couch zone': 'zone' }), 'combo').rooms).toEqual(['Kitchen', 'Bedroom', 'Attic zone']));
  it('negative control: without segment_type the other floor\'s zone cannot be told apart', () =>
    expect(roomsRole(sel(), 'combo').rooms).toContain('Attic zone'));
  it('segment_type alone (no rooms map yet) still separates', () => {
    const hass = sel({ Kitchen: 'room', 'Couch zone': 'zone', Bedroom: 'room', 'Attic zone': 'zone' });
    delete hass.states['image.combo_rooms_map']; delete hass.entities!['image.combo_rooms_map'];
    expect(roomsRole(hass, 'combo').rooms).toEqual(['Kitchen', 'Bedroom']);
  });
});

// ── v3.1 (B5) — connectivity, readiness, battery, clean options ──────────
import { connectivityRole, readinessRole, batteryRole, cleanOptionsRole } from '../src/robot-model';
import { makeHass, st } from './helpers';

describe('connectivityRole', () => {
  const n = 'roomba';
  it('ok without signals', () => expect(connectivityRole(makeHass({ 'vacuum.roomba': st('docked') }), n).state).toBe('ok'));
  it('no contact from the phase', () =>
    expect(connectivityRole(makeHass({ 'vacuum.roomba': st('docked'), 'sensor.roomba_phase': st('no_contact') }), n).state).toBe('no_contact'));
  it('Classic: MQTT stale → robot offline, before a lost cloud', () =>
    expect(connectivityRole(makeHass({ 'vacuum.roomba': st('docked'), 'binary_sensor.roomba_mqtt_stale': st('on'), 'binary_sensor.roomba_cloud_connected': st('off') }), n).state).toBe('robot_offline'));
  it('Classic: only the cloud gone', () =>
    expect(connectivityRole(makeHass({ 'vacuum.roomba': st('docked'), 'binary_sensor.roomba_cloud_connected': st('off') }), n).state).toBe('cloud_offline'));
  it('Prime: connected off → no contact; health error → cloud offline', () => {
    expect(connectivityRole(primeCombo([['binary_sensor.combo_connected', 'connected', 'off']]), 'combo').state).toBe('no_contact');
    expect(connectivityRole(primeCombo([['sensor.combo_prime_connection_health', 'prime_connection_health', 'error']]), 'combo').state).toBe('cloud_offline');
  });
});

describe('readinessRole', () => {
  const n = 'roomba';
  const r = (states: Record<string, ReturnType<typeof st>>) => readinessRole(makeHass({ 'vacuum.roomba': st('docked'), ...states }), n);
  it('bin sensors decide; readiness only without them', () => {
    expect(r({ 'binary_sensor.roomba_bin_full': st('on') }).bin).toBe('full');
    expect(r({ 'binary_sensor.roomba_bin_present': st('off'), 'binary_sensor.roomba_bin_full': st('on') }).bin).toBe('missing');
    expect(r({ 'sensor.roomba_readiness': st('bin_full') }).bin).toBe('full');
    // A map refresh interleaves `saving_map`; the bin sensor says off → no flap.
    expect(r({ 'binary_sensor.roomba_bin_full': st('off'), 'sensor.roomba_readiness': st('bin_full') }).bin).toBeNull();
    expect(r({ 'binary_sensor.roomba_bin_full': st('unavailable') }).bin).toBeNull();
  });
  it('a Classic start waiting for blocking sensors; maintenance due', () => {
    const x = r({ 'binary_sensor.roomba_start_blocked': st('on'), 'binary_sensor.roomba_maintenance_due': st('on') });
    expect(x.startQueued).toBe(true);
    expect(x.maintenanceDue).toBe(true);
  });
  it('why the robot will not take a mission yet (4.9.0b6): map, settle, robot', () => {
    const rfm = (state: string, waiting_for: string | null) =>
      r({ 'binary_sensor.roomba_ready_for_mission': st(state, { waiting_for }) }).handoff;
    expect(rfm('off', 'map')).toBe('map');
    expect(rfm('off', 'settle')).toBe('settle');
    expect(rfm('off', 'robot')).toBe('robot');
    // In a mission or off the dock the header says so already.
    expect(rfm('off', 'mission')).toBeNull();
    expect(rfm('off', 'dock')).toBeNull();
    expect(rfm('on', null)).toBeNull();
    expect(rfm('unavailable', null)).toBeNull();
  });
  it('I34: waiting_start on the vacuum — a waiting start, and whether Roomba+ can wait at all', () => {
    const ws = { waiting_for: 'battery', needed_battery: 62, rooms: ['Kitchen'], since: '2026-12-11T12:30:00+00:00', until: '2026-12-11T14:30:00+00:00' };
    const on = r({ 'vacuum.roomba': st('docked', { waiting_start: ws }) });
    expect(on.waitingStart).toEqual({ waitingFor: 'battery', neededBattery: 62, rooms: ['Kitchen'], until: '2026-12-11T14:30:00+00:00' });
    expect(on.canWait).toBe(true);
    const none = r({ 'vacuum.roomba': st('docked', { waiting_start: null }) });
    expect(none.waitingStart).toBeNull();
    expect(none.canWait).toBe(true);
    const old = r({});
    expect(old.waitingStart).toBeNull();
    expect(old.canWait).toBe(false);
    // The sensors' queue: no battery.
    expect(r({ 'vacuum.roomba': st('docked', { waiting_start: { ...ws, waiting_for: 'blocking_sensors', needed_battery: null } }) }).waitingStart?.neededBattery).toBeNull();
  });
  it('I34: a waiting start given up in the last ten minutes, not one somebody ended', () => {
    const now = Date.parse('2026-12-11T15:00:00Z');
    const ev = (reason: string, at: string) => readinessRole(makeHass({
      'vacuum.roomba': st('docked'),
      'event.roomba_command': st(at, { event_type: 'start_timeout', reason, needed_battery: 62, battery: 40 }),
    }), n, undefined, now).startGaveUp;
    expect(ev('max_wait', '2026-12-11T14:55:00Z')).toBe('max_wait');
    expect(ev('start_failed', '2026-12-11T14:55:00Z')).toBe('start_failed');
    expect(ev('cancelled', '2026-12-11T14:55:00Z')).toBeNull();
    expect(ev('mission_started', '2026-12-11T14:55:00Z')).toBeNull();
    expect(ev('max_wait', '2026-12-11T14:45:00Z')).toBeNull();
    expect(readinessRole(makeHass({ 'vacuum.roomba': st('docked'),
      'event.roomba_command': st('2026-12-11T14:55:00Z', { event_type: 'start_waiting' }) }), n, undefined, now).startGaveUp).toBeNull();
  });
  it('4.9.0b6 says robot while the map is saved or loaded: that is the map', () => {
    const rfm = (readiness: string) => r({
      'binary_sensor.roomba_ready_for_mission': st('off', { waiting_for: 'robot' }),
      'sensor.roomba_readiness': st(readiness),
    }).handoff;
    expect(rfm('saving_map')).toBe('map');
    expect(rfm('downloading_map')).toBe('map');
    expect(rfm('lid_open')).toBe('robot');
  });
  it('before 4.9.0b6: map_saving, only where ready_for_mission is absent', () => {
    expect(r({ 'binary_sensor.roomba_map_saving': st('on') }).handoff).toBe('map');
    expect(r({ 'binary_sensor.roomba_map_saving': st('off') }).handoff).toBeNull();
    expect(r({}).handoff).toBeNull();
    // With 4.9.0b6 its sensor decides: the save may be over, the load not.
    expect(r({ 'binary_sensor.roomba_map_saving': st('on'), 'binary_sensor.roomba_ready_for_mission': st('on', { waiting_for: null }) }).handoff).toBeNull();
    expect(r({ 'binary_sensor.roomba_map_saving': st('off'), 'binary_sensor.roomba_ready_for_mission': st('off', { waiting_for: 'map' }) }).handoff).toBe('map');
  });
  it('another not-ready state is reported with its entity; ready and bin states are not', () => {
    expect(r({ 'sensor.roomba_readiness': st('lid_open') }).notReady).toEqual({ slug: 'lid_open', entityId: 'sensor.roomba_readiness' });
    for (const s of ['ready', 'none', 'bin_full', 'no_bin', 'unknown']) expect(r({ 'sensor.roomba_readiness': st(s) }).notReady).toBeNull();
  });
  it('Prime: the start block only while on', () => {
    expect(readinessRole(primeCombo([['binary_sensor.combo_prime_start_blocked', 'prime_start_blocked', 'on', { blocked_reason: 'Lifted' }]]), 'combo').startBlock?.reason).toBe('Lifted');
    expect(readinessRole(primeCombo([['binary_sensor.combo_prime_start_blocked', 'prime_start_blocked', 'off']]), 'combo').startBlock).toBeNull();
  });
});

describe('batteryRole', () => {
  it('from the battery sensor, else the vacuum attribute; clamped and rounded', () => {
    expect(batteryRole(makeHass({ 'vacuum.roomba': st('docked'), 'sensor.roomba_battery': st('61.4') }), 'roomba')?.level).toBe(61);
    expect(batteryRole(makeHass({ 'vacuum.roomba': st('docked', { battery_level: 77 }) }), 'roomba')?.level).toBe(77);
    expect(batteryRole(makeHass({ 'vacuum.roomba': st('docked') }), 'roomba')).toBeNull();
  });
  it('charging from the phase', () =>
    expect(batteryRole(makeHass({ 'vacuum.roomba': st('docked'), 'sensor.roomba_battery': st('40'), 'sensor.roomba_phase': st('charging') }), 'roomba')?.charging).toBe(true));
});

describe('cleanOptionsRole', () => {
  it('passes, switches and carpet boost where they exist; an unavailable carpet boost is absent', () => {
    const o = cleanOptionsRole(makeHass({
      'vacuum.roomba': st('docked'),
      'select.roomba_cleaning_passes': st('auto'),
      'switch.roomba_edge_clean': st('on'),
      'switch.roomba_gentle_mode': st('off'),
      'select.roomba_carpet_boost_select': st('unavailable'),
    }), 'roomba');
    expect(o.passes?.state).toBe('auto');
    expect(o.switches.map(s => [s.key, s.on])).toEqual([['edge_clean', true], ['gentle_mode', false]]);
    expect(o.carpetBoost).toBeNull();
  });
});

// ── v3.2 (R1, R2): segments and per-run options ───────────────────────────
import { segmentsRole } from '../src/robot-model';
import { emptyDraft, forRun } from '../src/clean-draft';
describe('segmentsRole', () => {
  it('Classic: rooms in order, each followed by its zones; zones without a room at the end; ids from the rooms map', () => {
    const hass = makeHass({
      'vacuum.roomba': st('docked'),
      'select.roomba_smart_zone_select': st('Kitchen', {
        options: ['Kitchen', 'Hall', 'Under table', 'Rug'],
        segment_type: { Kitchen: 'room', Hall: 'room', 'Under table': 'zone', Rug: 'zone' },
        zone_room: { 'Under table': 'Kitchen' },
        region_areas_m2: { Kitchen: 12 },
      }),
      'image.roomba_rooms_map': st('idle', { rooms: { '7': { name: 'Kitchen' } } }),
    });
    const r = segmentsRole(hass, 'roomba');
    expect(r.zonesWithRooms).toBe(true);
    expect(r.segments.map(s => [s.name, s.kind, s.parent])).toEqual([
      ['Kitchen', 'room', null], ['Under table', 'zone', 'Kitchen'], ['Hall', 'room', null], ['Rug', 'zone', null],
    ]);
    expect(r.segments[0].key).toBe('id:7');
    expect(r.segments[2].key).toBe('name:Hall');
    expect(r.segments[0].areaM2).toBe(12);
  });

  it('Prime: zones as their own group, only the floor the robot is on', () => {
    const r = segmentsRole(primeCombo([['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Office', 'Carpet'],
      segment_type: { Kitchen: 'room', Office: 'room', Carpet: 'zone' },
      segment_map: { Kitchen: 'Ground', Carpet: 'Ground', Office: 'Upstairs' },
      robot_on_map: 'Ground',
    }]]), 'combo');
    expect(r.zonesWithRooms).toBe(false);
    expect(r.segments.map(s => [s.name, s.kind])).toEqual([['Kitchen', 'room'], ['Carpet', 'zone']]);
  });

  it('v3.3 — integration 4.8 (I19, I20): a Prime run mixes rooms and zones, zones sit under their room', () => {
    const rows = [['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Office', 'Carpet', 'Hall rug'],
      segment_type: { Kitchen: 'room', Office: 'room', Carpet: 'zone', 'Hall rug': 'zone' },
      zone_room: { Carpet: 'Office' },
    }]] as Parameters<typeof primeCombo>[0];
    const r = segmentsRole(primeCombo(rows), 'combo', undefined, { primeMixed: true });
    expect(r.zonesWithRooms).toBe(true);
    expect(r.segments.map(s => [s.name, s.parent])).toEqual([['Kitchen', null], ['Office', null], ['Carpet', 'Office'], ['Hall rug', null]]);
    // Negative control: before 4.8 the same select keeps zones apart.
    const old = segmentsRole(primeCombo(rows), 'combo');
    expect(old.zonesWithRooms).toBe(false);
    expect(old.segments.find(s => s.name === 'Carpet')?.parent).toBeNull();
  });

  // Two floors: both have a room 1, and both have a Hall.
  const twoFloors = (floor: string | null, withIds: boolean, mapRooms: Record<string, { name: string }>) => {
    const floors = { Kitchen: 'Ground', 'Hall (Ground)': 'Ground', Bath: 'Upstairs', 'Hall (Upstairs)': 'Upstairs' };
    return segmentsRole(primeCombo([
      ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
        options: Object.keys(floors), segment_type: Object.fromEntries(Object.keys(floors).map(x => [x, 'room'])),
        segment_map: floors, robot_on_map: floor,
        ...(withIds ? { segment_id: { Kitchen: 'g/1', 'Hall (Ground)': 'g/2', Bath: 'u/1', 'Hall (Upstairs)': 'u/2' } } : {}) }],
      ['image.combo_rooms_map', 'rooms_map', 'idle', { rooms: mapRooms }],
    ]), 'combo');
  };

  it.each([true, false])('a room picked on one floor is not the room of that number on the next (segment_id: %s)', (withIds) => {
    const ground = twoFloors('Ground', withIds, { 1: { name: 'Kitchen' }, 2: { name: 'Hall' } });
    const up = twoFloors('Upstairs', withIds, { 1: { name: 'Bath' }, 2: { name: 'Hall' } });
    const keys = new Set(ground.segments.map(s => s.key));
    expect(ground.segments).toHaveLength(2);
    expect(up.segments.filter(s => keys.has(s.key))).toEqual([]);
  });

  it('with segment_id the key does not wait for the rooms map', () => {
    expect(twoFloors('Ground', true, {}).segments.map(s => s.key))
      .toEqual(twoFloors('Ground', true, { 1: { name: 'Kitchen' } }).segments.map(s => s.key));
  });

  it('a floor chosen in Roomba+ while the robot was last seen on another: its rooms are offered', () => {
    const r = segmentsRole(primeCombo([['select.combo_prime_zone_select', 'prime_zone_select', 'Bath', {
      // The rug: a zone whose floor Roomba+ does not know.
      options: ['Bath', 'Rug'], segment_type: { Bath: 'room', Rug: 'zone' }, segment_map: { Bath: 'Upstairs' }, robot_on_map: 'Ground', segment_id: { Bath: 'u/1', Rug: 'zid_7' } }]]), 'combo');
    expect(r.segments.map(s => s.name)).toEqual(['Bath', 'Rug']);
  });

  it('a room really called "Hall (Ground)" keeps its name', () => {
    expect(twoFloors('Ground', true, { 2: { name: 'Hall (Ground)' } }).segments.map(s => s.name)).toContain('Hall (Ground)');
  });

  it('a name both floors have: the map\'s name here, sent by its id; its label where both are offered', () => {
    const here = twoFloors('Ground', true, {}).segments;
    expect(here.map(s => [s.name, s.send])).toEqual([['Kitchen', undefined], ['Hall', 'g/2']]);
    expect(twoFloors(null, true, {}).segments.map(s => [s.name, s.send])).toEqual([
      ['Kitchen', undefined], ['Hall (Ground)', 'g/2'], ['Bath', undefined], ['Hall (Upstairs)', 'u/2']]);
  });

  it('nothing without a room select', () => {
    expect(segmentsRole(makeHass({ 'vacuum.roomba': st('docked') }), 'roomba').segments).toEqual([]);
  });
});

describe('cleanOptionsRole.run', () => {
  it('Prime: the modes the cleaning-mode select offers, the current one, two passes from the switch', () => {
    const o = cleanOptionsRole(primeCombo([
      ['select.combo_prime_cleaning_mode', 'prime_cleaning_mode', 'vacuum_and_mop', { options: ['vacuum', 'mop', 'vacuum_and_mop'] }],
      ['switch.combo_prime_two_pass', 'prime_two_pass', 'off'],
    ]), 'combo');
    expect(o.run.modes).toEqual(['vacuum', 'mop', 'vacuum_and_mop']);
    expect(o.run.currentMode).toBe('vacuum_and_mop');
    expect(o.run.twoPass).toBe(true);
    expect(o.run.twoPassNow).toBe(false);
    expect(o.run.wetness).toBe(false);          // clean_room's pad_wetness is Classic only
    expect(o.run.smartScrub).toBe(true);        // it mops
  });

  // v3.4 b4 (#67): suction and wetness for this run on Prime.
  it('Prime suction: the select\'s own levels, offered with two or more; none, or one (Roomba+ 4.9.0b2 makes no select), is no choice', () => {
    const run = (options: string[] | null, state = 'normal') => {
      const hass = primeCombo(options ? [['select.combo_prime_suction_level', 'prime_suction_level', state, { options }]] : []);
      return cleanOptionsRole(hass, 'combo').run.suction;
    };
    expect(run(['low', 'light', 'normal', 'deep'])).toEqual({ id: 'select.combo_prime_suction_level', options: ['low', 'light', 'normal', 'deep'], now: 'normal' });
    expect(run(['light', 'normal', 'deep', 'bogus'], 'bogus')).toEqual({ id: 'select.combo_prime_suction_level', options: ['light', 'normal', 'deep'], now: null });
    expect(run(['normal'])).toBeNull();
    expect(run(null)).toBeNull();
  });
  it('Prime wetness (I32): from pad_wetness_levels — 2 or more, at most 3; 0, 1 or not reported is no choice', () => {
    const run = (levels: unknown) => {
      const hass = primeCombo([['select.combo_prime_pad_wetness', 'prime_pad_wetness', '2', { options: ['1', '2', '3'] }]]);
      hass.states['vacuum.combo'] = { ...hass.states['vacuum.combo'], attributes: { ...hass.states['vacuum.combo'].attributes, pad_wetness_levels: levels } };
      const r = cleanOptionsRole(hass, 'combo').run;
      return [r.wetness, r.wetnessLevels, r.wetnessNow];
    };
    expect(run(3)).toEqual([true, 3, '2']);
    expect(run(5)).toEqual([true, 3, '2']);
    expect(run(2)).toEqual([true, 2, '2']);
    expect(run(1)).toEqual([false, 0, null]);
    expect(run(null)).toEqual([false, 0, null]);
    expect(run(undefined)).toEqual([false, 0, null]);
  });

  it('I23: no smart scrub where the integration says the robot cannot (smart_scrub_supported false); null or missing keeps it', () => {
    const rows = (): Parameters<typeof primeCombo>[0] => [
      ['select.combo_prime_cleaning_mode', 'prime_cleaning_mode', 'vacuum_and_mop', { options: ['vacuum', 'mop', 'vacuum_and_mop'] }],
    ];
    const withAttr = (v: boolean | null) => {
      const hass = primeCombo(rows());
      hass.states['vacuum.combo'] = { ...hass.states['vacuum.combo'], attributes: { ...hass.states['vacuum.combo'].attributes, smart_scrub_supported: v } };
      return cleanOptionsRole(hass, 'combo').run.smartScrub;
    };
    expect(withAttr(false)).toBe(false);
    expect(withAttr(true)).toBe(true);
    expect(withAttr(null)).toBe(true);
  });

  it('Classic vacuum: no modes; passes select → two passes; Classic combo: all four modes and wetness', () => {
    const vac = cleanOptionsRole(makeHass({ 'vacuum.roomba': st('docked'), 'select.roomba_cleaning_passes': st('Two passes') }), 'roomba');
    expect(vac.run.modes).toEqual([]);
    expect(vac.run.twoPass).toBe(true);
    expect(vac.run.twoPassNow).toBe(true);
    expect(vac.run.smartScrub).toBe(false);     // a vacuum has nothing to scrub with
    const combo = cleanOptionsRole(makeHass({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_mop_pad': st('reusable'),
      'sensor.roomba_brush_remaining_hours': st('120'),
      'sensor.roomba_part_edge_brush': st('90'),
      'select.roomba_reusable_pad_wetness': st('2'),
    }), 'roomba');
    // A Braava has the same but for the side brush: nothing to choose.
    const braava = cleanOptionsRole(makeHass({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_mop_pad': st('reusable'),
      'sensor.roomba_brush_remaining_hours': st('120'),
      'select.roomba_reusable_pad_wetness': st('2'),
    }), 'roomba');
    expect(braava.run.modes).toEqual([]);
    expect(braava.run.currentMode).toBe('mop');
    expect(braava.run.wetness).toBe(true);
    expect(combo.run.modes).toEqual(['vacuum', 'mop', 'vacuum_and_mop', 'vacuum_then_mop']);
    expect(combo.run.wetness).toBe(true);
    expect(combo.run.wetnessNow).toBe('2');
  });

  it('a Braava whose mode select says it vacuums is sent "mop", and is offered its wetness', () => {
    const run = (mode: string) => cleanOptionsRole(makeHass({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_mop_pad': st('reusable'),
      'select.roomba_prime_cleaning_mode': st(mode, { options: ['vacuum', 'mop', 'vacuum_and_mop', 'vacuum_then_mop'] }),
      'select.roomba_reusable_pad_wetness': st('2'),
    }), 'roomba').run;
    const wet = { ...emptyDraft().options, wetness: '3' as const };
    expect(forRun(wet, run('vacuum'))).toMatchObject({ mode: 'mop', wetness: '3' });
    expect(forRun(wet, run('mop'))).toMatchObject({ mode: null, wetness: '3' });
  });

  it('a Combo whose side brush sensor is disabled is no Braava: it has a bin', () => {
    const run = cleanOptionsRole(makeHass({
      'vacuum.roomba': st('docked'), 'sensor.roomba_mop_pad': st('reusable'), 'binary_sensor.roomba_bin_present': st('on'),
      'select.roomba_prime_cleaning_mode': st('vacuum', { options: ['vacuum', 'mop'] }),
    }), 'roomba').run;
    expect(run).toMatchObject({ modes: ['vacuum', 'mop'], currentMode: 'vacuum', sendMode: null });
  });

  // The passes select's states are the integration's option strings
  // (select.py OPT_*): "Auto", "One pass", "Two passes" — not slugs.
  it('"as set" reads the passes select\'s real states; Auto is neither', () => {
    const now = (state: string) => cleanOptionsRole(makeHass({ 'vacuum.roomba': st('docked'), 'select.roomba_cleaning_passes': st(state) }), 'roomba').run.twoPassNow;
    expect(now('Two passes')).toBe(true);
    expect(now('One pass')).toBe(false);
    expect(now('Auto')).toBeNull();
  });

  // Integration 4.8.0b4 (I26): the options are keys.
  it('"as set" reads the keys from integration 4.8.0b4', () => {
    const now = (state: string) => cleanOptionsRole(makeHass({ 'vacuum.roomba': st('docked'), 'select.roomba_cleaning_passes': st(state) }), 'roomba').run.twoPassNow;
    expect(now('two_passes')).toBe(true);
    expect(now('one_pass')).toBe(false);
    expect(now('auto')).toBeNull();
  });

  it('an unavailable cleaning-mode select offers no modes', () => {
    const o = cleanOptionsRole(primeCombo([['select.combo_prime_cleaning_mode', 'prime_cleaning_mode', 'unavailable', { options: ['vacuum', 'mop'] }]]), 'combo');
    expect(o.run.modes).toEqual([]);
  });
});
