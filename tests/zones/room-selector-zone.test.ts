import { describe, it, expect } from 'vitest';
import { renderRoomSelectorZone, RoomSelectorProps } from '../../src/zones/room-selector-zone';
import { makeHass, defaultCaps, fullCaps, baseConfig, st } from '../helpers';
import type { RobotCapabilities } from '../../src/types';

const n = 'roomba';

function props(
  caps: Partial<RobotCapabilities> = {},
  states: Record<string, ReturnType<typeof st>> = {},
  overrides: Partial<RoomSelectorProps> = {},
): RoomSelectorProps {
  return {
    hass: makeHass(states),
    config: baseConfig,
    caps: { ...defaultCaps, ...caps },
    robotName: n,
    selectedRooms: new Set(),
    passes: 'Auto',
    isSending: false,
    sendError: null,
    settingsPanelOpen: false,
    ...overrides,
  };
}

describe('renderRoomSelectorZone() — visibility', () => {
  it('returns empty string when !caps.hasSmartZones', () =>
    expect(renderRoomSelectorZone(props())).toBe(''));

  // v2.0.2 bug fix (confirmed against integration source): roomba_plus.clean_room
  // throws a ServiceValidationError for any robot where map_capability != SMART.
  // hasZones alone (true for EITHER smart_zone_select OR zone_select) used to
  // gate this function, letting an EPHEMERAL robot's zone_select render the
  // full multi-select "Clean selected rooms" flow — a promise the service call
  // would then break on tap. Confirm EPHEMERAL's zone_select alone, without
  // hasSmartZones, is correctly rejected.
  it('returns empty string for EPHEMERAL: hasZones true via zone_select but hasSmartZones false', () => {
    const p = props(
      { hasZones: true, hasSmartZones: false },
      { [`select.${n}_zone_select`]: st('Kitchen', { options: ['Kitchen', 'Hallway'] }) },
    );
    expect(renderRoomSelectorZone(p)).toBe('');
  });

  it('returns empty string when show_rooms: false', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, {}, { config: { ...baseConfig, show_rooms: false } });
    expect(renderRoomSelectorZone(p)).toBe('');
  });

  it('returns empty string when selector entity missing', () =>
    expect(renderRoomSelectorZone(props({ hasZones: true, hasSmartZones: true }))).toBe(''));

  it('returns empty string when options array is empty', () => {
    const p = props(
      { hasZones: true, hasSmartZones: true },
      { [`select.${n}_smart_zone_select`]: st('none', { options: [] }) },
    );
    expect(renderRoomSelectorZone(p)).toBe('');
  });
});

describe('renderRoomSelectorZone() — room chips', () => {
  const zoneStates = {
    [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen', 'Hallway', 'Bedroom'] }),
  };

  it('renders a chip for each option', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, zoneStates);
    const html = renderRoomSelectorZone(p);
    expect(html).toContain('Kitchen');
    expect(html).toContain('Hallway');
    expect(html).toContain('Bedroom');
  });

  it('selected room has --selected class', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, zoneStates, {
      selectedRooms: new Set(['Kitchen']),
    });
    expect(renderRoomSelectorZone(p)).toContain('rpc-room-chip--selected');
  });

  it('unselected room does not have --selected class', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, zoneStates);
    const html = renderRoomSelectorZone(p);
    expect(html).not.toContain('rpc-room-chip--selected');
  });

  it('selected count badge shown when rooms selected', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, zoneStates, {
      selectedRooms: new Set(['Kitchen', 'Hallway']),
    });
    expect(renderRoomSelectorZone(p)).toContain('2 selected');
  });

  it('escapes room names with special chars', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, {
      [`select.${n}_smart_zone_select`]: st('Living', { options: ['Living & Dining'] }),
    });
    const html = renderRoomSelectorZone(p);
    expect(html).toContain('Living &amp; Dining');
    expect(html).not.toContain('Living & Dining');
  });
});

