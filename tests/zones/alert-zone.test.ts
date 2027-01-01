// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { renderAlertZone as template, hasAlertForTab, collectAlerts } from '../../src/zones/alert-zone';
import { makeHass, defaultCaps, baseConfig, st } from '../helpers';
import { toHtml } from '../lit-string';

const renderAlertZone = (...a: Parameters<typeof template>): string => toHtml(template(...a));

const n = 'roomba';

function render(states = {}, caps = defaultCaps, config = baseConfig) {
  return renderAlertZone(makeHass(states), config, caps, n);
}

describe('renderAlertZone()', () => {
  // ── Visibility ──────────────────────────────────
  it('returns empty string when no alerts (Zone 5 border bug guard)', () =>
    expect(render()).toBe(''));

  it('returns empty string when show_alerts: false even with error', () => {
    const states = {
      [`vacuum.${n}`]:                  st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]:  st('2', { description: 'Stuck', action: 'Move it' }),
    };
    expect(render(states, defaultCaps, { ...baseConfig, show_alerts: false })).toBe('');
  });

  // ── Priority 1 — error (v2.2.0 B1: gated on ACTIVE vacuum error) ──
  it('renders alert when vacuum has an active error and sensor is non-zero', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]: st('2', { description: 'Brush stuck', action: 'Clear hair' }),
    });
    expect(html).toContain('Error: Brush stuck');
    expect(html).toContain('Clear hair');
  });

  // v3.3: what it is and what to do, both, and iRobot's article; up to 3.2
  // the banner showed only the first of description and action.
  it('shows the description, what to do and the help article', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]: st('2', {
        label: 'Brushes need cleaning', description: 'Hair is wound round the brushes.', action: 'Take the brushes out and clean them.',
        help_url: 'https://homesupport.irobot.com/article/0002',
      }),
    });
    expect(html).toContain('Error: Brushes need cleaning');
    expect(html).toContain('Hair is wound round the brushes.');
    expect(html).toContain('Take the brushes out and clean them.');
    expect(html).toContain('href="https://homesupport.irobot.com/article/0002"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  // Review R6: what to do is escaped like the description, and said once
  // where the integration gives the same text for both.
  it('escapes what to do and does not repeat it when it is the description', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]: st('2', { label: 'Brushes', description: 'Clean them.', action: '<img src=x onerror=alert(1)>' }),
    });
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    const same = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]: st('2', { label: 'Brushes', description: 'Clean them.', action: 'Clean them.' }),
    });
    expect(same.split('Clean them.').length - 1).toBe(1);
  });

  it('B1: NO alert from persistent last_error_code alone (resolved error)', () => {
    // Field report: brush-jam banner stayed for a week after the jam was
    // cleared. last_error_code is persistent by design — without an active
    // error on the vacuum entity, no banner.
    const html = render({
      [`vacuum.${n}`]:                 st('docked', {}),
      [`sensor.${n}_last_error_code`]: st('2', { description: 'Brush stuck' }),
    });
    expect(html).toBe('');
  });

  it('B1: no alert when vacuum entity is absent entirely', () =>
    expect(render({ [`sensor.${n}_last_error_code`]: st('2', { description: 'Brush stuck' }) })).toBe(''));

  it('B1: active via error_code attribute even when vacuum state is not "error" (e.g. paused)', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('paused', { error_code: 15 }),
      [`sensor.${n}_last_error_code`]: st('15', { description: 'Reboot required' }),
    });
    expect(html).toContain('Error: Reboot required');
  });

  it('B1: falls back to vacuum error attributes when sensor is unusable', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 7, error: 'Wheel problem' }),
      [`sensor.${n}_last_error_code`]: st('unknown'),
    });
    expect(html).toContain('Error: Wheel problem');
  });

  it('B1: fallback without error message uses the code', () => {
    const html = render({ [`vacuum.${n}`]: st('error', { error_code: 7 }) });
    expect(html).toContain('Error: Error 7');
  });

  it('no alert when error sensor state is "0"', () =>
    expect(render({
      [`vacuum.${n}`]:                 st('docked', {}),
      [`sensor.${n}_last_error_code`]: st('0'),
    })).toBe(''));

  it('no alert when error sensor state is empty string', () =>
    expect(render({
      [`vacuum.${n}`]:                 st('docked', {}),
      [`sensor.${n}_last_error_code`]: st(''),
    })).toBe(''));

  it('escapes XSS in error label', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 1 }),
      [`sensor.${n}_last_error_code`]: st('1', { description: '<img onerror=x>' }),
    });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('escapes XSS in vacuum fallback error message', () => {
    const html = render({ [`vacuum.${n}`]: st('error', { error_code: 1, error: '<script>x</script>' }) });
    expect(html).not.toContain('<script>');
  });

  // ── v3.3: maintenance is the Care tab's "To do" now ─────────────
  it('v3.3: maintenance_due raises no alert — Care shows the integration\'s entries instead', () =>
    expect(render({ [`binary_sensor.${n}_maintenance_due`]: st('on'), [`sensor.${n}_readiness`]: st('ready') })).toBe(''));

  it('Wave A5: bin_full readiness → "Bin full — empty to continue"', () => {
    const html = render({
      [`binary_sensor.${n}_maintenance_due`]: st('on'),
      [`sensor.${n}_readiness`]:             st('bin_full'),
    });
    expect(html).toContain('Bin full — empty to continue');
    expect(html).not.toContain('Maintenance due');
  });

  // ── Priority ordering ───────────────────────────
  it('error (P1) takes priority over maintenance (P2)', () => {
    const html = render({
      [`vacuum.${n}`]:                        st('error', { error_code: 2 }),
      [`sensor.${n}_last_error_code`]:        st('2', { description: 'Error desc' }),
      [`binary_sensor.${n}_maintenance_due`]: st('on'),
    });
    expect(html).toContain('Error desc');
    expect(html).not.toContain('Maintenance due');
  });

  it('v3.3: a fast-wearing filter raises no alert — its entry carries the wear rate', () =>
    expect(render({
      [`sensor.${n}_filter_wear_rate`]:       st('3.5'),
      [`sensor.${n}_filter_remaining_hours`]: st('50', { threshold_hours: 200 }),
    }, { ...defaultCaps, hasWearRate: true })).toBe(''));

  // ── Priority 5 — nav quality (Wave B4) ─────────
  it('Wave B4: nav quality < 60 → alert', () => {
    const html = render({ [`sensor.${n}_nav_quality`]: st('42') });
    expect(html).toContain('Navigation quality low (42/100)');
    expect(html).toContain('lighting');
  });

  it('Wave B4: nav quality >= 60 → no alert', () =>
    expect(render({ [`sensor.${n}_nav_quality`]: st('75') })).toBe(''));

  it('Wave B4: nav quality sensor absent → no alert', () =>
    expect(render()).toBe(''));

});

