// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { renderHeader as renderTemplate, HeaderProps } from '../src/header';
import { toHtml, fakeOps } from './lit-string';
import { makeHass, defaultCaps, baseConfig, st } from './helpers';

const n = 'roomba';

/** Old-style props (3.0.x) mapped onto `ops`; markup as a string. */
type OldProps = Omit<HeaderProps, 'ops' | 'attentionCount' | 'canChoose'> & {
  canChoose?: boolean;
  loadingAction?: string | null; isSendingClean?: boolean; sendError?: string | null;
  ops?: HeaderProps['ops']; attentionCount?: number;
};
function renderHeader(p: OldProps): string {
  const { loadingAction, isSendingClean, sendError, ...rest } = p;
  const busy = [...(loadingAction ? [loadingAction] : []), ...(isSendingClean ? ['clean-run'] : [])];
  // v3.2: "Choose …" shows when the card has something to choose from; the
  // old tests drove that through hasSmartZones.
  return toHtml(renderTemplate({ attentionCount: 0, canChoose: !!rest.caps.hasSmartZones,
    ops: fakeOps({ busy, error: sendError ?? null }), ...rest } as HeaderProps));
}

const renderOld = (...a: Parameters<typeof render>) => render(...a);
function render(states: Record<string, ReturnType<typeof st>> = {}, overrides: Partial<OldProps> = {}) {
  return renderHeader({
    hass: makeHass(states),
    config: baseConfig,
    caps: defaultCaps,
    robotName: n,
    loadingAction: null,
    todayMissionCount: null,
    missionData: null,
    isSendingClean: false,
    sendError: null,
    ...overrides,
  });
}