describe('renderRoomSelectorZone() — passes selector (Wave A2)', () => {
  const states = {
    [`select.${n}_smart_zone_select`]: st('K', { options: ['K'] }),
    [`select.${n}_cleaning_passes`]:   st('Auto', { options: ['Auto', 'One pass', 'Two passes'] }),
  };

  it('passes row shown when entity exists', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, states);
    expect(renderRoomSelectorZone(p)).toContain('Passes:');
  });

  it('active chip matches passes state', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, states, { passes: '×2' });
    const html = renderRoomSelectorZone(p);
    expect(html).toContain('rpc-pass-chip--selected');
  });

  it('passes row hidden when entity absent', () => {
    const p = props({ hasZones: true, hasSmartZones: true }, { [`select.${n}_smart_zone_select`]: st('K', { options: ['K'] }) });
    expect(renderRoomSelectorZone(p)).not.toContain('Passes:');
  });
});

describe('renderRoomSelectorZone() — repeat last (Wave A1)', () => {
  const base = { [`select.${n}_smart_zone_select`]: st('K', { options: ['K'] }) };
  const caps = { hasZones: true, hasSmartZones: true };

  it('repeat button shown when entity available', () => {
    const p = props(caps, {
      ...base,
      [`button.${n}_repeat_mission`]: st('unknown'),
    });
    expect(renderRoomSelectorZone(p)).toContain('Repeat last');
  });

  it('repeat button hidden when entity unavailable', () => {
    const p = props(caps, {
      ...base,
      [`button.${n}_repeat_mission`]: st('unavailable'),
    });
    expect(renderRoomSelectorZone(p)).not.toContain('Repeat last');
  });

  it('repeat button hidden when entity missing', () => {
    const p = props(caps, base);
    expect(renderRoomSelectorZone(p)).not.toContain('Repeat last');
  });
});

describe('renderRoomSelectorZone() — Wave B3 settings panel', () => {
  const base = { [`select.${n}_smart_zone_select`]: st('K', { options: ['K'] }) };
  const caps = { hasZones: true, hasSmartZones: true };

  it('settings row hidden when no setting entities', () => {
    const p = props(caps, base);
    expect(renderRoomSelectorZone(p)).not.toContain('rpc-settings-row');
  });

  it('settings row shown when edge_clean entity exists', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('on'),
    });
    expect(renderRoomSelectorZone(p)).toContain('rpc-settings-row');
    expect(renderRoomSelectorZone(p)).toContain('Settings');
  });

  it('settings panel hidden when settingsPanelOpen=false', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('on'),
    });
    expect(renderRoomSelectorZone(p)).not.toContain('rpc-settings-panel');
  });

  it('settings panel shown when settingsPanelOpen=true', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('on'),
    }, { settingsPanelOpen: true });
    expect(renderRoomSelectorZone(p)).toContain('rpc-settings-panel');
  });

  it('edge clean ● when on', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('on'),
    }, { settingsPanelOpen: true });
    const html = renderRoomSelectorZone(p);
    expect(html).toContain('rpc-setting-on');
    expect(html).toContain('●');
  });

  it('edge clean ○ when off', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('off'),
    }, { settingsPanelOpen: true });
    const html = renderRoomSelectorZone(p);
    expect(html).not.toContain('rpc-setting-on');
    expect(html).toContain('○');
  });

  it('carpet boost cycle button shows current value', () => {
    const p = props(caps, {
      ...base,
      [`select.${n}_carpet_boost_select`]: st('Boost', { options: ['Auto', 'Boost', 'Off'] }),
    }, { settingsPanelOpen: true });
    const html = renderRoomSelectorZone(p);
    expect(html).toContain('Boost <span aria-hidden="true">▼</span>');
    expect(html).toContain('data-cycle-entity');
  });

  it('always_finish entity hidden when absent from panel', () => {
    const p = props(caps, {
      ...base,
      [`switch.${n}_edge_clean`]: st('on'),
    }, { settingsPanelOpen: true });
    expect(renderRoomSelectorZone(p)).not.toContain('Always finish');
  });
});