// ── A3: consecutive skips alert (sensor, not binary_sensor) ───────────────────
describe('renderAlertZone() — A3 consecutive skips alert', () => {
  it('shows skips alert when sensor state is "3"', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('3') });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasConsecutiveSkips: true }, n);
    expect(html).toContain('blocked from cleaning');
    expect(html).toContain('3 consecutive times');
  });

  it('shows "1 consecutive time" (singular) when sensor state is "1"', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('1') });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasConsecutiveSkips: true }, n);
    expect(html).toContain('1 consecutive time');
    expect(html).not.toContain('1 consecutive times');
  });

  it('no alert when sensor state is "0"', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('0') });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasConsecutiveSkips: true }, n);
    expect(html).toBe('');
  });

  it('no alert when cap is false regardless of sensor state', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('5') });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasConsecutiveSkips: false }, n);
    expect(html).toBe('');
  });
});

describe('renderAlertZone() — F6a wifi floor alert (SC1: migrated to wifi_health)', () => {
  const n = 'roomba';

  // SC1 (integration v2.7.0): sensor.*_recent_wifi_floor deprecated, removed
  // in v3.0. The replacement entity sensor.*_wifi_health exposes the floor
  // concept via the `weakest_bucket_observed` attribute (0–4 int), not its
  // own state (which is a different metric — average quality %). See
  // WIFI_FLOOR_MIGRATION comment in alert-zone.ts for the full rationale.

  it('shows wifi alert when weakest_bucket_observed=1 (25% after normalisation)', () => {
    // bucket=1 → 25%, which is < 50 threshold → alert fires
    const hass = makeHass({
      [`sensor.${n}_wifi_health`]: st('72', { weakest_bucket_observed: 1 }),
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasWifiFloor: true }, n);
    expect(html).toContain('Wi-Fi signal dropped to 25%');
  });

  it('does not show wifi alert when weakest_bucket_observed=2 (50%, at threshold)', () => {
    // bucket=2 → 50%, which is not < 50 → no alert
    const hass = makeHass({
      [`sensor.${n}_wifi_health`]: st('80', { weakest_bucket_observed: 2 }),
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasWifiFloor: true }, n);
    expect(html).toBe('');
  });

  it('does not show wifi alert when weakest_bucket_observed=3 (75%)', () => {
    const hass = makeHass({
      [`sensor.${n}_wifi_health`]: st('88', { weakest_bucket_observed: 3 }),
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasWifiFloor: true }, n);
    expect(html).toBe('');
  });

  it('does not show wifi alert when weakest_bucket_observed attribute is absent', () => {
    // Entity present (hasWifiFloor true via flag) but attribute missing —
    // e.g. no records in the cloud window yet. Must not throw or show '0%'.
    const hass = makeHass({
      [`sensor.${n}_wifi_health`]: st('80'),
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasWifiFloor: true }, n);
    expect(html).toBe('');
  });

  it('nav quality (P5) stands above the wifi floor alert (P7)', () => {
    const hass = makeHass({
      [`sensor.${n}_nav_quality`]:  st('45'),
      [`sensor.${n}_wifi_health`]:  st('72', { weakest_bucket_observed: 1 }),  // bucket=1 → 25% → alert would fire
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasWifiFloor: true }, n);
    expect(html).toContain('Wi-Fi');
    expect(html.indexOf('Navigation quality low')).toBeGreaterThan(-1);
    expect(html.indexOf('Navigation quality low')).toBeLessThan(html.indexOf('Wi-Fi'));
  });
});

