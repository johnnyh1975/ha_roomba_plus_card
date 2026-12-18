// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { availableTabs, defaultTab, startsCollapsed, healthTabHasBadge, historyTabHasBadge, renderTabBar as renderTabBarTemplate, tabKeyTarget } from '../src/tabs';
import { toHtml } from './lit-string';
const renderTabBar = (...a: Parameters<typeof renderTabBarTemplate>) => toHtml(renderTabBarTemplate(...a));
import { makeHass, defaultCaps, baseConfig, st } from './helpers';

describe('availableTabs()', () => {
  // Review P4: a configured tab the robot does not have falls back.
  it('default_tab this robot has not falls back to the usual tab', () => {
    expect(defaultTab({ ...baseConfig, default_tab: 'plan' }, defaultCaps, ['history', 'health', 'settings'])).toBe('history');
    expect(defaultTab({ ...baseConfig, default_tab: 'plan' }, defaultCaps, ['history', 'health', 'plan', 'settings'])).toBe('plan');
    expect(defaultTab({ ...baseConfig, default_tab: 'plan' }, defaultCaps)).toBe('plan');
  });
  // v3.4 (Z1): the Plan tab, between Care and ⚙, where the robot has a schedule.
  it('offers the Plan tab before ⚙ when the robot has a schedule, unless show_schedule is off', () => {
    expect(availableTabs(baseConfig, defaultCaps, 'en', true).map(t => t.id)).toEqual(['history', 'health', 'plan', 'settings']);
    expect(availableTabs(baseConfig, defaultCaps, 'en', false).map(t => t.id)).not.toContain('plan');
    expect(availableTabs({ ...baseConfig, show_schedule: false }, defaultCaps, 'en', true).map(t => t.id)).not.toContain('plan');
    expect(availableTabs(baseConfig, defaultCaps, 'de', true).find(t => t.id === 'plan')?.label).toBe('Plan');
  });

  it('includes Map tab for standalone robot with hasCoverageImage', () => {
    const tabs = availableTabs(baseConfig, { ...defaultCaps, hasCoverageImage: true });
    expect(tabs.map(t => t.id)).toContain('map');
  });

  it('omits Map tab for standalone robot without hasCoverageImage (NONE tier)', () => {
    const tabs = availableTabs(baseConfig, defaultCaps);
    expect(tabs.map(t => t.id)).not.toContain('map');
  });

  it('omits Map tab in companion mode even when hasCoverageImage is true', () => {
    const tabs = availableTabs({ ...baseConfig, mode: 'companion' }, { ...defaultCaps, hasCoverageImage: true });
    expect(tabs.map(t => t.id)).not.toContain('map');
  });

  it('always includes History, Health, and Settings tabs', () => {
    const tabs = availableTabs(baseConfig, defaultCaps);
    const ids = tabs.map(t => t.id);
    expect(ids).toContain('history');
    expect(ids).toContain('health');
    expect(ids).toContain('settings');
  });
});

describe('defaultTab()', () => {
  it('defaults to map for standalone robot with hasCoverageImage', () => {
    expect(defaultTab(baseConfig, { ...defaultCaps, hasCoverageImage: true })).toBe('map');
  });

  it('defaults to history for standalone robot without hasCoverageImage', () => {
    expect(defaultTab(baseConfig, defaultCaps)).toBe('history');
  });

  it('defaults to history in companion mode even with hasCoverageImage', () => {
    expect(defaultTab({ ...baseConfig, mode: 'companion' }, { ...defaultCaps, hasCoverageImage: true })).toBe('history');
  });

  it('honours config.default_tab override', () => {
    expect(defaultTab({ ...baseConfig, default_tab: 'health' }, { ...defaultCaps, hasCoverageImage: true })).toBe('health');
  });

  // v3.0.1 #31: 'none' is not a tab — the first tap expands the normal default.
  it("default_tab: none resolves to the normal default tab and starts collapsed", () => {
    const cfg = { ...baseConfig, default_tab: 'none' as const };
    expect(defaultTab(cfg, { ...defaultCaps, hasCoverageImage: true })).toBe('map');
    expect(defaultTab(cfg, defaultCaps)).toBe('history');
    expect(startsCollapsed(cfg)).toBe(true);
    expect(startsCollapsed(baseConfig)).toBe(false);
    expect(startsCollapsed({ ...baseConfig, default_tab: 'history' })).toBe(false);
  });
});