describe('renderRoomSelectorZone() — F5 room chip icons', () => {
  const smartStates = {
    'select.roomba_smart_zone_select': {
      entity_id: 'select.roomba_smart_zone_select',
      state: 'Kitchen',
      attributes: {
        options: ['Kitchen', 'Bedroom', 'Unknown Room'],
        region_icons: { Kitchen: 'silverware-fork-knife', Bedroom: 'bed' },
      },
      last_changed: '2025-05-14T10:00:00Z',
      last_updated: '2025-05-14T10:00:00Z',
    },
  };

  it('renders emoji icon from MDI_TO_EMOJI for mapped icon', () => {
    const html = renderRoomSelectorZone({
      hass: makeHass(smartStates),
      config: baseConfig,
      caps: { ...fullCaps, hasSmartZones: true },
      robotName: 'roomba',
      selectedRooms: new Set(),
      passes: 'Auto',
      isSending: false, sendError: null,
      settingsPanelOpen: false,
    });
    expect(html).toContain('<span aria-hidden="true">🍽️</span> Kitchen');
    expect(html).toContain('<span aria-hidden="true">🛏️</span> Bedroom');
  });

  it('renders fallback 📍 for unknown MDI icon', () => {
    const states = {
      'select.roomba_smart_zone_select': {
        ...smartStates['select.roomba_smart_zone_select'],
        attributes: {
          options: ['Office'],
          region_icons: { Office: 'totally-unknown-icon' },
        },
      },
    };
    const html = renderRoomSelectorZone({
      hass: makeHass(states),
      config: baseConfig,
      caps: { ...fullCaps, hasSmartZones: true },
      robotName: 'roomba',
      selectedRooms: new Set(),
      passes: 'Auto',
      isSending: false, sendError: null,
      settingsPanelOpen: false,
    });
    expect(html).toContain('<span aria-hidden="true">📍</span> Office');
  });

  it('renders room name only (no icon) when region_icons absent', () => {
    const states = {
      'select.roomba_smart_zone_select': {
        entity_id: 'select.roomba_smart_zone_select',
        state: 'Kitchen',
        attributes: { options: ['Kitchen'] },
        last_changed: '2025-05-14T10:00:00Z',
        last_updated: '2025-05-14T10:00:00Z',
      },
    };
    const html = renderRoomSelectorZone({
      hass: makeHass(states),
      config: baseConfig,
      caps: { ...fullCaps, hasSmartZones: true },
      robotName: 'roomba',
      selectedRooms: new Set(),
      passes: 'Auto',
      isSending: false, sendError: null,
      settingsPanelOpen: false,
    });
    expect(html).toContain('>Kitchen<');
    expect(html).not.toContain('📍');
  });
});

// ── F3b: show_settings gate + renderSettingsPanel export ─────────────────────
import { renderSettingsPanel } from '../../src/zones/room-selector-zone';