// ── A3: skips alert priority interaction ──────────────────────────────────────
describe('renderAlertZone() — A3 skips alert priority', () => {
  it('nav quality (P5) stands above skips (P6)', () => {
    const hass = makeHass({
      [`sensor.${n}_nav_quality`]:                st('42'),
      [`sensor.${n}_consecutive_clean_skips`]:    st('3'),
    });
    const html = renderAlertZone(hass, baseConfig, { ...defaultCaps, hasConsecutiveSkips: true }, n);
    expect(html).toContain('blocked from cleaning');
    expect(html.indexOf('Navigation quality low')).toBeGreaterThan(-1);
    expect(html.indexOf('Navigation quality low')).toBeLessThan(html.indexOf('blocked from cleaning'));
  });
});

// ── B5: unknown state guard ───────────────────────────────────────────────────
describe('renderAlertZone() — error sensor unknown state (B5)', () => {
  it('shows no alert when last_error_code state is "unknown"', () => {
    const html = render({ [`sensor.${n}_last_error_code`]: st('unknown') });
    expect(html).toBe('');
  });

  it('shows no alert when last_error_code state is "unavailable"', () => {
    const html = render({ [`sensor.${n}_last_error_code`]: st('unavailable') });
    expect(html).toBe('');
  });

  it('shows label as alert title when state is a real error code', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 17 }),
      [`sensor.${n}_last_error_code`]: st('17', { description: 'Path blocked', action: 'Clear the path.' }),
    });
    expect(html).toContain('Error: Path blocked');
    expect(html).toContain('Clear the path.');
  });

  it('falls back to "Error N" when label attribute absent', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 99 }),
      [`sensor.${n}_last_error_code`]: st('99', {}),
    });
    expect(html).toContain('Error: Error 99');
    expect(html).not.toContain('Robot error');
  });

  it('never shows "Robot error" fallback', () => {
    const html = render({
      [`vacuum.${n}`]:                 st('error', { error_code: 17 }),
      [`sensor.${n}_last_error_code`]: st('17', {}),
    });
    expect(html).not.toContain('Robot error');
  });
});