describe('healthTabHasBadge()', () => {
  const n = 'roomba';

  it('false when robot_health_score is healthy (>= 60)', () => {
    const hass = makeHass({ [`sensor.${n}_robot_health_score`]: st('82') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasRobotHealthScore: true }, n)).toBe(false);
  });

  it('true when robot_health_score < 60', () => {
    const hass = makeHass({ [`sensor.${n}_robot_health_score`]: st('45') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasRobotHealthScore: true }, n)).toBe(true);
  });

  it('false when robot_health_score is calibrating (unknown)', () => {
    const hass = makeHass({ [`sensor.${n}_robot_health_score`]: st('unknown') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasRobotHealthScore: true }, n)).toBe(false);
  });

  it('v3.3 (review F6): no card-side 90-day rule — a long-ago clean is the integration\'s to judge', () => {
    const old = new Date(Date.now() - 95 * 86400000).toISOString();
    const hass = makeHass({ [`sensor.${n}_wheel_last_cleaned`]: st(old) });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasMaintenanceCalendar: true }, n)).toBe(false);
  });

  it('false when maintenance sensors are recent', () => {
    const recent = new Date(Date.now() - 5 * 86400000).toISOString();
    const hass = makeHass({ [`sensor.${n}_wheel_last_cleaned`]: st(recent) });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasMaintenanceCalendar: true }, n)).toBe(false);
  });

  it('false when neither capability is present', () => {
    const hass = makeHass();
    expect(healthTabHasBadge(hass, defaultCaps, n)).toBe(false);
  });

  // ── v2.3.0: Rooms-Overdue badge ──────────────────────────────────────────
  it('true when rooms_overdue count > 0', () => {
    const hass = makeHass({ [`sensor.${n}_rooms_overdue`]: st('2') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasRoomsOverdue: true }, n)).toBe(true);
  });

  it('false when rooms_overdue count is 0', () => {
    const hass = makeHass({ [`sensor.${n}_rooms_overdue`]: st('0') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasRoomsOverdue: true }, n)).toBe(false);
  });

  it('false when hasRoomsOverdue capability absent, even with a nonzero-looking entity', () => {
    const hass = makeHass({ [`sensor.${n}_rooms_overdue`]: st('2') });
    expect(healthTabHasBadge(hass, defaultCaps, n)).toBe(false);
  });

  // ── v2.0: alert category integration (shared source of truth with alert-zone.ts) ──
  it('true when consecutive_clean_skips alert is active (category: health)', () => {
    const hass = makeHass({ [`sensor.${n}_consecutive_clean_skips`]: st('2') });
    expect(healthTabHasBadge(hass, { ...defaultCaps, hasConsecutiveSkips: true }, n)).toBe(true);
  });

  it('true when navigation quality alert is active (category: health)', () => {
    const hass = makeHass({ [`sensor.${n}_nav_quality`]: st('45') });
    expect(healthTabHasBadge(hass, defaultCaps, n)).toBe(true);
  });

  it('false when no score/maintenance/alert condition is active', () => {
    const hass = makeHass({ [`sensor.${n}_nav_quality`]: st('85') });
    expect(healthTabHasBadge(hass, defaultCaps, n)).toBe(false);
  });
});

describe('historyTabHasBadge()', () => {
  const n = 'roomba';

  it('true when the wifi floor alert is active (weakest_bucket_observed < 2)', () => {
    const hass = makeHass({ [`sensor.${n}_wifi_health`]: st('72', { weakest_bucket_observed: 1 }) });
    expect(historyTabHasBadge(hass, { ...defaultCaps, hasWifiFloor: true }, n)).toBe(true);
  });

  it('false when wifi signal is fine', () => {
    const hass = makeHass({ [`sensor.${n}_wifi_health`]: st('88', { weakest_bucket_observed: 3 }) });
    expect(historyTabHasBadge(hass, { ...defaultCaps, hasWifiFloor: true }, n)).toBe(false);
  });

  it('false when hasWifiFloor is false', () => {
    const hass = makeHass({ [`sensor.${n}_wifi_health`]: st('72', { weakest_bucket_observed: 1 }) });
    expect(historyTabHasBadge(hass, defaultCaps, n)).toBe(false);
  });

  it('does not fire for health-category alerts (e.g. maintenance due)', () => {
    const hass = makeHass({ [`binary_sensor.${n}_maintenance_due`]: st('on') });
    expect(historyTabHasBadge(hass, defaultCaps, n)).toBe(false);
  });
});