describe('renderSettingsPanel()', () => {
  const n = 'roomba';
  const cfg = baseConfig;

  it('returns empty string when show_settings:false', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    expect(renderSettingsPanel(hass, { ...cfg, show_settings: false }, n, false)).toBe('');
  });

  it('returns empty string when no settings entities present', () => {
    expect(renderSettingsPanel(makeHass(), cfg, n, false)).toBe('');
  });

  it('renders toggle row when edge_clean entity present', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Edge clean');
    expect(html).toContain('data-switch-entity');
  });

  it('renders carpet boost cycle button when entity present', () => {
    const hass = makeHass({
      [`select.${n}_carpet_boost_select`]: st('Auto', { options: ['Auto', 'Eco', 'Performance'] }),
    });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Carpet boost');
    expect(html).toContain('data-cycle-entity');
  });

  // v2.5.0 GENTLE-MODE
  it('renders toggle row when gentle_mode entity present', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Gentle mode');
    expect(html).toContain(`data-switch-entity="switch.${n}_gentle_mode"`);
    expect(html).toContain('aria-checked="true"');
  });

  it('gentle_mode toggle reflects off state', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('off') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    const row = html.match(/<button[^>]*data-switch-entity="switch\.roomba_gentle_mode"[^>]*>/)?.[0] ?? '';
    expect(row).toContain('aria-checked="false"');
    expect(row).not.toContain('rpc-setting-on');
  });

  it('panel still renders (via gentle_mode alone) even when edge_clean/always_finish/carpet_boost are all absent', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).not.toBe('');
    expect(html).toContain('Gentle mode');
  });

  it('panel collapsed when settingsPanelOpen is false', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, false);
    expect(html).toContain('data-settings-toggle');
    expect(html).not.toContain('rpc-settings-panel');
  });
});