// ── v2.0: alert category tagging (tab badge source of truth) ───────────────
describe('hasAlertForTab() — category tagging shared with renderAlertZone()', () => {
  it('wifi floor alert is tagged history, not health', () => {
    const hass = makeHass({ [`sensor.${n}_wifi_health`]: st('72', { weakest_bucket_observed: 1 }) });
    const caps = { ...defaultCaps, hasWifiFloor: true };
    expect(hasAlertForTab(hass, caps, n, 'history')).toBe(true);
    expect(hasAlertForTab(hass, caps, n, 'health')).toBe(false);
  });

  it('consecutive skips alert is tagged health, not history', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('3') });
    const caps = { ...defaultCaps, hasConsecutiveSkips: true };
    expect(hasAlertForTab(hass, caps, n, 'health')).toBe(true);
    expect(hasAlertForTab(hass, caps, n, 'history')).toBe(false);
  });

  it('v3.3: maintenance due is no alert of any tab (Care counts the integration\'s entries)', () => {
    const hass = makeHass({ [`binary_sensor.${n}_maintenance_due`]: st('on') });
    expect(hasAlertForTab(hass, defaultCaps, n, 'health')).toBe(false);
  });

  it('navigation quality alert is tagged health', () => {
    const hass = makeHass({ [`sensor.${n}_nav_quality`]: st('40') });
    expect(hasAlertForTab(hass, defaultCaps, n, 'health')).toBe(true);
  });

  it('error alert (priority 1) is tagged neither history nor health — already live in header', () => {
    const hass = makeHass({ [`sensor.${n}_last_error_code`]: st('17', {}) });
    expect(hasAlertForTab(hass, defaultCaps, n, 'history')).toBe(false);
    expect(hasAlertForTab(hass, defaultCaps, n, 'health')).toBe(false);
  });

  it('false for both tabs when no alerts are active', () => {
    const hass = makeHass();
    expect(hasAlertForTab(hass, defaultCaps, n, 'history')).toBe(false);
    expect(hasAlertForTab(hass, defaultCaps, n, 'health')).toBe(false);
  });

  it('a lower-priority category alert is still flagged even when a higher-priority alert of a different category is also active', () => {
    // Regression guard for the refactor: renderAlertZone only ever shows
    // the single highest-priority alert as banner text, but badges must
    // reflect ALL active categories independently of which one "wins" the
    // banner slot.
    const hass = makeHass({
      [`sensor.${n}_last_error_code`]: st('17', {}),               // priority 1, category 'none'
      [`sensor.${n}_wifi_health`]: st('72', { weakest_bucket_observed: 1 }), // priority 7, category 'history'
    });
    const caps = { ...defaultCaps, hasWifiFloor: true };
    expect(hasAlertForTab(hass, caps, n, 'history')).toBe(true);
  });
});

describe('renderAlertZone() — v2.2.0 F3b layout change alert', () => {
  it('shows alert when layout_change_detected is on', () => {
    const html = render({ [`binary_sensor.${n}_layout_change_detected`]: st('on') });
    expect(html).toContain('Room layout may have changed');
  });

  it('no alert when off or absent', () => {
    expect(render({ [`binary_sensor.${n}_layout_change_detected`]: st('off') })).toBe('');
    expect(render({})).toBe('');
  });

  it('is tagged health for the tab badge', () => {
    const hass = makeHass({ [`binary_sensor.${n}_layout_change_detected`]: st('on') });
    expect(hasAlertForTab(hass, defaultCaps, n, 'health')).toBe(true);
    expect(hasAlertForTab(hass, defaultCaps, n, 'history')).toBe(false);
  });

  it('stands below consecutive skips (P6)', () => {
    const html = render({
      [`binary_sensor.${n}_layout_change_detected`]: st('on'),
      [`sensor.${n}_consecutive_clean_skips`]:       st('3'),
    }, { ...defaultCaps, hasConsecutiveSkips: true });
    expect(html).toContain('Room layout');
    expect(html.indexOf('blocked from cleaning')).toBeGreaterThan(-1);
    expect(html.indexOf('blocked from cleaning')).toBeLessThan(html.indexOf('Room layout'));
  });
});

describe('renderAlertZone() — v2.2.0 R1 degenerate active-error fallback', () => {
  it('vacuum state error with no code and no message → generic header wording, never "Error: Error"', () => {
    const html = render({ [`vacuum.${n}`]: st('error', {}) });
    expect(html).toContain('Robot error — check the iRobot app');
    expect(html).not.toContain('Error: Error');
  });
});

// ── v3.0 B2 — Prime error through the robot model ────────────────────────
import { primeCombo } from '../fixtures/robots';
import { collectAlerts as collect3 } from '../../src/zones/alert-zone';
import { defaultCaps as caps3 } from '../helpers';

describe('collectAlerts() — v3.0 Prime error', () => {
  it('Prime error: title as text, description as subtext', () => {
    const hass = primeCombo([['sensor.combo_prime_error', 'error', 'Error 18', {
      error_code: 18, error_title: 'Docking issue', error_description: 'Clear the dock area.',
    }]]);
    const a = collect3(hass, caps3, 'combo').find(x => x.priority === 1);
    expect(a?.text).toContain('Docking issue');
    expect(a?.subtext).toBe('Clear the dock area.');
  });
  it('Prime: vacuum in error without words → generic, once', () => {
    const hass = primeCombo([['vacuum.combo', null, 'error', { friendly_name: 'Combo' }]]);
    const p1 = collect3(hass, caps3, 'combo').filter(x => x.priority === 1);
    expect(p1).toHaveLength(1);
    expect(p1[0].text).toContain('iRobot app');
  });
  it('negative control: no error → no priority-1 alert', () =>
    expect(collect3(primeCombo(), caps3, 'combo').some(x => x.priority === 1)).toBe(false));
});