describe('renderHeader() — state-contextual buttons (v2.0: max 2, 3 for paused)', () => {
  it('docked: shows Start full clean only (no Choose … without hasSmartZones)', () => {
    const html = render({ 'vacuum.roomba': st('docked') });
    expect(html).toContain('Start full clean');
    const btnCount = (html.match(/<button class="rpc-btn/g) || []).length;
    expect(btnCount).toBeLessThanOrEqual(2);
  });

  it('docked + hasSmartZones: shows Start and Choose … (2 buttons)', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { caps: { ...defaultCaps, hasSmartZones: true } });
    expect(html).toContain('Start full clean');
    expect(html).toContain('Choose …');
  });

  // v2.0.2 bug fix: roomba_plus.clean_room throws a ServiceValidationError
  // for any robot where map_capability != SMART. hasZones is true for
  // EITHER smart_zone_select (SMART) OR zone_select (EPHEMERAL) — gating
  // this button on hasZones let it appear for EPHEMERAL robots, promising
  // a targeted clean that would then fail on tap.
  it('docked + hasZones true via EPHEMERAL zone_select but hasSmartZones false: Choose … hidden', () => {
    const html = render(
      { 'vacuum.roomba': st('docked') },
      { caps: { ...defaultCaps, hasZones: true, hasSmartZones: false } },
    );
    expect(html).not.toContain('Choose …');
  });

  it('docked + companion mode: Choose … hidden even with hasSmartZones', () => {
    const html = render(
      { 'vacuum.roomba': st('docked') },
      { config: { ...baseConfig, mode: 'companion' }, caps: { ...defaultCaps, hasSmartZones: true } },
    );
    expect(html).not.toContain('Choose …');
  });

  it('cleaning: shows Pause and Return home (2 buttons)', () => {
    const html = render({ 'vacuum.roomba': st('cleaning') });
    expect(html).toContain('Pause');
    expect(html).toContain('Return to dock');
    expect(html).not.toContain('Start full clean');
  });

  it('paused: shows Resume, Return home, Stop (3 buttons)', () => {
    const html = render({ 'vacuum.roomba': st('paused') });
    expect(html).toContain('Resume');
    expect(html).toContain('Return to dock');
    expect(html).toContain('Stop');
  });

  it('error: shows Return home and Retry (2 buttons)', () => {
    const html = render({ 'vacuum.roomba': st('error') });
    expect(html).toContain('Return to dock');
    expect(html).toContain('Retry');
  });

  it('demand-blocked + docked: shows "Start anyway" not plain "Start"', () => {
    const html = render(
      { 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_demand_clean_blocked`]: st('on') },
      { caps: { ...defaultCaps, hasDemandBlocked: true } },
    );
    expect(html).toContain('<span>Start anyway</span>');
    expect(html).not.toContain('Start full clean');
    // aria-label intentionally stays the generic "Start full clean" for
    // consistent accessibility naming across variants — only the visible
    // button text changes when demand-blocked.
    expect(html).not.toContain('▶ Start full clean');
  });
});

// ── v3.2 (E1): "Start full clean" plus "Choose …", which opens the dialog ──
describe('renderHeader() — v3.2 clean dialog entry', () => {
  it('"Choose …" opens a dialog and says so (aria-haspopup)', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { canChoose: true });
    const btn = html.match(/<button[^>]*data-action="open-clean"[^>]*>/)?.[0] ?? '';
    expect(btn).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Start full clean');
  });

  it('no "Choose …" when there is nothing to choose from', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { canChoose: false, caps: { ...defaultCaps, hasSmartZones: true } });
    expect(html).not.toContain('data-action="open-clean"');
  });

  it('while a clean run is being sent, start waits but "Choose …" stays usable', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { canChoose: true, isSendingClean: true });
    const start = html.match(/<button[^>]*data-action="start"[^>]*>/)?.[0] ?? '';
    const choose = html.match(/<button[^>]*data-action="open-clean"[^>]*>/)?.[0] ?? '';
    expect(start).toContain('disabled');
    expect(choose).not.toContain('disabled');
  });

  it('the 3.1 header "Clean N rooms" button is gone', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { canChoose: true });
    expect(html).not.toContain('data-action="clean-selected"');
  });
  it('isSendingClean does not affect an unrelated action\'s loading spinner (loadingAction stays independent)', () => {
    const html = render(
      { 'vacuum.roomba': st('cleaning') },
      { loadingAction: 'pause', isSendingClean: true },
    );
    // 'pause' should still show its own spinner via loadingAction, not
    // accidentally suppressed or double-spun by the unrelated flag.
    const btn = html.match(/<button[^>]*data-action="pause"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
    expect(btn).toContain('rpc-btn-loading');
  });

  // v2.5.0 — sendError previously reached only the ⚙ tab's own room-picker
  // (room-selector-zone.ts); a failed clean_room call while the user was
  // on any other tab showed nothing at all where they were looking.
  it('shows the send-error message in the header when sendError is set', () => {
    const html = render(
      { 'vacuum.roomba': st('docked') },
      { sendError: 'Start command may not have been received — check the iRobot app' },
    );
    expect(html).toContain('rpc-send-error');
    expect(html).toContain('Start command may not have been received');
  });

  it('no send-error element when sendError is null', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { sendError: null });
    expect(html).not.toContain('rpc-send-error');
  });

  it('escapes sendError content (defensive, matches room-selector-zone\'s own handling)', () => {
    const html = render(
      { 'vacuum.roomba': st('docked') },
      { sendError: '<script>alert(1)</script>' },
    );
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});

describe('renderHeader() — v2.0 unified spatial line (F11 + C3-PROGRESS merge)', () => {
  it('falls back to mission_destination line when hasMissionProgressSensor is false', () => {
    const html = render({
      'vacuum.roomba': st('cleaning', { mission_destination: 'Kitchen' }),
    });
    expect(html).toContain('rpc-context-line');
    expect(html).toContain('Targeting: Kitchen');
  });

  it('uses mission_progress sensor (room + %) when hasMissionProgressSensor is true', () => {
    const html = render(
      {
        'vacuum.roomba': st('cleaning', { mission_destination: 'Walk-in Closet' }),
        [`sensor.${n}_mission_progress`]: st('67', { current_room: 'Hallway' }),
      },
      { caps: { ...defaultCaps, hasMissionProgressSensor: true } },
    );
    expect(html).toContain('Hallway');
    expect(html).toContain('Hallway · 67 %');
    // One line, not the destination line as well.
    expect(html).not.toContain('Targeting: Walk-in Closet');
  });

  it('no spatial line when neither current_room nor progress % is available', () => {
    const html = render(
      { 'vacuum.roomba': st('cleaning') },
      { caps: { ...defaultCaps, hasMissionProgressSensor: true } },
    );
    expect(html).not.toContain('rpc-context-line');
  });
});

describe('renderHeader() — v2.0 recharge-aware line', () => {
  it('mid-mission recharging: the sentence gives the minutes to resume', () => {
    const future = new Date(Date.now() + 10 * 60000).toISOString();
    const html = render(
      {
        'vacuum.roomba': st('docked'),
        [`binary_sensor.${n}_mission_active`]: st('on'),
        [`sensor.${n}_mission_expire_time`]: st(future),
        [`sensor.${n}_mission_progress`]: st('40', { recharge_min: 3 }),
      },
      { caps: { ...defaultCaps, hasMissionActive: true, hasMissionProgressSensor: true } },
    );
    // v3.1 (U4): the sentence says it; no second recharge line.
    expect(html).toContain('Recharging — resuming in ~10 min');
    expect(html).not.toContain('Recharging ·');
  });

  it('no recharge line when not recharging', () => {
    const html = render(
      { 'vacuum.roomba': st('cleaning') },
      { caps: { ...defaultCaps, hasMissionProgressSensor: true } },
    );
    expect(html).not.toContain('Recharging');
  });
});

// ── v2.1.0 A1 — connectivity indicator ──────────────────────────────────────
describe('renderHeader() — A1 connectivity indicator', () => {
  const caps = { ...defaultCaps, hasConnectivity: true };

  it('hidden when cloud connected and MQTT fresh', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'binary_sensor.roomba_cloud_connected': st('on'),
      'binary_sensor.roomba_mqtt_stale': st('off'),
    }, { caps });
    expect(html).not.toContain('rpc-connectivity');
  });

  it('shows Cloud offline when cloud disconnected', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'binary_sensor.roomba_cloud_connected': st('off'),
      'binary_sensor.roomba_mqtt_stale': st('off'),
    }, { caps });
    expect(html).toContain('rpc-connectivity');
    expect(html).toContain('Cloud offline');
  });

  it('shows Robot offline when MQTT stale (takes priority over cloud label)', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'binary_sensor.roomba_cloud_connected': st('off'),
      'binary_sensor.roomba_mqtt_stale': st('on'),
    }, { caps });
    expect(html).toContain('Robot offline');
  });

  it('absent without the connectivity entities', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { caps: defaultCaps });
    expect(html).not.toContain('rpc-connectivity');
    expect(html).toContain('Docked');
  });
});

// ── v2.1.0 A2 — firmware badge ───────────────────────────────────────────────
describe('renderHeader() — A2 firmware badge (v3.0.1 #32)', () => {
  const caps = { ...defaultCaps, hasFirmware: true };
  const VER = 'lewis+22.52.10+2024-01-01-abcdef+Firmware-Build+1234';

  it('shows the badge while the integration says the firmware was updated (24 h)', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_firmware_version': st(VER),
      'binary_sensor.roomba_firmware_updated': st('on'),
    }, { caps });
    // v3.1 (U6): a quiet line, the version only in the tooltip.
    expect(html).toContain('rpc-firmware-note');
    expect(html).toContain(`title="${VER}"`);
    expect(html).toContain('>Firmware updated<');
  });

  it('#32: a Home Assistant restart (fresh last_changed) does NOT show it', () => {
    const fw = { ...st(VER), last_changed: new Date().toISOString() };
    const html = render({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_firmware_version': fw,
      'binary_sensor.roomba_firmware_updated': st('off'),
    }, { caps });
    expect(html).not.toContain('rpc-firmware-note');
  });

  it('no firmware_updated sensor (Prime) → no badge rather than a guess', () => {
    const fw = { ...st('1.2.3'), last_changed: new Date().toISOString() };
    expect(render({ 'vacuum.roomba': st('docked'), 'sensor.roomba_firmware_version': fw }, { caps }))
      .not.toContain('rpc-firmware-note');
  });

  it('hides badge when version unavailable', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'sensor.roomba_firmware_version': st('unavailable'),
      'binary_sensor.roomba_firmware_updated': st('on'),
    }, { caps });
    expect(html).not.toContain('rpc-firmware-note');
  });
});

// ── v2.1.0 A4 — current-room line ────────────────────────────────────────────
describe('renderHeader() — A4 current-room line', () => {
  // hasPositionTracker on, mission-progress sensor OFF so spatialLine doesn't
  // pre-empt A4 (on SMART the two share a resolver; A4 suppresses when spatial
  // already shows a room).
  const caps = { ...defaultCaps, hasPositionTracker: true };

  it('shows room name (device_tracker state) during cleaning', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba_position': st('Kitchen'),
    }, { caps });
    expect(html).toContain('<div class="rpc-context-line">Kitchen</div>');
  });

  it('hidden when docked (no active mission)', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      'device_tracker.roomba_position': st('Docked'),
    }, { caps });
    expect(html).not.toContain('rpc-context-line');
  });

  it('hidden when state is the localized Docked sentinel', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba_position': st('Docked'),
    }, { caps });
    expect(html).not.toContain('rpc-context-line');
  });

  it('hidden when state is the active-fallback sentinel (Cleaning/Unterwegs)', () => {
    const htmlEn = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba_position': st('Cleaning'),
    }, { caps });
    expect(htmlEn).not.toContain('rpc-context-line');
    const htmlDe = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba_position': st('Unterwegs'),
    }, { caps });
    expect(htmlDe).not.toContain('rpc-context-line');
  });

  it('suppressed when spatial line already shows the room (SMART)', () => {
    const smartCaps = { ...caps, hasMissionProgressSensor: true };
    const mp = { ...st('42'), attributes: { current_room: 'Kitchen' } };
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'sensor.roomba_mission_progress': mp,
      'device_tracker.roomba_position': st('Kitchen'),
    }, { caps: smartCaps });
    // One line with Kitchen, not a second current-room line.
    expect(html.match(/Kitchen/g)?.length).toBe(1);
  });

  it('absent when hasPositionTracker false', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba_position': st('Kitchen'),
    }, { caps: defaultCaps });
    expect(html).not.toContain('rpc-context-line');
  });
});

// ── v2.1.0 — header reads active robot, not config.entity ────────────────────
describe('renderHeader() — multi-robot active entity', () => {
  it('reads state from activeRobot when provided', () => {
    const html = render(
      {
        'vacuum.roomba': st('docked'),
        'vacuum.roomba_upstairs': st('cleaning'),
      },
      { activeRobot: 'vacuum.roomba_upstairs', robotName: 'roomba_upstairs' },
    );
    // Active robot is cleaning → Pause button present; if it read config.entity
    // (docked) it would show Start instead.
    expect(html).toContain('Pause');
    expect(html).not.toContain('Start full clean');
  });
});

describe('renderHeader() — v2.2.0 recharge-aware duration line', () => {
  const capsProgress = { ...defaultCaps, hasMissionProgressSensor: true };

  it('shows total duration with charging share after a mid-mission recharge', () => {
    const html = render(
      {
        'vacuum.roomba': st('cleaning', {}),
        [`sensor.${n}_mission_progress`]: st('45', {
          current_room: 'Living room', mission_duration_min: 156, recharge_min: 42,
        }),
      },
      { caps: capsProgress },
    );
    expect(html).toContain('156 min (42 min charging)');
  });

  it('no duration line when recharge_min is 0 — normal missions stay unchanged', () => {
    const html = render(
      {
        'vacuum.roomba': st('cleaning', {}),
        [`sensor.${n}_mission_progress`]: st('45', {
          current_room: 'Living room', mission_duration_min: 38, recharge_min: 0,
        }),
      },
      { caps: capsProgress },
    );
    expect(html).not.toContain('min charging');
    expect(html).not.toContain('38 min');
  });

  it('no duration line when attributes absent (integration < 2.8.6)', () => {
    const html = render(
      {
        'vacuum.roomba': st('cleaning', {}),
        [`sensor.${n}_mission_progress`]: st('45', { current_room: 'Living room' }),
      },
      { caps: capsProgress },
    );
    expect(html).not.toContain('min charging');
  });
});

// v2.5.0 I18N — end-to-end proof that a non-English hass.language actually
// changes rendered header output, not just the dictionaries in isolation.
describe('renderHeader() — v2.5.0 I18N end-to-end', () => {
  it('renders German text when hass.language is de', () => {
    const html = renderHeader({
      hass: { ...makeHass({ 'vacuum.roomba': st('docked') }), language: 'de' },
      config: baseConfig,
      caps: defaultCaps,
      robotName: n,
      loadingAction: null,
      todayMissionCount: null,
      missionData: null,
      isSendingClean: false,
      sendError: null,
    });
    expect(html).toContain('In der Station'); // stateDocked
    expect(html).toContain('Ganze Wohnung reinigen'); // startFullClean
    expect(html).not.toContain('Docked');
    expect(html).not.toContain('Start full clean');
  });

  it('falls back to English for an unsupported hass.language', () => {
    const html = renderHeader({
      hass: { ...makeHass({ 'vacuum.roomba': st('docked') }), language: 'sv' },
      config: baseConfig,
      caps: defaultCaps,
      robotName: n,
      loadingAction: null,
      todayMissionCount: null,
      missionData: null,
      isSendingClean: false,
      sendError: null,
    });
    expect(html).toContain('Docked');
  });
});

// ── v2.5.0 F2 — phase slugs ──────────────────────────────────────────────────
// The phase sensor reports slugs since integration 4.1 (`emptying_bin`, not
// the raw MQTT `evac` the header compared against — that branch never fired).
describe('renderHeader() — v2.5.0 F2 phase slugs', () => {
  const caps = { ...defaultCaps, hasMissionPhase: true };

  it('emptying_bin → "Emptying bin" header state, no misleading actions', () => {
    for (const vac of ['returning', 'docked']) {
      const html = render({
        'vacuum.roomba': st(vac),
        [`sensor.${n}_phase`]: st('emptying_bin'),
      }, { caps });
      expect(html).toContain('Emptying bin');
      expect(html).not.toContain('data-action="return_home"');
      expect(html).not.toContain('data-action="start"');
    }
  });

  it('emptying_bin while the vacuum still reports cleaning keeps Pause', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      [`sensor.${n}_phase`]: st('emptying_bin'),
    }, { caps });
    expect(html).toContain('data-action="pause"');
  });

  it('negative control: the raw MQTT value `evac` is not a phase slug any more', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      [`sensor.${n}_phase`]: st('evac'),
    }, { caps });
    expect(html).not.toContain('Emptying bin');
  });

  it('charging_mid_mission → recharging state, without mission_active or ETA', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      [`sensor.${n}_phase`]: st('charging_mid_mission'),
    }, { caps });
    expect(html).toContain('Recharging — mission continues');
    expect(html).toContain('data-action="return_home"');   // cancel mission
  });

  it('charging_mid_mission while NOT docked does not claim recharging', () => {
    const html = render({
      'vacuum.roomba': st('returning'),
      [`sensor.${n}_phase`]: st('charging_mid_mission'),
    }, { caps });
    expect(html).not.toContain('Recharging');
  });

  it('no_contact → "No contact with robot" even when the vacuum still says docked', () => {
    const html = render({
      'vacuum.roomba': st('docked'),
      [`sensor.${n}_phase`]: st('no_contact'),
    }, { caps });
    expect(html).toContain('No contact with robot');
    expect(html).toContain('rpc-tone-muted');
    expect(html).not.toContain('>Docked<');
  });

  it('not_responding → same offline state; an active error still wins', () => {
    expect(render({
      'vacuum.roomba': st('idle'),
      [`sensor.${n}_phase`]: st('not_responding'),
    }, { caps })).toContain('No contact with robot');
    expect(render({
      'vacuum.roomba': st('error'),
      [`sensor.${n}_phase`]: st('not_responding'),
    }, { caps })).not.toContain('No contact with robot');
  });

  it('station phases show the integration\'s own text (formatter), never the slug', () => {
    const hass = makeHass({
      'vacuum.roomba': st('docked'),
      [`sensor.${n}_phase`]: st('washing_pad'),
    });
    const plain = renderHeader({
      hass, config: baseConfig, caps, robotName: n, loadingAction: null,
      todayMissionCount: null, missionData: null, isSendingClean: false, sendError: null,
    });
    expect(plain).toContain('Washing pad');   // humanised fallback
    expect(plain).not.toContain('washing_pad');
    hass.formatEntityState = (obj) => obj.state === 'washing_pad' ? 'Pad wird gewaschen' : obj.state;
    const localized = renderHeader({
      hass, config: baseConfig, caps, robotName: n, loadingAction: null,
      todayMissionCount: null, missionData: null, isSendingClean: false, sendError: null,
    });
    expect(localized).toContain('Pad wird gewaschen');
  });
});

// ── v2.5.0 F4 — current room from device_tracker.{n}.room ────────────────────
describe('renderHeader() — v2.5.0 F4 current room', () => {
  const caps = { ...defaultCaps, hasPositionTracker: true };

  it('reads the `room` attribute of device_tracker.{n} (integration naming)', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba': st('Kitchen', { room: 'Kitchen' }),
    }, { caps });
    expect(html).toContain('<div class="rpc-context-line">Kitchen</div>');
  });

  it('a localized status label in the STATE is never shown as a room', () => {
    // 4.x states include "Stuck", "Dock busy" and es/fr/it/nl/pl/pt labels the
    // old sentinel list did not know; without a `room` attribute, nothing shows.
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba': st('Bloqué'),
    }, { caps });
    expect(html).not.toContain('rpc-context-line');
  });

  it('a null room attribute (room not resolved yet) shows nothing', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      'device_tracker.roomba': st('Cleaning', { room: null }),
    }, { caps });
    expect(html).not.toContain('rpc-context-line');
  });
});

// ── v2.5.0 — area sensors honour their unit (m² since integration 4.x) ──────
describe('renderHeader() — v2.5.0 area units', () => {
  const caps = { ...defaultCaps, hasArea: true, hasMissionActive: true };

  it('area_cleaned_today in m² is shown correctly on a metric install', () => {
    const hass = makeHass({
      'vacuum.roomba': st('cleaning'),
      [`binary_sensor.${n}_mission_active`]: st('on'),
      [`sensor.${n}_area_cleaned_today`]: st('20', { unit_of_measurement: 'm²' }),
    });
    hass.config = { unit_system: { length: 'km' } };
    const html = renderHeader({
      hass, config: baseConfig, caps, robotName: n, loadingAction: null,
      todayMissionCount: null, missionData: null, isSendingClean: false, sendError: null,
    });
    expect(html).toContain('20 m² today');
  });

  it('…and converted, rounded, on an imperial install', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      [`binary_sensor.${n}_mission_active`]: st('on'),
      [`sensor.${n}_area_cleaned_today`]: st('20', { unit_of_measurement: 'm²' }),
    }, { caps });
    expect(html).toContain('215 ft² today');
  });
});

// ── v2.5.0 — last-cleaned room chips take icons from the zone select ─────────
describe('renderHeader() — v2.5.0 cleaned-room chip icons', () => {
  it('the rooms last cleaned are a line of text', () => {
    const html = render({
      'vacuum.roomba': st('docked', { last_cleaned_rooms: ['Kitchen'] }),
      [`select.${n}_cloud_zone_p1`]: st('Kitchen', {
        options: ['Kitchen'], is_active_map: true, region_icons: { Kitchen: 'mdi:fridge' },
      }),
    }, { caps: { ...defaultCaps, hasCleanedRooms: true } });
    // v3.1 (U5): a line of text, not chips that looked selectable.
    expect(html).not.toContain('rpc-cleaned-chip');
    expect(html).toContain('Last cleaned: Kitchen');
  });
});

// ── v3.0 B1/B2/B3/B8 — Prime through the robot model ─────────────────────
import { primeCombo, classicI7 } from './fixtures/robots';

describe('renderHeader() — v3.0 Prime (robot model)', () => {
  const renderPrime = (rows: Parameters<typeof primeCombo>[0] = []) => {
    const hass = primeCombo(rows);
    hass.formatEntityState = (s, state) => `«${state ?? s.state}»`;
    return renderHeader({
      hass, config: { ...baseConfig, entity: 'vacuum.combo' }, caps: defaultCaps, robotName: 'combo',
      loadingAction: null, todayMissionCount: null, missionData: null, isSendingClean: false, sendError: null, activeRobot: 'vacuum.combo',
    });
  };

  it('B1: dock activity while the phase says charging → station state in the integration\'s words', () => {
    const html = renderPrime([['vacuum.combo', null, 'docked', { friendly_name: 'Combo', dock_activity: 'pad_drying' }]]);
    expect(html).toContain('«drying_pad»');
    expect(html).not.toContain('Docked');
  });
  it('B1: dock activity evacuating → emptying bin, no buttons', () => {
    const html = renderPrime([['vacuum.combo', null, 'docked', { friendly_name: 'Combo', dock_activity: 'evacuating' }]]);
    expect(html).toContain('Emptying bin');
    expect(html).not.toContain('data-action="start"');
  });
  it('negative control: without dock activity the docked robot reads Docked', () =>
    expect(renderPrime()).toContain('Docked'));
  it('B1: cleaning mode named through the mode sensor', () => {
    const html = renderPrime([
      ['vacuum.combo', null, 'cleaning', { friendly_name: 'Combo', cleaning_mode: 'mopping' }],
      ['sensor.combo_cleaning_mode', 'prime_cleaning_mode', 'mopping'],
    ]);
    expect(html).toContain('«mopping»');
  });
  it('B1: cleaning mode without the sensor → card wording', () => {
    const html = renderPrime([['vacuum.combo', null, 'cleaning', { friendly_name: 'Combo', cleaning_mode: 'mopping' }]]);
    expect(html).toContain('Mopping');
  });
  it('B2: error title and description from the Prime error sensor', () => {
    const html = renderPrime([
      ['vacuum.combo', null, 'error', { friendly_name: 'Combo' }],
      ['sensor.combo_prime_error', 'error', 'Error 287', {
        error_code: 287, error_title: 'Pad plate attached', error_description: 'Remove the pad plate to vacuum.',
        partially_operable: true, available_modes: ['mop'],
      }],
    ]);
    expect(html).toContain('Pad plate attached');
    expect(html).toContain('Remove the pad plate to vacuum.');
    expect(html).toContain('Vacuuming not possible — mopping only');
    expect(html).not.toContain('check the iRobot app');
  });
  it('B2: partially operable error while docked: limited (warn), Start stays', () => {
    const html = renderPrime([['sensor.combo_prime_error', 'error', 'Error 290', {
      error_code: 290, error_title: 'Pad plate missing', partially_operable: true, available_modes: ['vacuum'],
    }]]);
    // v3.1: one mode still works — a limited start (warn), not a problem.
    expect(html).toContain('rpc-tone-warn');
    expect(html).toContain('Pad plate missing');
    expect(html).toContain('Mopping not possible — vacuuming only');
    expect(html).toContain('data-action="start"');
  });
  it('B3: start check blocked → reason line, Start stays enabled', () => {
    const html = renderPrime([['binary_sensor.combo_prime_start_blocked', 'prime_start_blocked', 'on',
      { blocked_reason: 'Robot lifted', available_modes: [] }]]);
    expect(html).toContain('Robot lifted');
    expect(html).toContain('Neither vacuuming nor mopping possible');
    expect(html).toMatch(/<button[^>]*data-action="start"[^>]*>/);
    expect(html.match(/<button[^>]*data-action="start"[^>]*>/)?.[0]).not.toContain('disabled');
    // v3.1 (U1): the block is the sentence — no green check above it.
    expect(html).toContain('rpc-tone-warn');
    expect(html).not.toContain('>Docked<');
  });
  it('negative control: start check off → no line', () =>
    expect(renderPrime()).not.toContain('rpc-tone-warn'));
  it('B8: Prime connected off → no contact', () => {
    const html = renderPrime([['binary_sensor.combo_connected', 'connected', 'off']]);
    expect(html).toContain('No contact with robot');
    expect(html).toContain('rpc-tone-muted');
  });
  it('B8: Prime connection health error → cloud offline chip', () => {
    const html = renderPrime([['sensor.combo_prime_connection_health', 'prime_connection_health', 'error']]);
    expect(html).toContain('rpc-connectivity');
    expect(html).toContain('Cloud offline');
  });
});

describe('renderHeader() — v3.0 Classic error via the model', () => {
  it('Classic error: code, description, action as before', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'error', { friendly_name: 'i7', error_code: 15 }],
      ['sensor.i7_last_error_code', 'last_error_code', '15', { description: 'Reboot required', action: 'Restart it' }],
    ]);
    const html = renderHeader({
      hass, config: { ...baseConfig, entity: 'vacuum.i7' }, caps: defaultCaps, robotName: 'i7',
      loadingAction: null, todayMissionCount: null, missionData: null, isSendingClean: false, sendError: null, activeRobot: 'vacuum.i7',
    });
    expect(html).toContain('Reboot required');
    expect(html).toContain('15');
    expect(html).toContain('Restart it');
  });
});

describe('renderHeader() — v3.0 mid-mission recharge reads paused', () => {
  it('phase charging_mid_mission + vacuum paused → recharging, Cancel only (no Resume)', () => {
    const html = render({ 'vacuum.roomba': st('paused'), 'sensor.roomba_phase': st('charging_mid_mission') });
    expect(html).toContain('Recharging');
    expect(html).toContain('data-action="return_home"');
    expect(html).not.toContain('data-action="resume"');
  });
  it('mission_active on + phase charging + paused → recharging', () => {
    const html = render(
      { 'vacuum.roomba': st('paused'), 'sensor.roomba_phase': st('charging'), 'binary_sensor.roomba_mission_active': st('on') },
      { caps: { ...defaultCaps, hasMissionActive: true } });
    expect(html).toContain('Recharging');
  });
  it('negative control: a user pause on the floor (phase stopped) stays Paused with Resume', () => {
    const html = render(
      { 'vacuum.roomba': st('paused'), 'sensor.roomba_phase': st('stopped'), 'binary_sensor.roomba_mission_active': st('on') },
      { caps: { ...defaultCaps, hasMissionActive: true } });
    expect(html).toContain('data-action="resume"');
  });
});

// ── v3.0.2 #40 (@Geo26160): "Last cleaned" counts a cancelled run ────────
import { missionCleaned, lastCleanedAgo } from '../src/header';
import type { DaySummary, MissionRecord } from '../src/types';

describe('"Last cleaned" (#40)', () => {
  const rec = (o: Partial<MissionRecord>): MissionRecord => ({
    id: 'm', started_at: new Date().toISOString(), ended_at: null, duration_min: 42, run_min: null,
    area_sqft: 400, result: 'completed', initiator: 'manual', zones: [], error_code: null, recharges: null,
    evacuations: null, dirt_events: null, wifi_signal: null, source: 'cloud', ...o,
  } as MissionRecord);
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  const days = (...missions: MissionRecord[]): DaySummary[] => [{
    date: '2026-12-03', total: missions.length, completed: 0, stuck: 0, area_sqft: null, result: 'cancelled', missions,
  }];

  it('a cancelled 42-minute run counts', () =>
    expect(missionCleaned(rec({ result: 'cancelled' }))).toBe(true));
  it('a run that stopped at once does not (under a minute, or no area)', () => {
    expect(missionCleaned(rec({ result: 'cancelled', duration_min: 0 }))).toBe(false);
    expect(missionCleaned(rec({ result: 'error', duration_min: 3, area_sqft: 0 }))).toBe(false);
  });
  it('run time wins over the whole duration where the cloud has it', () =>
    expect(missionCleaned(rec({ result: 'cancelled', duration_min: 30, run_min: 0 }))).toBe(false));
  it('completed counts as before', () =>
    expect(missionCleaned(rec({ result: 'completed', duration_min: 0 }))).toBe(true));
  it('@Geo26160: the cancelled run today, not the completed one yesterday', () => {
    const data = days(rec({ started_at: hoursAgo(26) }), rec({ result: 'cancelled', started_at: hoursAgo(2) }));
    expect(lastCleanedAgo(data, 'en')).toBe('2 hours ago');
  });
  it('the header shows it when docked', () => {
    const data = days(rec({ started_at: hoursAgo(26) }), rec({ result: 'cancelled', started_at: hoursAgo(2) }));
    const html = render({ 'vacuum.roomba': st('docked') }, { missionData: data });
    expect(html).toMatch(/rpc-context-line">Last cleaned: 2 hours ago/);
  });
});

// ── v3.0.3 (C9, C11, C13) ─────────────────────────────────────────────────
import { ordinal } from '../src/header';
describe('header — v3.0.3', () => {
  it('C9: ordinals per language (English suffix, others the bare number)', () => {
    expect(ordinal(2, 'en')).toBe('2nd');
    expect(ordinal(11, 'en')).toBe('11th');
    expect(ordinal(2, 'de')).toBe('2');
    const states = {
      'vacuum.roomba': st('cleaning'),
      'binary_sensor.roomba_mission_active': st('on'),
      'sensor.roomba_area_cleaned_today': st('20', { unit_of_measurement: 'm²' }),
    };
    const caps = { ...defaultCaps, hasArea: true, hasMissionActive: true };
    expect(render(states, { caps, todayMissionCount: 1 })).toContain('2nd mission');
    const de = renderHeader({
      hass: { ...makeHass(states), language: 'de' }, config: baseConfig, caps, robotName: 'roomba', loadingAction: null,
      todayMissionCount: 1, missionData: null, isSendingClean: false, sendError: null,
    });
    expect(de).toContain('2. Mission heute');
    expect(de).not.toContain('2nd');
  });
  it('C13: an unknown vacuum state is shown as unavailable, without Start', () => {
    const html = render({ 'vacuum.roomba': st('unknown') });
    expect(html).not.toContain('data-action="start"');
    expect(html).toContain('Unavailable');
  });
  it('C11: no "last mission" line from the vacuum\'s last_changed', () => {
    const html = render({ 'vacuum.roomba': { ...st('docked'), last_changed: new Date().toISOString() } });
    expect(html).not.toContain('Last mission');
  });
  it('C11: the last-mission sensor gives the line', () => {
    const when = new Date(Date.now() - 26 * 3600e3).toISOString();
    const html = render({ 'vacuum.roomba': st('docked'), 'sensor.roomba_last_mission': st(when) });
    expect(html).toMatch(/rpc-context-line">Last mission: (yesterday|1 day ago)/);
  });
});

// ── v3.1 — honest header (J1: U1–U7, U21, U23, U33) ──────────────────────
import { headerModel, nextRun } from '../src/header';
describe('header — v3.1 honest header', () => {
  const model = (states: Record<string, ReturnType<typeof st>>, over: Partial<OldProps> = {}) =>
    headerModel({
      hass: makeHass(states), config: baseConfig, caps: defaultCaps, robotName: n,
      todayMissionCount: null, missionData: null, ops: fakeOps(), attentionCount: 0, ...over,
    } as HeaderProps);

  it('U1: a full bin outranks "Docked" — no green check while a start would fail', () => {
    const m = model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_bin_full`]: st('on') });
    expect(m.rank).toBe('blocked');
    expect(m.tone).toBe('warn');
    expect(m.sentence).toBe('Bin full — empty it before the next clean');
  });
  it('U1 negative control: an empty bin leaves the robot ready', () => {
    const m = model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_bin_full`]: st('off') });
    expect(m.rank).toBe('ready');
    expect(m.tone).toBe('ok');
  });
  it('a full bin does not interrupt a running mission\'s sentence', () =>
    expect(model({ 'vacuum.roomba': st('cleaning'), [`binary_sensor.${n}_bin_full`]: st('on') }).rank).toBe('active'));
  it('bin missing, from readiness when there is no bin sensor', () =>
    expect(model({ 'vacuum.roomba': st('docked'), [`sensor.${n}_readiness`]: st('no_bin') }).sentence).toBe('Bin missing — put it back'));
  it('map work after a mission: a passing state, not a problem', () => {
    const m = model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'map' }) });
    expect(m.sentence).toBe('Saving its map — ready in a moment');
    expect(m.tone).toBe('active');
    // Done: Docked again.
    expect(model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_ready_for_mission`]: st('on', { waiting_for: null }) }).sentence).toBe('Docked');
  });
  it('I34: a start waiting for the battery — what it waits for, until when, and Cancel first', () => {
    const ws = { waiting_for: 'battery', needed_battery: 62, rooms: ['Kitchen', 'Hall'], until: '2026-12-11T14:30:00+00:00' };
    const m = model({ 'vacuum.roomba': st('docked', { battery_level: 41, waiting_start: ws }) });
    expect(m.sentence).toBe('Starts at 62 % battery — now 41 %');
    expect(m.tone).toBe('active');
    expect(m.details[0]).toBe('Kitchen, Hall');
    expect(m.details[1]).toMatch(/^Starts by .* at the latest$/);
    expect(m.actions.map(a => a.action)).toEqual(['cancel-waiting', 'start']);
    expect(m.actions.find(a => a.action === 'cancel-waiting')?.primary).toBe(true);
    expect(m.actions.find(a => a.action === 'start')?.primary).toBe(false);
    // Nothing waits: Docked, Start first.
    const idle = model({ 'vacuum.roomba': st('docked', { battery_level: 41, waiting_start: null }) });
    expect(idle.sentence).toBe('Docked');
    expect(idle.actions[0].action).toBe('start');
  });
  it('I34: battery already enough — it waits for the robot, and says so', () => {
    const ws = { waiting_for: 'battery', needed_battery: 40, rooms: [], until: null };
    const m = model({ 'vacuum.roomba': st('docked', { battery_level: 85, waiting_start: ws }), [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'map' }) });
    expect(m.sentence).toBe('Starts as soon as the robot is ready');
  });
  it('4.9.0rc4: `waiting_for: ready` — between rooms the header says the next start, its rooms and its deadline', () => {
    const ws = { waiting_for: 'ready', needed_battery: 32, rooms: ['Bath'], until: '2026-12-21T14:30:00+00:00' };
    const m = model({ 'vacuum.roomba': st('docked', { battery_level: 61, waiting_start: ws }), [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'map' }) });
    expect(m.sentence).toBe('Starts as soon as the robot is ready');
    expect(m.tone).toBe('active');
    expect(m.details[0]).toBe('Bath');
    expect(m.details[1]).toMatch(/^Starts by .* at the latest$/);
    expect(m.actions[0].action).toBe('cancel-waiting');
    // Roomba+ decides the battery is enough; the card does not count again
    // (its battery may be another reading, or none).
    const noLevel = model({ 'vacuum.roomba': st('docked', { waiting_start: ws }) });
    expect(noLevel.sentence).toBe('Starts as soon as the robot is ready');
  });
  it('4.9.0rc4: `waiting_for: ready` during a mission is a line under it', () => {
    const ws = { waiting_for: 'ready', needed_battery: 32, rooms: ['Bath'], until: null };
    const cleaning = model({ 'vacuum.roomba': st('cleaning', { battery_level: 61, waiting_start: ws }) });
    expect(cleaning.details).toContain('Starts as soon as the robot is ready');
    expect(cleaning.details).not.toContain('A start waits for 32 % battery');
  });
  it('I34: a start waiting during a mission or behind a full bin is a line, with Cancel where there is room', () => {
    const ws = { waiting_for: 'battery', needed_battery: 62, rooms: ['Kitchen'], until: null };
    const cleaning = model({ 'vacuum.roomba': st('cleaning', { waiting_start: ws }) });
    expect(cleaning.details).toContain('A start waits for 62 % battery');
    expect(cleaning.actions.map(a => a.action)).toEqual(['pause', 'return_home', 'cancel-waiting']);
    const returning = model({ 'vacuum.roomba': st('returning', { waiting_start: ws }) });
    expect(returning.actions.map(a => a.action)).toEqual(['cancel-waiting']);
    const binFull = model({ 'vacuum.roomba': st('docked', { waiting_start: ws }), [`binary_sensor.${n}_bin_full`]: st('on') });
    expect(binFull.sentence).toBe('Bin full — empty it before the next clean');
    expect(binFull.details).toContain('A start waits for 62 % battery');
    // Nothing waits: no line, no Cancel.
    expect(model({ 'vacuum.roomba': st('returning', { waiting_start: null }) }).actions).toEqual([]);
  });
  it('I34: the sensors\' queue keeps its sentence and gets Cancel too', () => {
    const ws = { waiting_for: 'blocking_sensors', needed_battery: null, rooms: [], until: null };
    const m = model({ 'vacuum.roomba': st('docked', { waiting_start: ws }), [`binary_sensor.${n}_start_blocked`]: st('on', { blocking_entities: [] }) });
    expect(m.sentence).toBe('Start waiting — a blocking sensor is on');
    expect(m.actions[0].action).toBe('cancel-waiting');
  });
  it('I34: a waiting start Roomba+ gave up on is said under Docked', () => {
    const at = new Date(Date.now() - 60_000).toISOString();
    const m = model({ 'vacuum.roomba': st('docked'), [`event.${n}_command`]: st(at, { event_type: 'start_timeout', reason: 'max_wait' }) });
    expect(m.details).toContain('The waiting start was given up: its time ran out');
  });
  it('the last seconds of the hold: ready in a moment', () => {
    const m = model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'settle' }) });
    expect(m.sentence).toBe('Ready in a moment');
    expect(m.tone).toBe('active');
  });
  it('the robot reports it is not ready: its reason, in a warning colour', () => {
    const rfm = { [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'robot' }) };
    const plain = model({ 'vacuum.roomba': st('docked'), ...rfm });
    expect(plain.sentence).toBe('Robot not ready');
    expect(plain.tone).toBe('warn');
    const reason = model({ 'vacuum.roomba': st('docked'), ...rfm, [`sensor.${n}_readiness`]: st('lid_open') });
    expect(reason.sentence).not.toBe('Robot not ready');
    expect(reason.sentence).not.toBe('Docked');
  });
  it('a full bin and a blocking sensor say more than the map work', () => {
    const map = { [`binary_sensor.${n}_ready_for_mission`]: st('off', { waiting_for: 'map' }) };
    expect(model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_bin_full`]: st('on'), ...map }).sentence).toBe('Bin full — empty it before the next clean');
    expect(model({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_start_blocked`]: st('on', { blocking_entities: [] }), ...map }).sentence).toBe('Start waiting — a blocking sensor is on');
  });
  it('a Classic start waiting for blocking sensors names them', () => {
    const m = model({
      'vacuum.roomba': st('docked'),
      [`binary_sensor.${n}_start_blocked`]: st('on', { blocking_entities: ['binary_sensor.kitchen_window'] }),
      'binary_sensor.kitchen_window': st('on', { friendly_name: 'Kitchen window' }),
    });
    expect(m.sentence).toBe('Start waiting for: Kitchen window');
  });
  it('an error outranks a full bin and hides the mission context', () => {
    const m = model({
      'vacuum.roomba': st('error'), [`binary_sensor.${n}_bin_full`]: st('on'),
      [`binary_sensor.${n}_mission_active`]: st('on'),
      [`sensor.${n}_last_error_zone`]: st('Bath'),
    }, { todayMissionCount: 1, caps: { ...defaultCaps, hasMissionActive: true } });
    expect(m.rank).toBe('problem');
    expect(m.context).toEqual([]);
    expect(m.details).toContain('Where: Bath');
  });
  it('U7: an error offers Retry and Locate, Return home last', () =>
    expect(model({ 'vacuum.roomba': st('error') }).actions.map(a => a.action)).toEqual(['retry', 'locate', 'return_home']));
  it('U7: no Locate where the vacuum does not support it', () =>
    expect(model({ 'vacuum.roomba': st('error', { supported_features: 12 }) }).actions.map(a => a.action)).not.toContain('locate'));
  it('U2: the battery is beside the name in every state, low under 20 %', () => {
    for (const s of ['docked', 'cleaning', 'error']) {
      expect(model({ 'vacuum.roomba': st(s), [`sensor.${n}_battery`]: st('61') }).battery?.level).toBe(61);
    }
    expect(model({ 'vacuum.roomba': st('docked'), [`sensor.${n}_battery`]: st('15') }).battery?.low).toBe(true);
  });
  // v3.2: one source. With mission_progress, the integration's own
  // estimate (the one behind its percentage) — never the card's average
  // beside the integration's bar.
  it('U3: bar and time left both from mission_progress; "about", with the end time', () => {
    const m = model({
      'vacuum.roomba': st('cleaning', { mission_elapsed_min: 10 }),
      [`sensor.${n}_average_mission_time`]: st('45'),
      [`sensor.${n}_mission_progress`]: st('42', { estimated_remaining_min: 28 }),
      [`sensor.${n}_estimated_end_time`]: st('2026-12-05T10:30:00+00:00'),
    }, { caps: { ...defaultCaps, hasMissionProgressSensor: true } });
    expect(m.metrics.join(' | ')).toMatch(/about 28 min left · done around \d\d:30/);
    expect(m.metrics.join()).not.toContain('35 min');
    expect(m.progressPct).toBe(42);
  });
  it('U3: mission_progress without an estimate — no time left, not the card\'s average', () => {
    const m = model({
      'vacuum.roomba': st('cleaning', { mission_elapsed_min: 10 }),
      [`sensor.${n}_average_mission_time`]: st('45'),
      [`sensor.${n}_mission_progress`]: st('42'),
    }, { caps: { ...defaultCaps, hasMissionProgressSensor: true } });
    expect(m.metrics.join()).not.toContain('min left');
  });
  it('U3: without mission_progress (older integration) the card\'s own estimate', () => {
    const m = model({
      'vacuum.roomba': st('cleaning', { mission_elapsed_min: 10 }),
      [`sensor.${n}_average_mission_time`]: st('45'),
    });
    expect(m.metrics).toContain('about 35 min left');
  });
  it('U3 negative control: without an average no remaining time is invented', () =>
    expect(model({ 'vacuum.roomba': st('cleaning', { mission_elapsed_min: 10 }) }).metrics).toEqual([]));
  it('U23: "Next run" while resting', () => {
    const when = new Date(Date.now() + 26 * 3600e3).toISOString();
    const m = model({ 'vacuum.roomba': st('docked'), [`sensor.${n}_next_clean`]: st(when) });
    expect(m.context.some(c => c.startsWith('Next run: '))).toBe(true);
  });
  // v3.4: the same words as the Plan tab — today / tomorrow / weekday.
  it('the next run reads as in the Plan tab: "Tomorrow, 08:30" in Home Assistant\'s time zone', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    const hass = makeHass({ [`sensor.${n}_next_clean`]: st('2026-12-07T07:30:00Z') });
    hass.config = { ...(hass.config ?? {}), time_zone: 'Europe/Berlin' } as typeof hass.config;
    expect(nextRun(hass, n, 'en-GB', now)).toBe('Tomorrow, 08:30');
    expect(nextRun(hass, n, 'de', now)).toBe('Morgen, 08:30');
  });
  // Review P2: next_clean does not know the pause; neither line names a run.
  it('a paused schedule names no next run', () => {
    const when = new Date(Date.now() + 26 * 3600e3).toISOString();
    for (const paused of <Record<string, ReturnType<typeof st>>[]>[
      { [`switch.${n}_schedule_hold`]: st('on') },
      { [`binary_sensor.${n}_schedule_hold_active`]: st('on', { source: 'presence_manager' }) },
    ]) {
      const hass = makeHass({ [`sensor.${n}_next_clean`]: st(when), ...paused });
      expect(nextRun(hass, n, 'en')).toBeNull();
    }
    expect(nextRun(makeHass({ [`sensor.${n}_next_clean`]: st(when), [`switch.${n}_schedule_hold`]: st('off') }), n, 'en')).not.toBeNull();
  });
  // Roomba+ 4.9.0b2: next_clean is unknown while held, with `held: true`;
  // the schedule calendar still lists its next event then.
  it('next_clean held (4.9.0b2): no run from the calendar either', () => {
    const start = new Date(Date.now() + 48 * 3600e3);
    const wall = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')} 09:00:00`;
    const cal = { [`calendar.${n}_schedule`]: st('off', { start_time: wall }) };
    expect(nextRun(makeHass({ [`sensor.${n}_next_clean`]: st('unknown', { held: true }), ...cal }), n, 'en')).toBeNull();
    expect(nextRun(makeHass({ [`sensor.${n}_next_clean`]: st('unknown', { held: false }), ...cal }), n, 'en')).not.toBeNull();
  });
  it('U23: a past or missing next clean gives no line', () => {
    const hass = makeHass({ [`sensor.${n}_next_clean`]: st(new Date(Date.now() - 3600e3).toISOString()) });
    expect(nextRun(hass, n, 'en')).toBeNull();
    expect(nextRun(makeHass({}), n, 'en')).toBeNull();
  });
  it('U23: the schedule calendar gives the next run where there is no sensor (Prime)', () => {
    const d = new Date(Date.now() + 48 * 3600e3);
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 06:00:00`;
    const hass = makeHass({ [`calendar.${n}_schedule`]: st('off', { start_time: local }) });
    expect(nextRun(hass, n, 'en')).toMatch(/\b6:00/);
  });
  it('U21/U1: the attention chip counts and names what Care has to say', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { attentionCount: 2 });
    expect(html).toContain('data-attention');
    expect(html).toContain('aria-label="2 things need attention — open Care"');
    expect(render({ 'vacuum.roomba': st('docked') }, { attentionCount: 0 })).not.toContain('data-attention');
  });
  it('U33: the sentence is a live region (role=status)', () =>
    expect(render({ 'vacuum.roomba': st('docked') })).toMatch(/class="rpc-state-row" role="status"/));
  it('U32: button names are the visible text — no aria-label that says something else', () => {
    const html = render({ 'vacuum.roomba': st('docked'), [`binary_sensor.${n}_demand_clean_blocked`]: st('on') },
      { caps: { ...defaultCaps, hasDemandBlocked: true } });
    const btn = html.match(/<button[^>]*data-action="start"[\s\S]*?<\/button>/)?.[0] ?? '';
    expect(btn).not.toContain('aria-label');
    expect(btn).toContain('Start anyway');
  });
  it('B2: a slow command says "still waiting", a refused one its reason', () => {
    expect(render({ 'vacuum.roomba': st('docked') }, { ops: fakeOps({ slow: ['start'] }) })).toContain('Still waiting for the robot');
    const refused = render({ 'vacuum.roomba': st('docked') }, { ops: fakeOps({ error: 'Robot is offline' }) });
    expect(refused).toContain('role="alert"');
    expect(refused).toContain('Robot is offline');
  });
  it('B2: a pending command disables the header buttons at once, the spinner waits', () => {
    const html = render({ 'vacuum.roomba': st('cleaning') }, { ops: fakeOps({ pending: ['pause'] }) });
    expect(html.match(/<button[^>]*data-action="return_home"[^>]*>/)?.[0]).toContain('disabled');
    expect(html).not.toContain('rpc-spinner');
  });
});

// ── v3.2 (R4): the run's order ───────────────────────────────────────────────
describe('header — v3.2 run line (R4)', () => {
  const steps = [
    { room: 'Kitchen', state: 'completed' }, { room: 'Hall', state: 'operating' },
    { room: 'Bath', state: 'pending' }, { room: 'Attic', state: 'skipped' },
  ];

  it('right after a start: the order as sent, numbered — also while still docked', () => {
    const html = render({ 'vacuum.roomba': st('docked') }, { sentRun: ['Kitchen', 'Hall'] });
    expect(html).toContain('Sent:');
    expect(html).toMatch(/rpc-run-step--sent"><span class="rpc-room-num" aria-hidden="true">1<\/span>Kitchen/);
    expect(html).toMatch(/<span class="rpc-room-num" aria-hidden="true">2<\/span>Hall/);
  });

  it('while it runs: the integration\'s own order wins over what was sent', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      [`sensor.${n}_current_room`]: st('Hall', { room_states: steps }),
    }, { sentRun: ['Bath', 'Kitchen'] });
    expect(html).toContain('Order:');
    expect(html).not.toContain('Sent:');
    expect(html).toMatch(/rpc-run-step--completed"><span class="rpc-run-glyph" aria-hidden="true">✓<\/span><span class="rpc-visually-hidden">done: <\/span>Kitchen/);
    expect(html).toContain('rpc-run-step--operating');
    expect(html).toContain('rpc-run-step--skipped');
  });

  it('room_states of a finished run are not shown on a docked robot', () => {
    const html = render({ 'vacuum.roomba': st('docked'), [`sensor.${n}_current_room`]: st('unknown', { room_states: steps }) });
    expect(html).not.toContain('rpc-run-line');
  });

  it('malformed entries are left out; an empty list falls back to what was sent', () => {
    const html = render({
      'vacuum.roomba': st('cleaning'),
      [`sensor.${n}_current_room`]: st('Hall', { room_states: [{ room: 'Hall', state: 'weird' }, 'x', { state: 'pending' }] }),
    }, { sentRun: ['Hall'] });
    expect(html).toContain('Sent:');
  });

  it('no run line without a run', () => {
    expect(render({ 'vacuum.roomba': st('cleaning') })).not.toContain('rpc-run-line');
  });
});

// ── v3.5 (S1): skip the room the robot is in ─────────────────────────────
describe('renderHeader() — Skip (3.5)', () => {
  // Roomba+ 4.9.1b7 or later unless a test says otherwise.
  const render = (states: Parameters<typeof renderOld>[0], over: Parameters<typeof renderOld>[1] = {}) => renderOld(states, { skipRoomCertain: true, ...over });
  const at = (steps: { room: string; state: string }[], over: Record<string, ReturnType<typeof st>> = {}, more: Record<string, unknown> = {}) => ({
    'vacuum.roomba': st('cleaning'), [`sensor.${n}_current_room`]: st('Hall', { room_states: steps, current_room_source: 'position', next_room: steps.find(s => s.state === 'pending')?.room ?? null, ...more }),
    [`button.${n}_skip_room`]: st('unknown'), [`select.${n}_smart_zone_select`]: st('Hall', { options: ['Hall', 'Bath', 'Kitchen'] }), ...over });
  const two = [{ room: 'Hall', state: 'operating' }, { room: 'Bath', state: 'pending' }];
  const prime = { [`binary_sensor.${n}_prime_start_blocked`]: st('off') };

  it('names the room; only where Roomba+ has the button and it can be pressed', () => {
    expect(render(at(two))).toContain('Skip Hall');
    expect(render(at(two, { [`button.${n}_skip_room`]: st('unavailable') }))).not.toContain('data-skip-room');
    const without = at(two); delete (without as Record<string, unknown>)[`button.${n}_skip_room`];
    expect(render(without)).not.toContain('data-skip-room');
  });

  it('not on a whole-home run, not at rest', () => {
    expect(render(at([]))).not.toContain('data-skip-room');
    expect(render(at(two, { 'vacuum.roomba': st('docked') }))).not.toContain('data-skip-room');
  });

  it('Classic: not in the last room, nor on a whole-home run that only collects its rooms (next_room null)', () => {
    const last = [{ room: 'Hall', state: 'completed' }, { room: 'Bath', state: 'operating' }];
    expect(render(at(last))).not.toContain('data-skip-room');
    expect(render(at(last, {}, { next_room: 'Kitchen' }))).not.toContain('data-skip-room');   // Roomba+ would send it home
    expect(render(at(two, {}, { next_room: null }))).not.toContain('data-skip-room');
  });

  it('an estimated room is said to be one before the second tap', () => {
    const guess = at(two, {}, { current_room_source: 'estimate' });
    expect(render(guess)).not.toContain('estimates');
    expect(render(guess, { skipArmed: 'Hall' })).toContain('Roomba+ estimates from the clock');
    expect(render(at(two), { skipArmed: 'Hall' })).not.toContain('estimates');
    expect(render(at(two), { skipArmed: 'Bath' })).toContain('Skip Hall');      // armed for another room
  });

  it('Classic: the room shown goes by its name, seen or estimated, and only from Roomba+ 4.9.1b7 on (review 3, 1 and 2)', () => {
    const by = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d.querySelector<HTMLElement>('[data-skip-room]')?.dataset.skipBy; };
    const guess = { current_room_source: 'estimate' };
    expect(by(render(at(two)))).toBe('name');
    expect(by(render(at(two, {}, guess)))).toBe('name');
    expect(by(render(at(two), { skipRoomCertain: false }))).toBeUndefined();
    expect(by(render(at(two, {}, guess), { skipRoomCertain: false }))).toBeUndefined();
    expect(by(render(at(two, prime, guess)))).toBe('button');
  });

  it('Classic: two rooms of one name in the run: the name does not say which', () => {
    const twins = [{ room: 'Bath', state: 'operating' }, { room: 'Hall', state: 'pending' }, { room: 'Bath', state: 'pending' }];
    expect(render(at(twins))).not.toContain('data-skip-room');
    expect(render(at([{ room: 'Hall', state: 'operating' }, ...twins.filter(t => t.room !== 'Hall').map(t => ({ ...t, state: 'pending' }))]))).toContain('Skip Hall');
  });

  it('Prime skips where it really is: a room is named only when the robot was seen there', () => {
    expect(render(at(two, prime))).toContain('Skip Hall');
    const guess = at(two, prime, { current_room_source: 'estimate' });
    expect(render(guess)).toContain('Skip this room');
    expect(render(guess)).not.toContain('Skip Hall');
    expect(render(guess, { skipArmed: 'Hall' })).toContain('Tap again to skip this room');
    // Before 4.9.1b7 the room shown could be up to 30 s behind the robot.
    const before = render(at(two, prime), { skipRoomCertain: false });
    expect(before).toContain('Skip this room');
    expect(before).not.toContain('Skip Hall');
  });

  it('Prime in the last room: says so where it is known, and claims nothing about the way home', () => {
    const lastRoom = [{ room: 'Bath', state: 'operating' }];
    expect(render(at(lastRoom, prime), { skipArmed: 'Bath' })).toContain('the last room of this run');
    // The robot chose its own order: the plan's last room, and others to come.
    expect(render(at([{ room: 'Hall', state: 'pending' }, ...lastRoom], prime), { skipArmed: 'Bath' })).not.toContain('last room');
    // And the other way round: the plan's first room is the last one left.
    expect(render(at([...lastRoom, { room: 'Hall', state: 'completed' }], prime), { skipArmed: 'Bath' })).toContain('the last room of this run');
    expect(render(at(lastRoom, prime, { current_room_source: 'estimate' }), { skipArmed: 'Bath' })).not.toContain('last room');
  });

  it('Prime without the button: only with a Roomba+ that did not have it yet', () => {
    const old = at(two, prime);
    delete (old as Record<string, unknown>)[`button.${n}_skip_room`];
    expect(render(old, { skipByCommand: true, skipRoomCertain: false })).toContain('Skip this room');
    expect(render(old)).not.toContain('data-skip-room');
  });

  it('just sent: Skip waits, Pause does not', () => {
    const d = document.createElement('div');
    d.innerHTML = render(at(two), { skipLocked: true });
    expect(d.querySelector<HTMLButtonElement>('[data-skip-room]')!.disabled).toBe(true);
    expect(d.querySelector<HTMLButtonElement>('[data-action="pause"]')!.disabled).toBe(false);
  });

  it('the question is announced', () => {
    const d = document.createElement('div');
    d.innerHTML = render(at(two));
    expect(d.querySelector('[data-skip-room]')!.getAttribute('aria-live')).toBe('polite');
  });

  it('Pause and the others wait while a skip is on its way', () => {
    const d = document.createElement('div');
    d.innerHTML = render(at(two), { ops: fakeOps({ busy: ['skip-room'] }) });
    expect(d.querySelector<HTMLButtonElement>('[data-action="pause"]')!.disabled).toBe(true);
    expect(d.querySelector('[data-skip-room]')!.getAttribute('aria-busy')).toBe('true');
  });

  it('locked while another command runs', () => {
    expect(render(at(two), { ops: fakeOps({ pending: ['pause'] }) })).toMatch(/<button[^>]*data-skip-room[^>]*disabled|<button[^>]*disabled[^>]*data-skip-room/);
  });
});