describe('renderTabBar() — collapsed (v3.0.1 #31)', () => {
  it('no tab is highlighted when the panel is collapsed', () => {
    const tabs = availableTabs(baseConfig, { ...defaultCaps, hasCoverageImage: true });
    const html = renderTabBar(tabs, null);
    expect(html).not.toContain('rpc-tab-btn--active');
    expect(html).not.toContain('aria-selected="true"');
    expect(html.match(/data-tab="/g)?.length).toBe(tabs.length);
  });
});

describe('renderTabBar()', () => {
  const tabs = availableTabs(baseConfig, { ...defaultCaps, hasCoverageImage: true });

  it('marks the active tab with rpc-tab-btn--active', () => {
    const html = renderTabBar(tabs, 'history');
    const historyBtn = html.match(/<button[^>]*data-tab="history"[^>]*>/)?.[0] ?? '';
    expect(historyBtn).toContain('rpc-tab-btn--active');
  });

  it('does not mark inactive tabs as active', () => {
    const html = renderTabBar(tabs, 'history');
    const mapBtn = html.match(/<button[^>]*data-tab="map"[^>]*>/)?.[0] ?? '';
    expect(mapBtn).not.toContain('rpc-tab-btn--active');
  });

  it('renders a badge dot when requested', () => {
    const html = renderTabBar(tabs, 'history', { health: true });
    expect(html).toContain('rpc-tab-badge');
  });

  it('omits badge when not requested', () => {
    const html = renderTabBar(tabs, 'history', { health: false });
    expect(html).not.toContain('rpc-tab-badge');
  });
});

describe('healthTabHasBadge() — Prime rooms overdue (integration 4.2.19)', () => {
  it('badges for overdue rooms on sensor.{n}_prime_rooms_overdue', () =>
    expect(healthTabHasBadge(makeHass({ 'sensor.roomba_prime_rooms_overdue': st('2') }),
      { ...defaultCaps, hasRoomsOverdue: true }, 'roomba')).toBe(true));
});

// ── v3.0 C — Map tab on the rooms map ────────────────────────────────────
describe('availableTabs() — v3.0 rooms map', () => {
  it('a rooms map alone brings the Map tab (Prime has no coverage map)', () => {
    const tabs = availableTabs(baseConfig, { ...defaultCaps, hasRoomsMap: true, hasCoverageImage: false });
    expect(tabs[0].id).toBe('map');
    expect(defaultTab(baseConfig, { ...defaultCaps, hasRoomsMap: true })).toBe('map');
  });
  it('neither map → no Map tab (negative control)', () =>
    expect(availableTabs(baseConfig, { ...defaultCaps, hasRoomsMap: false, hasCoverageImage: false }).some(t => t.id === 'map')).toBe(false));
  it('the health tab is called Care now (id unchanged)', () => {
    const care = availableTabs(baseConfig, defaultCaps).find(t => t.id === 'health');
    expect(care?.label).toBe('Care');
  });
});

describe('tab bar — v3.1 WAI-ARIA tabs (U31, U32, U21)', () => {
  const tabs = availableTabs(baseConfig, { ...defaultCaps, hasCoverageImage: true });
  it('one tab in the Tab order: the active one', () => {
    const html = renderTabBar(tabs, 'history');
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    expect(html.match(/<button[^>]*data-tab="history"[^>]*>/)?.[0]).toContain('tabindex="0"');
  });
  it('collapsed: the first tab is the one in the Tab order', () =>
    expect(renderTabBar(tabs, null).match(/<button[^>]*data-tab="map"[^>]*>/)?.[0]).toContain('tabindex="0"'));
  it('each tab controls the panel and has an id for it', () => {
    const html = renderTabBar(tabs, 'history');
    expect(html).toContain('id="rpc-tab-history"');
    expect(html.match(/aria-controls="rpc-tab-panel"/g)?.length).toBe(tabs.length);
  });
  it('the ⚙ tab has a name', () =>
    expect(renderTabBar(availableTabs(baseConfig, defaultCaps, 'de'), 'history', {}, 'de')).toContain('aria-label="Einstellungen"'));
  it('a badge is part of the name, not only a dot', () =>
    expect(renderTabBar(tabs, 'history', { health: true })).toContain('aria-label="Care — has notes"'));
  it('arrow keys wrap, Home and End jump', () => {
    const ids = tabs.map(tb => tb.id);
    expect(tabKeyTarget(ids, 'map', 'ArrowLeft')).toBe('settings');
    expect(tabKeyTarget(ids, 'settings', 'ArrowRight')).toBe('map');
    expect(tabKeyTarget(ids, 'health', 'Home')).toBe('map');
    expect(tabKeyTarget(ids, 'map', 'End')).toBe('settings');
    expect(tabKeyTarget(ids, 'map', 'a')).toBeNull();
  });
});