import { classicI7 } from '../fixtures/robots';
describe('collectAlerts() — v3.0 Classic stale error', () => {
  it('error_code left on the vacuum after docking, error sensor unknown → no banner', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'docked', { friendly_name: 'i7', error_code: 2, error: 'Brush stuck' }],
      ['sensor.i7_last_error_code', 'last_error_code', '2', { description: 'Brush stuck' }],
    ]);
    expect(collect3(hass, caps3, 'i7').some(a => a.priority === 1)).toBe(false);
  });
  it('negative control: error sensor live → banner with the description', () => {
    const hass = classicI7([
      ['vacuum.i7', null, 'paused', { friendly_name: 'i7', error_code: 2 }],
      ['sensor.i7_error', 'error', 'Brush stuck'],
      ['sensor.i7_last_error_code', 'last_error_code', '2', { description: 'Brush stuck', action: 'Clear hair' }],
    ]);
    const a = collect3(hass, caps3, 'i7').find(x => x.priority === 1);
    expect(a?.text).toContain('Brush stuck');
    expect(a?.subtext).toBe('Clear hair');
  });
});

// ── v3.0.1 #33 — bin full / bin missing independent of maintenance ───────
describe('collectAlerts() — #33 bin alerts (field report @azrael-229, i7+)', () => {
  const texts = (states: Record<string, ReturnType<typeof st>>) =>
    collectAlerts(makeHass(states), defaultCaps, n).map(a => a.text);
  it('bin full with maintenance NOT due → alert (was invisible up to 3.0.0)', () => {
    const tx = texts({ [`binary_sensor.${n}_bin_full`]: st('on'), [`binary_sensor.${n}_maintenance_due`]: st('off'),
      [`sensor.${n}_readiness`]: st('bin_full') });
    expect(tx).toContain('Bin full — empty to continue');
  });
  it('the binary sensor decides — readiness flapping to saving_map keeps the alert', () =>
    expect(texts({ [`binary_sensor.${n}_bin_full`]: st('on'), [`sensor.${n}_readiness`]: st('saving_map') }))
      .toContain('Bin full — empty to continue'));
  it('…and a stale readiness bin_full does not raise it when the sensor says off', () =>
    expect(texts({ [`binary_sensor.${n}_bin_full`]: st('off'), [`sensor.${n}_readiness`]: st('bin_full') }))
      .not.toContain('Bin full — empty to continue'));
  it('bin missing: bin_present off, or readiness no_bin without the sensor', () => {
    expect(texts({ [`binary_sensor.${n}_bin_present`]: st('off') })).toContain('Bin missing — put it back to continue');
    expect(texts({ [`sensor.${n}_readiness`]: st('no_bin') })).toContain('Bin missing — put it back to continue');
  });
  it('readiness fallback without bin sensors (e.g. Prime bin full)', () =>
    expect(texts({ [`sensor.${n}_readiness`]: st('bin_full') })).toContain('Bin full — empty to continue'));
  it('robot unreachable (sensor unavailable) → no guess', () =>
    expect(texts({ [`binary_sensor.${n}_bin_full`]: st('unavailable'), [`sensor.${n}_readiness`]: st('bin_full') }))
      .not.toContain('Bin full — empty to continue'));
  it('bin full and maintenance due: the bin once, no maintenance line (v3.3: that is Care\'s To do)', () => {
    const tx = collectAlerts(makeHass({ [`binary_sensor.${n}_bin_full`]: st('on'), [`binary_sensor.${n}_maintenance_due`]: st('on'),
      [`sensor.${n}_readiness`]: st('bin_full') }), defaultCaps, n).sort((a, b) => a.priority - b.priority).map(a => a.text);
    expect(tx).toEqual(['Bin full — empty to continue']);
  });
  it('a ready robot raises nothing', () =>
    expect(texts({ [`binary_sensor.${n}_bin_full`]: st('off'), [`binary_sensor.${n}_bin_present`]: st('on'),
      [`sensor.${n}_readiness`]: st('ready') })).toEqual([]));
});

it('3.5: nothing to say is null, not an empty template — the card holds a note for 100 ms after it is gone', () => {
  expect(template(makeHass({ [`vacuum.${n}`]: st('docked') }), baseConfig, defaultCaps, n)).toBeNull();
});