describe('renderRoomSelectorZone() — show_settings gate', () => {
  it('hides settings when show_settings:false', () => {
    const html = renderRoomSelectorZone(props(
      { hasZones: true, hasSmartZones: true },
      { [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'] }),
        [`switch.${n}_edge_clean`]: st('on') },
      { config: { ...baseConfig, show_settings: false } },
    ));
    expect(html).not.toContain('data-settings-toggle');
  });
});

// ── v2.0: includeSettingsPanel flag (Settings tab decoupling) ───────────────
describe('renderRoomSelectorZone() — v2.0 includeSettingsPanel', () => {
  it('embeds the settings panel by default (includeSettingsPanel omitted)', () => {
    const html = renderRoomSelectorZone(props(
      { hasZones: true, hasSmartZones: true },
      { [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'] }),
        [`switch.${n}_edge_clean`]: st('on') },
    ));
    expect(html).toContain('data-settings-toggle');
  });

  it('suppresses the embedded settings panel when includeSettingsPanel: false', () => {
    const html = renderRoomSelectorZone(props(
      { hasZones: true, hasSmartZones: true },
      { [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'] }),
        [`switch.${n}_edge_clean`]: st('on') },
      { includeSettingsPanel: false },
    ));
    expect(html).not.toContain('data-settings-toggle');
    // Room chips themselves must still render — only the settings panel is suppressed
    expect(html).toContain('rpc-room-chip');
  });
});

// ── v2.5.0 F3 — room picker on cloud installs (select.*_cloud_zone_*) ────────
describe('renderRoomSelectorZone() — v2.5.0 F3 cloud zone select', () => {
  const caps = { hasZones: true, hasSmartZones: true };

  it('renders chips from the active map\'s cloud select', () => {
    const html = renderRoomSelectorZone(props(caps, {
      [`select.${n}_cloud_zone_p1`]: st('Kitchen', {
        options: ['Kitchen', 'Bath', 'Rug zone'], is_active_map: true,
        // every region gets an icon (default for unknown types,
        // select.py:1008-1018); zones get none
        region_icons: { Kitchen: 'mdi:fridge', Bath: 'mdi:shape-outline' },
      }),
    }));
    expect(html).toContain('data-room="Kitchen"');
    expect(html).toContain('data-room="Bath"');
    // Classic clean_room takes zones too (sent as `zid`, room_cleaning.py:2172)
    expect(html).toContain('data-room="Rug zone"');
    // icons use the integration's full "mdi:" names
    expect(html).toContain('<span aria-hidden="true">🧊</span> Kitchen');
  });

  it('ignores an inactive map\'s select (negative control)', () => {
    expect(renderRoomSelectorZone(props(caps, {
      [`select.${n}_cloud_zone_p2`]: st('Attic', { options: ['Attic'], is_active_map: false }),
    }))).toBe('');
  });
});

// ── v2.5.0 F9 — carpet boost ─────────────────────────────────────────────────
describe('renderSettingsPanel() — v2.5.0 F9 carpet boost', () => {
  it('a stale, unavailable carpet-boost row is treated as absent', () => {
    const hass = makeHass({ [`select.${n}_carpet_boost_select`]: st('unavailable', { options: [] }) });
    expect(renderSettingsPanel(hass, baseConfig, n, true)).toBe('');
  });

  it('shows the integration\'s text for the slug, cycles through the slugs', () => {
    const hass = makeHass({
      [`select.${n}_carpet_boost_select`]: st('automatic', { options: ['automatic', 'eco', 'performance'] }),
    });
    const html = renderSettingsPanel(hass, baseConfig, n, true);
    expect(html).toContain('Automatic <span aria-hidden="true">▼</span>');
    expect(html).toContain('data-cycle-current="automatic"');
    expect(html).toContain('&quot;performance&quot;');
  });
});

// ── v3.0 B5 — Prime rooms grouped by floor ───────────────────────────────
import { primeCombo } from '../fixtures/robots';

describe('renderRoomSelectorZone() — v3.0 Prime', () => {
  const hass = primeCombo([
    ['select.combo_prime_zone_select', 'prime_zone_select', 'Kitchen', {
      options: ['Kitchen', 'Bath', 'Office', 'Couch zone'],
      segment_map: { Kitchen: 'Ground', Bath: 'Upstairs', Office: 'Upstairs', 'Couch zone': 'Ground' },
      robot_on_map: 'Upstairs',
    }],
    ['image.combo_rooms_map', 'rooms_map', 'idle', { rooms: { 1: { name: 'Kitchen' }, 2: { name: 'Bath' }, 3: { name: 'Office' } } }],
  ]);
  const render = (h = hass) => renderRoomSelectorZone({
    hass: h, config: baseConfig, caps: { ...defaultCaps, hasZones: true, hasSmartZones: true },
    robotName: 'combo', selectedRooms: new Set(), passes: 'Auto', isSending: false, sendError: null,
    settingsPanelOpen: false,
  });

  it('renders Prime rooms, not zones', () => {
    const html = render();
    expect(html).toContain('data-room="Kitchen"');
    expect(html).toContain('data-room="Office"');
    expect(html).not.toContain('data-room="Couch zone"');
  });
  it('groups by floor, robot\'s floor first and marked', () => {
    const html = render();
    expect(html.indexOf('Upstairs')).toBeLessThan(html.indexOf('Ground'));
    expect(html).toContain('robot is here');
  });
  it('one floor → no grouping', () => {
    const one = primeCombo();
    expect(render(one)).not.toContain('rpc-floor-label');
    expect(render(one)).toContain('data-room="Bath"');
  });
});

describe('v3.1 (U32, U36) — named switches, pressed chips', () => {
  it('a setting is a switch named by its label, with On/Off in words', () => {
    const html = renderSettingsPanel(makeHass({ [`switch.${n}_edge_clean`]: st('on') }), baseConfig, n, true);
    expect(html).toContain('role="switch"');
    expect(html).toContain('id="rpc-setting-edge_clean"');
    expect(html).toContain('aria-labelledby="rpc-setting-edge_clean"');
    expect(html).toMatch(/<\/span> On\s*<\/button>/);
  });
  it('the passes chips say which one is pressed', () => {
    const p = props({ ...defaultCaps, hasSmartZones: true }, {
      'vacuum.roomba': st('docked'),
      [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'] }),
      [`select.${n}_cleaning_passes`]: st('auto'),
    });
    const html = renderRoomSelectorZone({ ...p, passes: '×2' });
    expect(html).toMatch(/data-pass="×2" aria-pressed="true"/);
    expect(html).toMatch(/data-pass="Auto" aria-pressed="false"/);
  });
});
