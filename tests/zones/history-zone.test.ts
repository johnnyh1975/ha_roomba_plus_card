// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import type { HistoryZoneState } from '../../src/zones/history-zone';
import * as T from '../../src/zones/history-zone';
import { toHtml } from '../lit-string';
import { makeHass, defaultCaps, fullCaps, baseConfig, st } from '../helpers';
import type { DaySummary, MissionRecord } from '../../src/types';
import { COVERAGE_LEGEND_HIGH, COVERAGE_LEGEND_LOW } from '../../src/heatmap';

const n = 'roomba';
const renderHistoryZone = (...a: Parameters<typeof T.renderHistoryZone>): string => { const r = T.renderHistoryZone(...a); return typeof r === 'symbol' ? '' : toHtml(r); };

const emptyState: HistoryZoneState = {
  data: null, loading: false, error: null,
  openDay: null, dayMissions: null, openDaySummary: null,
  lifetimeExpanded: false,
  historyTab: 'calendar', hazards: [],
};

function render(
  states: Record<string, ReturnType<typeof st>> = {},
  stateOpts: Partial<HistoryZoneState> = {},
  configOpts = {},
) {
  return renderHistoryZone(
    makeHass(states),
    { ...baseConfig, ...configOpts },
    fullCaps,
    n,
    { ...emptyState, ...stateOpts },
    false,
  );
}

describe('renderHistoryZone() — visibility', () => {
  it('returns empty string when show_history: false', () => {
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_history: false },
      defaultCaps, n, emptyState, false,
    );
    expect(html).toBe('');
  });
});

describe('renderHistoryZone() — loading and errors', () => {
  it('skeleton shown when loading and no data', () => {
    const html = render({}, { loading: true, data: null });
    expect(html).toContain('svg');
    expect(html).toContain('rpc-skel');
  });

  it('error message shown when error', () => {
    const html = render({}, { error: 'History temporarily unavailable' });
    expect(html).toContain('History temporarily unavailable');
  });

  it('partial history message shown when data.length < days', () => {
    const data: DaySummary[] = [{ date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 200, result: 'completed' }];
    const html = render({}, { data });
    expect(html).toContain('full history builds over time');
  });

  it('heatmap SVG rendered when data present', () => {
    const data: DaySummary[] = Array.from({ length: 28 }, (_, i) => ({
      date: `2025-04-${String(i + 1).padStart(2, '0')}`,
      total: 1, completed: 1, stuck: 0, area_sqft: 100, result: 'completed' as const,
    }));
    const html = render({}, { data });
    expect(html).toContain('<svg');
  });
});

describe('renderHistoryZone() — summary bar', () => {
  it('streak shown when sensor > 0', () => {
    const html = render({ [`sensor.${n}_clean_streak`]: st('14') });
    expect(html).toContain('14-day streak');
  });

  it('streak hidden when sensor is 0', () => {
    const html = render({ [`sensor.${n}_clean_streak`]: st('0') });
    expect(html).not.toContain('streak');
  });

  it('completion rate shown', () => {
    const html = render({ [`sensor.${n}_completion_rate_30d`]: st('92') });
    expect(html).toContain('92% completion rate');
  });
});

describe('renderHistoryZone() — problem zone', () => {
  it('problem zone callout shown when hasProblemZone + stuck count > 0', () => {
    const html = render({
      [`sensor.${n}_problem_zone`]:    st('Bedroom'),
      [`sensor.${n}_stuck_count_30d`]: st('3'),
    });
    expect(html).toContain('Bedroom');
    expect(html).toContain('stuck 3×');
  });

  it('problem zone callout hidden when stuck count is 0', () => {
    const html = render({
      [`sensor.${n}_problem_zone`]:    st('Bedroom'),
      [`sensor.${n}_stuck_count_30d`]: st('0'),
    });
    expect(html).not.toContain('stuck');
  });
});

describe('renderHistoryZone() — day detail popover', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 2, completed: 2, stuck: 0, area_sqft: 412, result: 'completed' };
  const missions: MissionRecord[] = [
    {
      id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: null,
      duration_min: 37, run_min: null, area_sqft: 412, result: 'completed',
      initiator: 'schedule', zones: ['Kitchen', 'Hallway'], error_code: null,
      recharges: null, evacuations: null, dirt_events: null, wifi_signal: null, source: 'local',
    },
  ];

  it('popover shown when openDay set with missions', () => {
    const html = render({}, { openDay: '2025-05-14', dayMissions: missions, openDaySummary: summary });
    expect(html).toContain('rpc-day-popover');
    expect(html).toContain('Kitchen');
  });

  it('"No missions this day" when total=0', () => {
    const zeroSummary = { ...summary, total: 0 };
    const html = render({}, { openDay: '2025-05-14', dayMissions: [], openDaySummary: zeroSummary });
    expect(html).toContain('No missions this day');
  });

  it('aggregate shown when no per-mission data but total > 0', () => {
    const html = render({}, { openDay: '2025-05-14', dayMissions: [], openDaySummary: summary });
    expect(html).toContain('Per-mission detail not available');
    expect(html).toContain('2 missions');
  });

  it('escapes zone names', () => {
    const ms: MissionRecord[] = [{
      id: 'm1', started_at: '2025-05-14T07:00:00Z', ended_at: null,
      duration_min: 30, run_min: null, area_sqft: null, result: 'completed',
      initiator: 'manual', zones: ['Kitchen & Dining'], error_code: null,
      recharges: null, evacuations: null, dirt_events: null, wifi_signal: null, source: 'local',
    }];
    const html = render({}, { openDay: '2025-05-14', dayMissions: ms, openDaySummary: summary });
    expect(html).toContain('Kitchen &amp; Dining');
  });

  // ── v2.0.2: three-tier mission result classification ─────────────────────
  // Supersedes the v2.0.1 binary success/failure icon fix. User feedback:
  // "stuck_and_resumed ist aus cloud sicht completed, battery error kann
  // auch aus cloud sicht completed sein — in beiden fällen wurde die
  // mission beendet." The binary model conflated "did the mission end"
  // with "was it a clean success." Three tiers per
  // REST_API_CONTRACT.md's result enumeration:
  //   success ✓ — completed, stuck_and_resumed
  //   caution ⚠ — mission ended with an incident: cancelled,
  //               cancelled_by_user, error/error_* (e.g. error_battery),
  //               and unclassified 'unknown' (treated cautiously, not as
  //               a hard failure, since its actual severity is unknown)
  //   failure ✗ — robot stuck and never recovered, or never started:
  //               stuck, stuck_and_abandoned, blocked_timeout
  describe('v2.0.2 three-tier mission result classification', () => {
    const mkMission = (result: string): MissionRecord => ({
      id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: null,
      duration_min: 37, run_min: null, area_sqft: 412, result: result as MissionRecord['result'],
      initiator: 'schedule', zones: [], error_code: null,
      recharges: null, evacuations: null, dirt_events: null, wifi_signal: null, source: 'local',
    });

    const expectTier = (result: string, expectedClass: string) => {
      const html = render({}, { openDay: '2025-05-14', dayMissions: [mkMission(result)], openDaySummary: summary });
      const otherClasses = ['rpc-day-ok', 'rpc-day-caution', 'rpc-day-err'].filter(c => c !== expectedClass);
      expect(html).toContain(expectedClass);
      otherClasses.forEach(c => expect(html).not.toContain(c));
    };

    it('completed → success (✓)', () => expectTier('completed', 'rpc-day-ok'));
    it('stuck_and_resumed → success (✓) — counted as completed by the integration', () =>
      expectTier('stuck_and_resumed', 'rpc-day-ok'));

    it('cancelled → caution (⚠) — mission ended, not a hard failure', () =>
      expectTier('cancelled', 'rpc-day-caution'));
    it('cancelled_by_user → caution (⚠)', () => expectTier('cancelled_by_user', 'rpc-day-caution'));
    it('error → caution (⚠) — mission ended despite the error', () => expectTier('error', 'rpc-day-caution'));
    it('error_battery → caution (⚠) — prefix-style error result, e.g. from a live cloud record', () =>
      expectTier('error_battery', 'rpc-day-caution'));
    it('unknown → caution (⚠) — unclassified, treated cautiously rather than as a hard failure', () =>
      expectTier('unknown', 'rpc-day-caution'));

    it('stuck → failure (✗)', () => expectTier('stuck', 'rpc-day-err'));
    it('stuck_and_abandoned → failure (✗) — robot stuck and never recovered', () =>
      expectTier('stuck_and_abandoned', 'rpc-day-err'));
    it('blocked_timeout → failure (✗) — mission never ran', () =>
      expectTier('blocked_timeout', 'rpc-day-err'));
  });
});

describe('renderHistoryZone() — Wave C1 lifetime stats (SC1: migrated to cleaning_analytics_30d)', () => {
  // SC1 (integration v2.7.0): sensor.*_recent_area_30d / recent_time_30d
  // deprecated, removed in v3.0 — consolidated into cleaning_analytics_30d
  // (state = area m², `time_h` attribute = time in HOURS).
  //
  // Test data fix incidental to this migration: the old recent_time_30d
  // sensor's native unit was MINUTES, but the pre-migration test asserted
  // '1,247 h (30 d)' for a raw value of 1247 — i.e. it codified the
  // pre-existing minutes-as-hours display bug. 1247 min ≈ 20.8 h is the
  // value the same underlying 30-day window would now correctly display.
  const lifetimeStates = {
    [`sensor.${n}_lifetime_missions`]:     st('847'),
    [`sensor.${n}_cleaning_analytics_30d`]: st('25200', { time_h: 20.8 }),
  };

  it('lifetime toggle button shown when all cloud sensors present', () => {
    const html = render(lifetimeStates);
    expect(html).toContain('Stats');
    expect(html).toContain('data-lifetime-toggle');
  });

  it('lifetime stats hidden when sensors absent', () =>
    expect(render()).not.toContain('data-lifetime-toggle'));

  it('expanded content shown when lifetimeExpanded=true', () => {
    const html = render(lifetimeStates, { lifetimeExpanded: true });
    expect(html).toContain('847');
    expect(html).toContain('20.8 h (30 d)');
  });

  it('expanded content hidden when lifetimeExpanded=false', () => {
    const html = render(lifetimeStates, { lifetimeExpanded: false });
    expect(html).not.toContain('rpc-lifetime-stats');
  });

  it('show_lifetime: false → no lifetime section', () => {
    const html = render(lifetimeStates, {}, { show_lifetime: false });
    expect(html).not.toContain('data-lifetime-toggle');
  });
});

describe('renderHistoryZone() — Wave C2 dirt events', () => {
  const baseMission: MissionRecord = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: null,
    duration_min: 37, run_min: null, area_sqft: 412, result: 'completed',
    initiator: 'schedule', zones: ['Kitchen'], error_code: null,
    recharges: null, evacuations: null, dirt_events: 3, wifi_signal: null, source: 'local',
  };
  const missions: MissionRecord[] = [baseMission];
  const summary: DaySummary = { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 412, result: 'completed' };

  it('dirt events shown when show_dirt_events=true and dirt_events > 0', () => {
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_dirt_events: true },
      fullCaps, n,
      { ...emptyState, openDay: '2025-05-14', dayMissions: missions, openDaySummary: summary },
      false,
    );
    expect(html).toContain('3 dirt events');
  });

  it('dirt events hidden when show_dirt_events=false (default)', () => {
    const html = render({}, { openDay: '2025-05-14', dayMissions: missions, openDaySummary: summary });
    expect(html).not.toContain('dirt events');
  });

  it('no dirt events when dirt_events=0', () => {
    const ms = [{ ...baseMission, dirt_events: 0 }];
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_dirt_events: true },
      fullCaps, n,
      { ...emptyState, openDay: '2025-05-14', dayMissions: ms, openDaySummary: summary },
      false,
    );
    expect(html).not.toContain('dirt events');
  });

  it('C2 the room and the dirt events both show, without an empty separator', () => {
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_dirt_events: true },
      fullCaps, n,
      { ...emptyState, openDay: '2025-05-14', dayMissions: missions, openDaySummary: summary },
      false,
    );
    expect(html).not.toContain('· ·');
    expect(html).toContain('Kitchen');
    expect(html).toContain('3 dirt events');
  });

  it('dirt events only: no leading separator when no zones', () => {
    const ms: MissionRecord[] = [{
      id: 'm2', started_at: '2025-05-14T07:00:00Z', ended_at: null,
      duration_min: 30, run_min: null, area_sqft: null, result: 'completed',
      initiator: 'manual', zones: [], error_code: null,
      recharges: null, evacuations: null, dirt_events: 2, wifi_signal: null, source: 'local',
    }];
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_dirt_events: true },
      fullCaps, n,
      { ...emptyState, openDay: '2025-05-14', dayMissions: ms, openDaySummary: summary },
      false,
    );
    expect(html).toContain('2 dirt events');
    expect(html).not.toContain('· 2 dirt events'); // no leading ·
  });

  it('"1 dirt event" singular', () => {
    const ms = [{ ...baseMission, dirt_events: 1 }];
    const html = renderHistoryZone(
      makeHass(), { ...baseConfig, show_dirt_events: true },
      fullCaps, n,
      { ...emptyState, openDay: '2025-05-14', dayMissions: ms, openDaySummary: summary },
      false,
    );
    expect(html).toContain('1 dirt event');
    expect(html).not.toContain('1 dirt events');
  });
});

// ── v1.3 F6a / SC1: Speed trend in summary bar ───────────────────────────────
describe('renderHistoryZone() — F6a speed trend in summary bar (SC1: migrated to cleaning_performance)', () => {
  const n = 'roomba';

  // SC1 (integration v2.7.0): sensor.*_cleaning_speed_trend deprecated,
  // removed in v3.0 — trend now read from the `trend` attribute on
  // sensor.*_cleaning_performance.

  it('shows "↓ Speed declining" token when trend is declining', () => {
    const hass = makeHass({
      [`sensor.${n}_clean_streak`]: st('5'),
      [`sensor.${n}_cleaning_performance`]: st('12.4', { trend: 'declining' }),
    });
    const html = renderHistoryZone(hass, baseConfig, { ...defaultCaps, hasCleaningSpeedTrend: true }, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).toContain('rpc-trend-declining');
    expect(html).toContain('↓ Speed declining');
  });

  it('does not show trend token when trend is stable', () => {
    const hass = makeHass({
      [`sensor.${n}_clean_streak`]: st('5'),
      [`sensor.${n}_cleaning_performance`]: st('85.0', { trend: 'stable' }),
    });
    const html = renderHistoryZone(hass, baseConfig, { ...defaultCaps, hasCleaningSpeedTrend: true }, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).not.toContain('rpc-trend-declining');
    expect(html).not.toContain('Speed declining');
  });

  it('does not show trend when cap absent', () => {
    const hass = makeHass({
      [`sensor.${n}_cleaning_performance`]: st('12.4', { trend: 'declining' }),
    });
    const html = renderHistoryZone(hass, baseConfig, defaultCaps, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).not.toContain('Speed declining');
  });

  it('does not show trend when attribute is absent', () => {
    // Entity present (hasCleaningSpeedTrend true via flag) but `trend`
    // attribute missing — e.g. no records in the cloud window yet.
    const hass = makeHass({
      [`sensor.${n}_cleaning_performance`]: st('12.4'),
    });
    const html = renderHistoryZone(hass, baseConfig, { ...defaultCaps, hasCleaningSpeedTrend: true }, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).not.toContain('Speed');
  });
});

// ── v1.3 F6b: WiFi sparkline in day popover ───────────────────────────────────
describe('renderHistoryZone() — F6b wifi sparkline', () => {
  const n = 'roomba';

  const missionWithWifi = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: '2025-05-14T07:51:00Z',
    duration_min: 37, run_min: 35, area_sqft: 412, result: 'completed',
    initiator: 'schedule', zones: ['Kitchen'], error_code: null,
    recharges: 0, evacuations: 0, dirt_events: null,
    // wlBars scale: 1=25%, 2=50%, 3=75% — min is 1 (25%) → red
    wifi_signal: [3, 3, 2, 2, 1, 2, 3],
    source: 'cloud' as const,
  };

  it('renders sparkline SVG when wifi_signal is present (wlBars normalised to %)', () => {
    const hass = makeHass({});
    const html = renderHistoryZone(hass, baseConfig, defaultCaps, n,
      { data: null, loading: false, error: null, openDay: '2025-05-14',
        dayMissions: [missionWithWifi],
        openDaySummary: { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 412, result: 'completed' },
        lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).toContain('rpc-day-wifi');
    expect(html).toContain('<svg');
    // wlBars min=1 → normalised to 25%
    expect(html).toContain('25% min');
  });

  it('does not render wifi row when wifi_signal is null', () => {
    const hass = makeHass({});
    const missionNoWifi = { ...missionWithWifi, wifi_signal: null };
    const html = renderHistoryZone(hass, baseConfig, defaultCaps, n,
      { data: null, loading: false, error: null, openDay: '2025-05-14',
        dayMissions: [missionNoWifi],
        openDaySummary: { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 412, result: 'completed' },
        lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).not.toContain('rpc-day-wifi');
  });
});

// ── T3: speed trend — improving surfaced, stable silent (L2) ──────────────────
describe('renderHistoryZone() — F6a speed trend — improving and stable (L2, SC1)', () => {
  const n = 'roomba';

  it('shows "↑ Speed improving" when trend is improving', () => {
    const hass = makeHass({
      [`sensor.${n}_cleaning_performance`]: st('92.0', { trend: 'improving' }),
    });
    const html = renderHistoryZone(hass, baseConfig, { ...defaultCaps, hasCleaningSpeedTrend: true }, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).toContain('↑ Speed improving');
  });

  it('shows nothing for "stable" trend — no noise when normal', () => {
    const hass = makeHass({
      [`sensor.${n}_cleaning_performance`]: st('85.0', { trend: 'stable' }),
    });
    const html = renderHistoryZone(hass, baseConfig, { ...defaultCaps, hasCleaningSpeedTrend: true }, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).not.toContain('Speed');
  });
});

// ── Summary bar flex-wrap tokens ──────────────────────────────────────────────
describe('renderHistoryZone() — summary bar token rendering', () => {
  const n = 'roomba';

  it('renders separator spans between tokens (flex-wrap pattern)', () => {
    const hass = makeHass({
      [`sensor.${n}_clean_streak`]: st('5'),
      [`sensor.${n}_completion_rate_30d`]: st('92'),
    });
    const html = renderHistoryZone(hass, baseConfig, defaultCaps, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    expect(html).toContain('rpc-summary-sep');
    expect(html).toContain('rpc-history-summary');
  });

  it('no separator rendered for single token', () => {
    const hass = makeHass({
      [`sensor.${n}_clean_streak`]: st('3'),
    });
    const html = renderHistoryZone(hass, baseConfig, defaultCaps, n,
      { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null, lifetimeExpanded: false, historyTab: 'calendar', hazards: [] },
      false);
    // Single token → no separator needed
    expect(html).not.toContain('rpc-summary-sep');
  });
});

// ── E1: Demand initiator badge (F1 spec) ─────────────────────────────────────
describe('renderHistoryZone() — demand initiator badge (E1)', () => {
  const baseRecord: MissionRecord = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: '2025-05-14T07:51:00Z',
    duration_min: 37, run_min: null, area_sqft: 412,
    result: 'completed', initiator: 'schedule', zones: ['Kitchen'],
    error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'cloud',
  };

  it('shows [demand] badge when initiator === "demand"', () => {
    const record: MissionRecord = { ...baseRecord, initiator: 'demand' };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    const html = render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day });
    expect(html).toContain('rpc-initiator-badge');
    expect(html).toContain('demand');
  });

  it('does not show badge when initiator === "schedule"', () => {
    const record: MissionRecord = { ...baseRecord, initiator: 'schedule' };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    const html = render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day });
    expect(html).not.toContain('rpc-initiator-badge');
  });

  it('does not show badge when initiator === "manual"', () => {
    const record: MissionRecord = { ...baseRecord, initiator: 'manual' };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    const html = render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day });
    expect(html).not.toContain('rpc-initiator-badge');
  });

  it('badge coexists with zones and wifi sparkline on same row', () => {
    const record: MissionRecord = {
      ...baseRecord, initiator: 'demand',
      zones: ['Living Room'],
      wifi_signal: [3, 3, 2, 3, 4],
    };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    const html = render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day });
    expect(html).toContain('rpc-initiator-badge');
    expect(html).toContain('Living Room');
    expect(html).toContain('rpc-day-wifi');
  });
});

// ── Roomba+ 4.9.0b5: a mission the robot ended on a low battery ─────────────
describe('renderHistoryZone() — ended on low battery', () => {
  const record: MissionRecord = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: '2025-05-14T07:51:00Z',
    duration_min: 37, run_min: null, area_sqft: 412,
    result: 'cancelled', initiator: 'schedule', zones: ['Kitchen'],
    error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'local',
  };
  const day: DaySummary = {
    date: '2025-05-14', total: 1, completed: 0, stuck: 0,
    area_sqft: 412, result: 'cancelled', missions: [record],
  };
  const open = (r: MissionRecord) => render({},
    { data: [day], openDay: '2025-05-14', dayMissions: [r], openDaySummary: day });

  it('says so on the row', () => {
    const html = open({ ...record, ended_by: 'low_battery' });
    expect(html).toContain('ended on low battery');
    expect(html).toContain('rpc-day-caution');
  });

  it('a cancelled mission without it, or with another reason, gets no such line', () => {
    expect(open(record)).not.toContain('ended on low battery');
    expect(open({ ...record, ended_by: null })).not.toContain('ended on low battery');
    expect(open({ ...record, ended_by: 'something_new' })).not.toContain('ended on low battery');
  });
});

// ── H3: null-guard for room_coverage and alignment_confidence (v2.2+ fields) ──
describe('renderHistoryZone() — H3 room_coverage null-guard', () => {
  const baseRecord: MissionRecord = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: '2025-05-14T07:51:00Z',
    duration_min: 37, run_min: null, area_sqft: 412,
    result: 'completed', initiator: 'schedule', zones: [],
    error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'cloud',
  };

  it('renders without error when record contains room_coverage (v2.2+ field)', () => {
    // room_coverage is Record<string, number> — keyed by display name, value 0.0–1.0
    // (corrected from speculative array-of-objects shape in card v1.5.0)
    const record: MissionRecord = {
      ...baseRecord,
      room_coverage: { 'Kitchen': 0.87, 'Hallway': 0.60 },
      alignment_confidence: 0.92,
    };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    expect(() =>
      render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day })
    ).not.toThrow();
  });

  it('renders without error when alignment_confidence is 0 (edge case)', () => {
    // Empty dict (not empty array) — no rooms cleaned in this mission
    const record: MissionRecord = {
      ...baseRecord,
      room_coverage: {},
      alignment_confidence: 0,
    };
    const day: DaySummary = {
      date: '2025-05-14', total: 1, completed: 1, stuck: 0,
      area_sqft: 412, result: 'completed', missions: [record],
    };
    expect(() =>
      render({}, { data: [day], openDay: '2025-05-14', dayMissions: [record], openDaySummary: day })
    ).not.toThrow();
  });
});

// ── F7: Coverage heatmap tab toggle ──────────────────────────────────────────
const coverageCaps = { ...fullCaps, hasCoverageImage: true };

function renderWithCoverage(
  states: Record<string, ReturnType<typeof st>> = {},
  stateOpts: Partial<HistoryZoneState> = {},
) {
  return renderHistoryZone(
    makeHass(states),
    baseConfig,
    coverageCaps,
    n,
    { ...emptyState, ...stateOpts },
    false,
  );
}

describe('renderHistoryZone() — F7 tab toggle', () => {
  it('tab toggle absent when hasCoverageImage false', () => {
    const html = render();
    expect(html).not.toContain('rpc-history-tabs');
    expect(html).not.toContain('data-history-tab');
  });

  it('tab toggle present when hasCoverageImage true', () => {
    const html = renderWithCoverage();
    expect(html).toContain('rpc-history-tabs');
    expect(html).toContain('data-history-tab="calendar"');
    expect(html).toContain('data-history-tab="coverage"');
  });

  // ── v2.0 bug fix (found via screenshot review): the Map tab and standalone
  // History tab both reuse this zone with a forced historyTab, but the
  // internal Calendar/Coverage toggle rendered regardless — letting a tap
  // inside the dedicated Map tab silently swap its content to the calendar
  // heatmap, with no top-level indication of what had happened. ──
  describe('v2.0 suppressSubTabToggle', () => {
    it('toggle absent when suppressSubTabToggle is true, even with hasCoverageImage', () => {
      const html = renderWithCoverage({}, { suppressSubTabToggle: true });
      expect(html).not.toContain('rpc-history-tabs');
      expect(html).not.toContain('data-history-tab');
    });

    it('toggle present when suppressSubTabToggle is false', () => {
      const html = renderWithCoverage({}, { suppressSubTabToggle: false });
      expect(html).toContain('rpc-history-tabs');
    });

    it('toggle present when suppressSubTabToggle is omitted (default unset, backward compatible)', () => {
      const html = renderWithCoverage();
      expect(html).toContain('rpc-history-tabs');
    });

    it('forced historyTab content still renders correctly when toggle is suppressed', () => {
      // The Map tab forces historyTab: 'coverage' AND suppresses the toggle —
      // confirms suppressing the toggle doesn't also break the forced content.
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: st('idle', { entity_picture: '/api/image/serve/abc/512x512' }) },
        { historyTab: 'coverage', suppressSubTabToggle: true },
      );
      expect(html).not.toContain('rpc-history-tabs');
      expect(html).toContain('rpc-coverage-img');
    });

    it('a redrawn coverage picture is asked for anew (Roomba+ #321)', () => {
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: st('2026-12-27T16:00:00+00:00', { entity_picture: '/cov?token=x' }) }, { historyTab: 'coverage' });
      expect(html).toMatch(/\/cov\?token=x&(amp;)?state=2026-12-27T16/);
    });
  });

  // ── v2.0.2: isMapContext — suppresses history-specific sections in Map tab ──
  describe('v2.0.2 isMapContext', () => {
    it('suppresses "LAST N DAYS" header in map context', () => {
      const html = renderWithCoverage({}, { isMapContext: true });
      expect(html).not.toContain('Last 28 days');
    });

    it('suppresses completion rate summary in map context', () => {
      const html = render(
        { [`sensor.${n}_completion_rate_30d`]: st('100') },
        { isMapContext: true },
      );
      expect(html).not.toContain('completion rate');
    });

    it('suppresses Stats/lifetime footer in map context', () => {
      const html = render({}, { isMapContext: true, lifetimeExpanded: false });
      expect(html).not.toContain('rpc-lifetime-toggle');
    });

    it('shows "LAST N DAYS" header normally when isMapContext is false', () => {
      const html = render({}, { isMapContext: false });
      expect(html).toContain('Last 28 days');
    });

    it('shows Stats footer normally when isMapContext is false', () => {
      // Need the lifetime_missions sensor to be present so lifetimeHtml is generated.
      const html = render(
        { [`sensor.${n}_lifetime_missions`]: st('425') },
        { isMapContext: false },
      );
      expect(html).toContain('rpc-lifetime-toggle');
    });
  });

  it('calendar tab has active class by default', () => {
    const html = renderWithCoverage();
    // The calendar button should have 'active'; coverage should not
    expect(html).toMatch(/data-history-tab="calendar"[^>]*class="rpc-tab active"|class="rpc-tab active"[^>]*data-history-tab="calendar"/);
  });

  it('coverage tab has active class when historyTab=coverage', () => {
    const html = renderWithCoverage({}, { historyTab: 'coverage' });
    expect(html).toMatch(/data-history-tab="coverage"[^>]*class="rpc-tab active"|class="rpc-tab active"[^>]*data-history-tab="coverage"/);
  });
});

// ── F7: Coverage panel ────────────────────────────────────────────────────────
describe('renderHistoryZone() — F7 coverage panel', () => {
  const imageState = st('idle', { entity_picture: '/api/image/serve/abc/512x512',
    x_min_mm: -1000, x_max_mm: 1000, y_min_mm: -800, y_max_mm: 800, last_mission_end: new Date(Date.now() - 3_600_000).toISOString() });

  it('coverage panel renders image when tab=coverage and entity present', () => {
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage' },
    );
    expect(html).toContain('rpc-coverage-img');
    expect(html).toContain('/api/image/serve/abc/512x512');
  });

  it('stuck_events pins rendered with 📍 icon when extent attributes present', () => {
    const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 4,
      room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const, dominant_weekday: null, dominant_hour: null }];
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage', hazards },
    );
    expect(html).toContain('rpc-hazard-pin');
    expect(html).toContain('rpc-pin-stuck_events');
    expect(html).toContain('📍');
  });

  // v2.5.0 F11 (bug hunt): robot_learned / keepout centroids come from the
  // hazards endpoint in UMF units, not in the coverage picture's pose frame,
  // so they cannot be placed on it. They are drawn by the zone overlay
  // (image.*_map `zones`, converted by the integration) instead.
  it('robot_learned / keepout pins (UMF space) are not placed on the coverage picture', () => {
    const hazards = [
      { gx: null, gy: null, x_mm: 400, y_mm: 200, stuck_count: null,
        room_name: null, bearing_deg: 90, distance_mm: 450, source: 'robot_learned' as const, dominant_weekday: null, dominant_hour: null },
      { gx: null, gy: null, x_mm: -300, y_mm: 500, stuck_count: null,
        room_name: 'Hallway', bearing_deg: 270, distance_mm: 583, source: 'keepout' as const, dominant_weekday: null, dominant_hour: null },
    ];
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage', hazards },
    );
    expect(html).not.toContain('rpc-pin-robot_learned');
    expect(html).not.toContain('rpc-pin-keepout');
    expect(html).not.toContain('🚧');
  });

  it('stuck_events pins (pose space) are still placed', () => {
    const hazards = [{ gx: 1, gy: 1, x_mm: 225, y_mm: 225, stuck_count: 4,
      room_name: null, bearing_deg: 45, distance_mm: 318, source: 'stuck_events' as const, dominant_weekday: null, dominant_hour: null }];
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage', hazards },
    );
    expect(html).toContain('rpc-pin-stuck_events');
  });

  it('coverage panel renders without pins when hazards=[]', () => {
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage', hazards: [] },
    );
    expect(html).toContain('rpc-coverage-img');
    expect(html).not.toContain('rpc-hazard-pin');
  });

  // ── v2.3.0 F22 — temporal hotspot data ────────────────────────────────────
  describe('F22 temporal pattern', () => {
    it('appends "usually <day> ~<hour>" to the tooltip when both fields present', () => {
      const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 9,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const,
        dominant_weekday: 0, dominant_hour: 9 }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      // dominant_weekday: 0 is Monday (Python datetime.weekday() convention,
      // NOT JS Date.getDay()'s Sunday=0) — verified against integration source.
      expect(html).toContain('usually Mon ~9am');
    });

    it('formats afternoon/midnight/noon hours correctly (12-hour, no minutes)', () => {
      const hazards = [
        { gx: 1, gy: 1, x_mm: 0, y_mm: 0, stuck_count: 9, room_name: null,
          bearing_deg: 0, distance_mm: 0, source: 'stuck_events' as const,
          dominant_weekday: 6, dominant_hour: 14 },
      ];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      // dominant_weekday: 6 is Sunday in the Python convention.
      expect(html).toContain('usually Sun ~2pm');
    });

    it('no pattern text when dominant_weekday/dominant_hour are null (threshold gap or n/a)', () => {
      const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 4,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const,
        dominant_weekday: null, dominant_hour: null }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      expect(html).not.toContain('usually');
    });

    it('robot_learned/keepout pins never show a pattern even if the fields were non-null', () => {
      const hazards = [{ gx: null, gy: null, x_mm: 400, y_mm: 200, stuck_count: null,
        room_name: null, bearing_deg: 90, distance_mm: 450, source: 'robot_learned' as const,
        dominant_weekday: 0, dominant_hour: 9 }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      expect(html).not.toContain('usually');
    });

    it('shows the shared threshold-gap footnote when a 3–7-count pin lacks a pattern', () => {
      const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 5,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const,
        dominant_weekday: null, dominant_hour: null }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      expect(html).toContain('Time patterns need ≥8 stuck events');
    });

    it('no footnote once the pin has reached the pattern threshold', () => {
      const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 9,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const,
        dominant_weekday: 0, dominant_hour: 9 }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      expect(html).not.toContain('Time patterns need');
    });

    it('no footnote when stuck_count is below 3 (not even hotspot-eligible) or already at/above 8', () => {
      const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 2,
        room_name: 'Kitchen', bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const,
        dominant_weekday: null, dominant_hour: null }];
      const html = renderWithCoverage(
        { [`image.${n}_coverage_map`]: imageState },
        { historyTab: 'coverage', hazards },
      );
      expect(html).not.toContain('Time patterns need');
    });
  });

  // ── v2.0 C7-ROOM-BOUNDS: room polygon overlay + tap-to-select ────────────
  describe('v2.0 C7-ROOM-BOUNDS room overlay', () => {
    const roomsAttr = {
      Kitchen: {
        outline: [[-200, -100], [200, -100], [200, 100], [-200, 100]] as [number, number][],
        name: 'Kitchen', room_id: 'kitchen', icon: 'mdi:fridge', x: 0, y: 0,
      },
      Hallway: {
        outline: [[300, -50], [500, -50], [500, 50], [300, 50]] as [number, number][],
        name: 'Hallway', room_id: 'hallway', icon: 'mdi:door', x: 400, y: 0,
      },
    };
    // v2.3.0 CORRECTION: rooms/calibration_points live on image.*_map
    // (RoombaMapImage), NOT image.*_coverage_map (RoombaCoverageImage —
    // verified against source to carry neither attribute at all). Three
    // calibration anchor points, matching the integration's own
    // (minX,minY)/(maxX,minY)/(maxX,maxY) construction — see
    // calibration.test.ts for the transform math itself; here they just
    // need to be internally consistent so the overlay renders.
    const calibrationPoints = [
      { vacuum: { x: -1000, y: -800 }, map: { x: 0, y: 480 } },
      { vacuum: { x: 1000, y: -800 }, map: { x: 600, y: 480 } },
      { vacuum: { x: 1000, y: 800 }, map: { x: 600, y: 0 } },
    ];
    const coverageImageState = st('idle', {
      entity_picture: '/api/image/serve/abc/512x512',
      x_min_mm: -1000, x_max_mm: 1000, y_min_mm: -800, y_max_mm: 800,
    });
    const mapImageState = st('idle', {
      rooms: roomsAttr,
      calibration_points: calibrationPoints,
    });

    it('renders room polygons and labels when caps.hasAlignment is true', () => {
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: coverageImageState,
          [`image.${n}_map`]: mapImageState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).toContain('rpc-room-overlay');
      expect(html).toContain('data-room-poly="Kitchen"');
      expect(html).toContain('data-room-poly="Hallway"');
      expect(html).toContain('data-room-label="Kitchen"');
    });

    it('companion mode or show_rooms: false: rooms are shown, not picked (v3.6)', () => {
      for (const over of [{ mode: 'companion' as const }, { show_rooms: false }]) {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
          }),
          { ...baseConfig, ...over }, { ...coverageCaps, hasAlignment: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('rpc-room-poly--static');
        expect(html).toContain('Kitchen');
        expect(html).not.toMatch(/data-room-(poly|label)/);
      }
    });

    it('omits room overlay when caps.hasAlignment is false, even with rooms data present', () => {
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: coverageImageState,
          [`image.${n}_map`]: mapImageState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: false }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).not.toContain('rpc-room-overlay');
      expect(html).not.toContain('data-room-poly');
    });

    it('marks a room as selected when present in mapSelectedRooms', () => {
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: coverageImageState,
          [`image.${n}_map`]: mapImageState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage', mapSelectedRooms: new Map([['Kitchen', 1]]) }, false,
      );
      const kitchenPoly = html.match(/<polygon[^>]*data-room-poly="Kitchen"[^>]*>/)?.[0] ?? '';
      const hallwayPoly = html.match(/<polygon[^>]*data-room-poly="Hallway"[^>]*>/)?.[0] ?? '';
      expect(kitchenPoly).toContain('rpc-room-poly--selected');
      expect(hallwayPoly).not.toContain('rpc-room-poly--selected');
    });

    // v2.5.0 F11: the overlay is placed in the COVERAGE picture's own frame
    // (heatmap.ts coverageToImagePct) — image.*_map's calibration_points
    // describe a different 600 px picture and are no longer needed here.
    it('renders room overlay without calibration_points (coverage frame, v2.5.0 F11)', () => {
      const noCalMapState = st('idle', { rooms: roomsAttr });
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: coverageImageState,
          [`image.${n}_map`]: noCalMapState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).toContain('rpc-room-overlay');
      expect(html).toContain('data-room-poly="Kitchen"');
    });

    it('omits room overlay when the coverage picture has no extent (nothing to place it against)', () => {
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: st('idle', { entity_picture: '/api/image/serve/abc/512x512' }),
          [`image.${n}_map`]: mapImageState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).not.toContain('rpc-room-overlay');
    });

    it('v2.5.0 F8: reads rooms from image.*_cleaning_map on schema-21-migrated installs', () => {
      const html = renderHistoryZone(
        makeHass({
          [`image.${n}_coverage_map`]: coverageImageState,
          [`image.${n}_cleaning_map`]: mapImageState,
        }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).toContain('data-room-label="Kitchen"');
    });

    it('omits room overlay when image.*_map itself is entirely absent', () => {
      const html = renderHistoryZone(
        makeHass({ [`image.${n}_coverage_map`]: coverageImageState }),
        baseConfig, { ...coverageCaps, hasAlignment: true }, n,
        { ...emptyState, historyTab: 'coverage' }, false,
      );
      expect(html).not.toContain('rpc-room-overlay');
    });

    // ── v2.3.0 ZONE-OVERLAY / F24 — zones, door markers, furniture shadows.
    // All three share image.*_map + calibration_points with rooms above;
    // all gated on their own cap flag AND caps.hasAlignment (the transform
    // itself requires calibration_points, same source as rooms). ──
    describe('v2.3.0 ZONE-OVERLAY: observed/keepout zones', () => {
      it('renders an observed-obstacle circle', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              zones: [{ type: 'observed', x: 100, y: 200 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasZoneOverlays: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('rpc-zone-observed');
      });

      it('renders a keepout polygon', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              zones: [{ type: 'keepout', polygon: [[0, 0], [100, 0], [100, 100]] }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasZoneOverlays: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('rpc-zone-keepout');
      });

      it('skips a degenerate keepout polygon (fewer than 3 vertices) without throwing', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              zones: [{ type: 'keepout', polygon: [[0, 0], [100, 0]] }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasZoneOverlays: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).not.toContain('rpc-zone-keepout');
      });

      it('omits zone overlay when hasZoneOverlays is false, even with zones data present', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              zones: [{ type: 'observed', x: 100, y: 200 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasZoneOverlays: false }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).not.toContain('rpc-zone-observed');
      });
    });

    describe('v2.3.0 ZONE-OVERLAY: door markers', () => {
      it('renders a door marker with a label + mission-count tooltip', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              door_markers: [{ id: 'dm_1', cx: 100, cy: 200, label: 'Hallway door', mission_count: 4 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasDoorMarkers: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('rpc-door-marker');
        expect(html).toContain('Hallway door (seen 4×)');
      });

      it('omits door markers when hasDoorMarkers is false', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              door_markers: [{ id: 'dm_1', cx: 100, cy: 200, label: 'Hallway door', mission_count: 4 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasDoorMarkers: false }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).not.toContain('rpc-door-marker');
      });
    });

    describe('v2.3.0 F24: furniture shadows', () => {
      it('renders a furniture shadow marker', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              furniture_candidates: [{ x_mm: 150, y_mm: 250 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasFurnitureShadows: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('rpc-furniture-shadow');
      });

      it('omits furniture shadows when hasFurnitureShadows is false', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              furniture_candidates: [{ x_mm: 150, y_mm: 250 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasFurnitureShadows: false }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).not.toContain('rpc-furniture-shadow');
      });

      it('no furniture shadows, zones, or door markers render when caps.hasAlignment is false (calibration transform unavailable)', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: st('idle', {
              rooms: roomsAttr, calibration_points: calibrationPoints,
              zones: [{ type: 'observed', x: 100, y: 200 }],
              door_markers: [{ id: 'dm_1', cx: 100, cy: 200, label: 'Door', mission_count: 1 }],
              furniture_candidates: [{ x_mm: 150, y_mm: 250 }],
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: false, hasZoneOverlays: true, hasDoorMarkers: true, hasFurnitureShadows: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).not.toContain('rpc-zone-observed');
        expect(html).not.toContain('rpc-door-marker');
        expect(html).not.toContain('rpc-furniture-shadow');
      });
    });


    describe('region_areas_m2 area annotation', () => {
      it('appends area to the label when region_areas_m2 has data for that room', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen', 'Hallway'], region_areas_m2: { Kitchen: 20.0 } }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasSmartZones: true }, n,
          { ...emptyState, historyTab: 'coverage' }, true,   // metric HA
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
        expect(kitchenLabel).toContain('20.0 m²');
      });

      it('shows name only (no area suffix) when region_areas_m2 lacks data for that specific room', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            // Only Kitchen has an area; Hallway is absent from the dict —
            // e.g. partial cloud data for that room.
            [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen', 'Hallway'], region_areas_m2: { Kitchen: 20.0 } }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasSmartZones: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const hallwayLabel = html.match(/<button[^>]*data-room-label="Hallway"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
        expect(hallwayLabel).not.toContain('m²');
        expect(hallwayLabel).toContain('Hallway');
      });

      it('shows name only when the select entity is entirely absent (local-only / old integration / EPHEMERAL without CloudSmartZoneSelect)', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasSmartZones: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('data-room-label="Kitchen"');
        expect(html).not.toContain('m²');
      });

      // v2.5.0 F3: with cloud credentials the areas live on the active map's
      // select.*_cloud_zone_{pmap_id} (smart_zone_select does not exist then).
      // Replaces the old zone_select fallback — retired by the integration.
      it('reads region_areas_m2 from the active cloud_zone select (v2.5.0 F3)', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`select.${n}_cloud_zone_abc123`]: st('Kitchen', { options: ['Kitchen'], is_active_map: true, region_areas_m2: { Kitchen: 15.5 } }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasSmartZones: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
        // imperial HA (isMetric false): v3.0.1 follows area_unit like every other area
        expect(kitchenLabel).toContain('167 ft²');
      });

      it('does not throw and shows name only when region_areas_m2 attribute is malformed (not an object)', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'], region_areas_m2: 'not-an-object' }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasSmartZones: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('data-room-label="Kitchen"');
        expect(html).not.toContain('m²');
      });
    });

    // v2.4.0 ROOM-ACCESS — accessibility score as a room-label tooltip.
    // Same image.*_map + calibration_points precondition as the overlay
    // itself, but sourced from a SEPARATE sensor entity, gated on its own
    // hasRoomAccess cap flag (mirrors region_areas_m2's degrade-gracefully
    // pattern above, just from a different entity).
    describe('v2.4.0 ROOM-ACCESS: room-label tooltip', () => {
      it('says it under the map for a picked room, and on hover, when a room has an accessibility score', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('2', {
              Kitchen: { score: 78.4, limiting_factor: 'obstacle_density' },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage', mapSelectedRooms: new Map([['Kitchen', 1]]) }, false,
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>/)?.[0] ?? '';
        expect(kitchenLabel).toContain('title="Kitchen — access 78/100 (limited by obstacle density)"');
        expect(html).toMatch(/rpc-map-tip"[^>]*>[\s\S]*?<div>Kitchen — access 78\/100 \(limited by obstacle density\)<\/div>/);
      });

      it.each([
        ['obstacle_density', 'obstacle density'],
        ['narrow_passages', 'narrow passages'],
        ['coverage_gap', 'coverage gaps'],
      ])('maps limiting_factor %s to the readable label %s', (code, label) => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              Kitchen: { score: 50, limiting_factor: code },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain(`limited by ${label}`);
      });

      it('omits the "(limited by ...)" parenthetical when limiting_factor is null', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              Kitchen: { score: 95, limiting_factor: null },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>/)?.[0] ?? '';
        expect(kitchenLabel).toContain('title="Kitchen — access 95/100"');
        expect(kitchenLabel).not.toContain('limited by');
      });

      it('shows an unrecognised future limiting_factor code as-is rather than hiding it', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              Kitchen: { score: 60, limiting_factor: 'future_signal' },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('limited by future_signal');
      });

      it('no tooltip when hasRoomAccess is false, even with sensor data present', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              Kitchen: { score: 78, limiting_factor: 'obstacle_density' },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: false }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>/)?.[0] ?? '';
        expect(kitchenLabel).not.toContain('title=');
        expect(html).not.toContain('access 78');
      });

      it('no tooltip for a room missing from the scores dict, even when other rooms have one', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              Kitchen: { score: 78, limiting_factor: 'obstacle_density' },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const hallwayLabel = html.match(/<button[^>]*data-room-label="Hallway"[^>]*>/)?.[0] ?? '';
        expect(hallwayLabel).not.toContain('title=');
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>/)?.[0] ?? '';
        expect(kitchenLabel).toContain('title=');
      });

      // Bug-hunt-style defensive test: this sensor's extra_state_attributes
      // has no wrapper key (unlike rooms_overdue's `rooms` sub-key), so HA's
      // own state_class/friendly_name attributes land in the same flat
      // dict — must not be mistaken for room entries or throw.
      it('ignores non-room-shaped entries (e.g. HA state_class/friendly_name) mixed into the same flat attributes dict', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
            [`sensor.${n}_room_accessibility_scores`]: st('1', {
              state_class: 'measurement',
              friendly_name: 'Roomba Room accessibility scores',
              Kitchen: { score: 78, limiting_factor: 'obstacle_density' },
            }),
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        const kitchenLabel = html.match(/<button[^>]*data-room-label="Kitchen"[^>]*>/)?.[0] ?? '';
        expect(kitchenLabel).toContain('access 78/100');
        expect(html).not.toContain('state_class');
      });

      it('no tooltip when the sensor entity itself is absent, even with hasRoomAccess true', () => {
        const html = renderHistoryZone(
          makeHass({
            [`image.${n}_coverage_map`]: coverageImageState,
            [`image.${n}_map`]: mapImageState,
          }),
          baseConfig, { ...coverageCaps, hasAlignment: true, hasRoomAccess: true }, n,
          { ...emptyState, historyTab: 'coverage' }, false,
        );
        expect(html).toContain('data-room-label="Kitchen"');
        expect(html).not.toContain('access');
      });
    });
  });

  it('coverage image renders without pins when extent attrs absent (R2 graceful degradation)', () => {
    const noExtentState = st('idle', { entity_picture: '/api/image/serve/abc/512x512' });
    const hazards = [{ gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 2,
      room_name: null, bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const, dominant_weekday: null, dominant_hour: null }];
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: noExtentState },
      { historyTab: 'coverage', hazards },
    );
    expect(html).toContain('rpc-coverage-img');
    expect(html).not.toContain('rpc-hazard-pin');
  });

  it('grid accumulating note shown when extent absent but image present (R2)', () => {
    const noExtentState = st('idle', { entity_picture: '/api/image/serve/abc/512x512' });
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: noExtentState },
      { historyTab: 'coverage' },
    );
    expect(html).toContain('grid accumulating');
  });

  it('v3.2.1: the legend dots are the heatmap\'s own colours (3.2.0: rarely cleaned was grey)', () => {
    const html = renderWithCoverage({ [`image.${n}_coverage_map`]: imageState }, { historyTab: 'coverage' });
    expect(html).toContain(`color:${COVERAGE_LEGEND_HIGH}`);
    expect(html).toContain(`color:${COVERAGE_LEGEND_LOW}`);
    expect(html).not.toContain('#9ca3af');
  });

  it('legend shows entries only for pin sources that are present', () => {
    const hazards = [
      { gx: 3, gy: 5, x_mm: 200, y_mm: 300, stuck_count: 4, room_name: null,
        bearing_deg: 45, distance_mm: 360, source: 'stuck_events' as const, dominant_weekday: null, dominant_hour: null },
    ];
    const html = renderWithCoverage(
      { [`image.${n}_coverage_map`]: imageState },
      { historyTab: 'coverage', hazards },
    );
    expect(html).toContain('📍');       // stuck present
    expect(html).not.toContain('🚧');  // robot_learned absent
    expect(html).not.toContain('🚫');  // keepout absent
  });
});

// ── F8: Room coverage in day detail popover ───────────────────────────────────
describe('renderHistoryZone() — F8 room coverage chips', () => {
  const baseRecord: MissionRecord = {
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: '2025-05-14T07:51:00Z',
    duration_min: 37, run_min: null, area_sqft: 412,
    result: 'completed', initiator: 'schedule', zones: [],
    error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'cloud',
  };
  const day: DaySummary = {
    date: '2025-05-14', total: 1, completed: 1, stuck: 0,
    area_sqft: 412, result: 'completed',
  };

  it('room_coverage chips rendered with correct colour classes', () => {
    const record: MissionRecord = { ...baseRecord,
      room_coverage: { 'Kitchen': 0.82, 'Hallway': 0.65, 'Bathroom': 0.48 } };
    const html = render({}, { data: [day], openDay: '2025-05-14',
      dayMissions: [record], openDaySummary: { ...day, missions: [record] } });
    expect(html).toContain('rpc-cov-green');   // Kitchen 82% ≥ 80
    expect(html).toContain('rpc-cov-amber');   // Hallway 65%  60–79
    expect(html).toContain('rpc-cov-red');     // Bathroom 48% < 60
    const day0 = document.createElement('div'); day0.innerHTML = html;
    expect([...day0.querySelectorAll('.rpc-day-popover .rpc-room-bars li')].map(li => li.textContent?.replace(/\s+/g, ' ').trim()))
      .toEqual(['Kitchen 82 %', 'Hallway 65 %', 'Bathroom 48 %']);
  });

  it('alignment note shown when confidence < 0.85', () => {
    const record: MissionRecord = { ...baseRecord,
      room_coverage: { 'Kitchen': 0.75 }, alignment_confidence: 0.72 };
    const html = render({}, { data: [day], openDay: '2025-05-14',
      dayMissions: [record], openDaySummary: { ...day, missions: [record] } });
    expect(html).toContain('alignment confidence: 72%');
    expect(html).toContain('rpc-alignment-note');
  });

  it('alignment note absent when confidence ≥ 0.85', () => {
    const record: MissionRecord = { ...baseRecord,
      room_coverage: { 'Kitchen': 0.90 }, alignment_confidence: 0.91 };
    const html = render({}, { data: [day], openDay: '2025-05-14',
      dayMissions: [record], openDaySummary: { ...day, missions: [record] } });
    expect(html).not.toContain('alignment confidence');
    expect(html).not.toContain('rpc-alignment-note');
  });

  it('room_coverage block absent when field undefined', () => {
    const record: MissionRecord = { ...baseRecord };
    const html = render({}, { data: [day], openDay: '2025-05-14',
      dayMissions: [record], openDaySummary: { ...day, missions: [record] } });
    expect(html).not.toContain('rpc-room-bars');
  });
});

// ── F12: Cleaned rooms sequence in today's day detail ─────────────────────────
describe('renderHistoryZone() — F12 cleaned rooms sequence', () => {
  const todayStr = new Date().toLocaleDateString('en-CA');

  const todayRecord: MissionRecord = {
    id: 'm1', started_at: `${todayStr}T07:14:00Z`, ended_at: `${todayStr}T07:51:00Z`,
    duration_min: 37, run_min: null, area_sqft: 412,
    result: 'completed', initiator: 'schedule', zones: [],
    error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'cloud',
  };
  const todaySummary: DaySummary = {
    date: todayStr, total: 1, completed: 1, stuck: 0,
    area_sqft: 412, result: 'completed',
  };

  it('sequence row shown when openDay is today and last_cleaned_rooms present', () => {
    const html = renderHistoryZone(
      makeHass({ [`vacuum.roomba`]: st('docked', { last_cleaned_rooms: ['Kitchen', 'Hallway'] }) }),
      baseConfig, fullCaps, 'roomba',
      { ...emptyState, data: [todaySummary], openDay: todayStr,
        dayMissions: [todayRecord], openDaySummary: todaySummary },
      false,
    );
    expect(html).toContain('rpc-mission-rooms');
    expect(html).toContain('Kitchen');
    expect(html).toContain('rpc-trav-sep');
  });

  it('sequence row absent when openDay is not today', () => {
    const html = renderHistoryZone(
      makeHass({ [`vacuum.roomba`]: st('docked', { last_cleaned_rooms: ['Kitchen'] }) }),
      baseConfig, fullCaps, 'roomba',
      { ...emptyState, data: [todaySummary], openDay: '2025-01-01',
        dayMissions: [todayRecord], openDaySummary: todaySummary },
      false,
    );
    expect(html).not.toContain('rpc-mission-rooms');
  });

  it('sequence row absent when last_cleaned_rooms is empty', () => {
    const html = renderHistoryZone(
      makeHass({ [`vacuum.roomba`]: st('docked', { last_cleaned_rooms: [] }) }),
      baseConfig, fullCaps, 'roomba',
      { ...emptyState, data: [todaySummary], openDay: todayStr,
        dayMissions: [todayRecord], openDaySummary: todaySummary },
      false,
    );
    expect(html).not.toContain('rpc-mission-rooms');
  });

  it('mission_destination line shown below sequence when attribute present', () => {
    const html = renderHistoryZone(
      makeHass({ [`vacuum.roomba`]: st('docked', {
        last_cleaned_rooms: ['Kitchen'], mission_destination: 'Kitchen',
      }) }),
      baseConfig, fullCaps, 'roomba',
      { ...emptyState, data: [todaySummary], openDay: todayStr,
        dayMissions: [todayRecord], openDaySummary: todaySummary },
      false,
    );
    expect(html).toContain('rpc-mission-dest-popover');
    expect(html).toContain('Final: Kitchen');
  });
});

describe('renderHistoryZone() — v2.2.0 F1 "Why?" explanation', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 2, completed: 1, stuck: 0, area_sqft: 100, result: 'error' };
  const mk = (id: string, result: string, source: 'local' | 'cloud' = 'local'): MissionRecord => ({
    id, started_at: '2025-05-14T07:14:00Z', ended_at: null,
    duration_min: 20, run_min: null, area_sqft: null, result,
    initiator: 'schedule', zones: [], error_code: null,
    recharges: null, evacuations: null, dirt_events: null, wifi_signal: null, source,
  });

  it('v2.3.0 EXPLAIN-CLOUD: Why? button now shows on cloud-source rows too (integration resolves c_{ts} ids via a dedicated cloud-fallback path — verified against source)', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('c_1750912345', 'error_battery', 'cloud')],
    });
    expect(html).toContain('data-explain="c_1750912345"');
  });

  it('shows Why? button on caution and failure missions, not on success', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m1', 'completed'), mk('m2', 'error_battery'), mk('m3', 'stuck')],
    });
    const count = (html.match(/data-explain=/g) ?? []).length;
    expect(count).toBe(2);
    expect(html).toContain('data-explain="m2"');
    expect(html).toContain('data-explain="m3"');
  });

  it('shows loading panel while data is null without error', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: null },
    });
    expect(html).toContain('Analysing…');
  });

  it('renders anomalous explanation with friendly reason label and recommendation', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: {
        mission_id: 'm2', is_anomalous: true, anomaly_reason: 'obstacle_or_blockage',
        robot_lifted: true, error_code: 2,
        recommended_action: 'Check for cords, rugs, or furniture.',
      } },
    });
    expect(html).toContain('Obstacle or blockage');
    // v2.5.0 F12: old integrations send only the alias — still shown, but
    // worded as what was measured (the integration retracted "lifted").
    expect(html).toContain('Pick-up or dock-contact events were recorded');
    expect(html).not.toContain('picked up during this mission');
    expect(html).toContain('Check for cords, rugs, or furniture.');
  });

  it('v2.5.0 F12: reads pick_events (integration ≥ 4.x) — it wins over the robot_lifted alias', () => {
    const withPicks = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: {
        mission_id: 'm2', is_anomalous: true, anomaly_reason: 'obstacle_or_blockage',
        pick_events: true, error_code: 2, recommended_action: null,
      } },
    });
    expect(withPicks).toContain('Pick-up or dock-contact events were recorded');

    // Negative control: pick_events=false must not be overridden by a stale alias.
    const noPicks = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: {
        mission_id: 'm2', is_anomalous: true, anomaly_reason: 'obstacle_or_blockage',
        pick_events: false, robot_lifted: true, error_code: 2, recommended_action: null,
      } },
    });
    expect(noPicks).not.toContain('Pick-up or dock-contact events');
  });

  it('is_anomalous=false renders the "nothing unusual" answer', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'cancelled')],
      openExplain: { missionId: 'm2', data: {
        mission_id: 'm2', is_anomalous: false, anomaly_reason: null,
        robot_lifted: false, error_code: null, recommended_action: null,
      } },
    });
    expect(html).toContain('Nothing statistically unusual');
  });

  it('error state renders graceful integration-version hint', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: null, error: true },
    });
    expect(html).toContain('Explanation not available for this mission.');
  });

  it('unknown future reason keys degrade to readable text, never hidden', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error')],
      openExplain: { missionId: 'm2', data: {
        mission_id: 'm2', is_anomalous: true, anomaly_reason: 'thermal_throttling',
        robot_lifted: false, error_code: null, recommended_action: null,
      } },
    });
    expect(html).toContain('thermal throttling');
  });

  it('panel attaches only to the matching mission', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk('m2', 'error'), mk('m3', 'stuck')],
      openExplain: { missionId: 'm3', data: null },
    });
    const m2Idx = html.indexOf('data-explain="m2"');
    const m3Idx = html.indexOf('data-explain="m3"');
    const panelIdx = html.indexOf('rpc-explain-panel');
    expect(panelIdx).toBeGreaterThan(m3Idx);
    expect(m3Idx).toBeGreaterThan(m2Idx);
  });
});

describe('renderHistoryZone() — v2.2.0 F4 path replay', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 100, result: 'completed' };
  const mk = (over: Partial<MissionRecord> = {}): MissionRecord => ({
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: null,
    duration_min: 20, run_min: null, area_sqft: null, result: 'completed',
    initiator: 'schedule', zones: [], error_code: null,
    recharges: null, evacuations: null, dirt_events: null, wifi_signal: null, source: 'cloud',
    ...over,
  });

  it('no Route button when n_mssn absent (integration ≤ 3.2.0 records)', () => {
    const html = render({}, { openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()] });
    expect(html).not.toContain('data-replay');
  });

  it('Route button appears when n_mssn present — also on success missions', () => {
    const html = render({}, { openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ n_mssn: 425 })] });
    expect(html).toContain('data-replay="425"');
  });

  it('renders room timeline with times and separators', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ n_mssn: 425 })],
      openReplay: { nMssn: 425, data: { nMssn: 425, path: [
        { room: 'Kitchen', time: '2025-05-14T07:05:00Z' },
        { room: 'Hallway & More', time: '2025-05-14T07:23:00Z' },
      ] } },
    });
    expect(html).toContain('rpc-replay-panel');
    expect(html).toContain('Kitchen');
    expect(html).toContain('Hallway &amp; More');
    expect(html).toContain('rpc-trav-sep');
  });

  it('empty path renders honest fallback', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ n_mssn: 425 })],
      openReplay: { nMssn: 425, data: { nMssn: 425, path: [] } },
    });
    expect(html).toContain('No room-level path recorded');
  });

  it('error state renders graceful message', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ n_mssn: 425 })],
      openReplay: { nMssn: 425, data: null, error: true },
    });
    expect(html).toContain('Path not available');
  });
});

describe('renderHistoryZone() — v2.2.0 A2 lifetime dirt-detection counters', () => {
  it('shows dirt detect line in expanded Stats when sensors present', () => {
    const html = render({
      [`sensor.${n}_lifetime_missions`]:        st('425'),
      [`sensor.${n}_optical_dirt_detections`]:  st('1043'),
      [`sensor.${n}_piezo_dirt_detections`]:    st('877'),
      [`sensor.${n}_scrubs_count`]:             st('212'),
    }, { lifetimeExpanded: true });
    expect(html).toContain('Dirt detect:');
    expect(html).toContain('optical');
    expect(html).toContain('piezo');
    expect(html).toContain('212 scrub events');
  });

  it('renders subset when only scrubs_count is enabled', () => {
    const html = render({
      [`sensor.${n}_lifetime_missions`]:  st('425'),
      [`sensor.${n}_scrubs_count`]:       st('212'),
    }, { lifetimeExpanded: true });
    expect(html).toContain('212 scrub events');
    expect(html).not.toContain('optical');
  });

  it('no dirt line when sensors absent (default-disabled diagnostics)', () => {
    const html = render({ [`sensor.${n}_lifetime_missions`]: st('425') }, { lifetimeExpanded: true });
    expect(html).not.toContain('Dirt detect:');
  });

  it('dirt sensors alone make the Stats section appear', () => {
    const html = render({ [`sensor.${n}_scrubs_count`]: st('212') });
    expect(html).toContain('Stats');
  });

  it('hidden when Stats collapsed', () => {
    const html = render({
      [`sensor.${n}_lifetime_missions`]:       st('425'),
      [`sensor.${n}_optical_dirt_detections`]: st('1043'),
    }, { lifetimeExpanded: false });
    expect(html).not.toContain('Dirt detect:');
  });
});

describe('renderHistoryZone() — v2.2.0 F4 against integration 3.2.1 record shapes', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 100, result: 'completed' };
  it('local row with n_mssn null (not yet cloud-backfilled) gets no Route button', () => {
    const m: MissionRecord = {
      id: 'm_1750912345', started_at: '2025-05-14T07:14:00Z', ended_at: null,
      duration_min: 20, run_min: null, area_sqft: null, result: 'completed',
      initiator: 'schedule', zones: [], error_code: null,
      recharges: null, evacuations: null, dirt_events: null, wifi_signal: null,
      source: 'local', n_mssn: null,
    };
    const html = render({}, { openDay: '2025-05-14', openDaySummary: summary, dayMissions: [m] });
    expect(html).not.toContain('data-replay');
  });
});

describe('renderHistoryZone() — v2.3.0 MISSION-MAP coverage replay', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: 100, result: 'completed' };
  const mk = (over: Partial<MissionRecord> = {}): MissionRecord => ({
    id: 'm1', started_at: '2025-05-14T07:14:00Z', ended_at: null,
    duration_min: 20, run_min: null, area_sqft: null, result: 'completed',
    initiator: 'schedule', zones: [], error_code: null,
    recharges: null, evacuations: null, dirt_events: null, wifi_signal: null,
    source: 'local', n_mssn: 425,
    ...over,
  });

  it('no Map button when n_mssn absent (same SMART+cloud proxy as Route)', () => {
    const html = render({}, { openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ n_mssn: null })] });
    expect(html).not.toContain('data-map');
  });

  it('v2.4.0 MISSION-MAP-CLOUD-ROWS: Map button now shows on cloud-source rows too (integration resolves c_{ts} ids via a dedicated cloud-fallback path, mirroring EXPLAIN-CLOUD — verified against source)', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary,
      dayMissions: [mk({ id: 'c_1750912345', source: 'cloud', n_mssn: 425 })],
    });
    expect(html).toContain('data-map="c_1750912345"');
  });

  it('Map button appears for local rows with n_mssn present', () => {
    const html = render({}, { openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()] });
    expect(html).toContain('data-map="m1"');
  });

  it('loading state shows a calm "Loading…" message', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: { recordId: 'm1', data: null },
    });
    expect(html).toContain('rpc-map-panel');
    expect(html).toContain('Loading…');
  });

  it('renders the coverage SVG when data is present', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: {
        recordId: 'm1',
        data: {
          record_id: 'm1', mission_id: 'abc', nmssn: 425, pmap_id: 'p1', pmapv_id: 'v1',
          point_area_m: [0.1049, 0.1049], coverage_mm: [[0, 0], [1000, 1000]],
          rooms: { Kitchen: [[0, 0], [2000, 0], [2000, 2000]] },
        },
      },
    });
    expect(html).toContain('<svg');
    expect(html).toContain('rpc-map-dot');
  });

  // v2.4.0 MISSION-MAP-ROTATE-PARITY — config.mission_map_rotate wiring
  it('passes config.mission_map_rotate through to the rendered SVG', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: {
        recordId: 'm1',
        data: {
          record_id: 'm1', mission_id: 'abc', nmssn: 425, pmap_id: 'p1', pmapv_id: 'v1',
          point_area_m: [0.1049, 0.1049], coverage_mm: [[0, 0], [1000, 1000]],
          rooms: { Kitchen: [[0, 0], [2000, 0], [2000, 2000]] },
        },
      },
    }, { mission_map_rotate: 90 });
    expect(html).toContain('transform="rotate(90 140 140)"');
  });

  it('no rotate transform when config.mission_map_rotate is unset (default)', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: {
        recordId: 'm1',
        data: {
          record_id: 'm1', mission_id: 'abc', nmssn: 425, pmap_id: 'p1', pmapv_id: 'v1',
          point_area_m: [0.1049, 0.1049], coverage_mm: [[0, 0], [1000, 1000]],
          rooms: { Kitchen: [[0, 0], [2000, 0], [2000, 2000]] },
        },
      },
    });
    expect(html).not.toContain('rotate(');
  });

  it('status "absent" (404) renders a calm honest-absence message, not an error', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: { recordId: 'm1', data: null, status: 'absent' },
    });
    expect(html).toContain('No coverage map for this mission');
  });

  it('status "error" (409/502) renders a generic retry message', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk()],
      openMissionMap: { recordId: 'm1', data: null, status: 'error' },
    });
    expect(html).toContain("Couldn't load the map");
  });

  it('a different mission\'s open state does not leak the panel onto this row', () => {
    const html = render({}, {
      openDay: '2025-05-14', openDaySummary: summary, dayMissions: [mk({ id: 'm1' })],
      openMissionMap: { recordId: 'm2', data: null, status: 'absent' },
    });
    expect(html).toContain('data-map="m1"');
    expect(html).not.toContain('No coverage map for this mission');
  });
});

describe('renderHistoryZone() — v2.5.0 overlay framing (bug hunt)', () => {
  const n = 'roomba';
  it('drops room labels whose anchor lies outside the coverage picture', () => {
    const hass = makeHass({
      [`image.${n}_coverage_map`]: st('idle', {
        entity_picture: '/x.png', x_min_mm: 0, x_max_mm: 1000, y_min_mm: 0, y_max_mm: 1000, cell_size_mm: 150,
      }),
      [`image.${n}_map`]: st('idle', { rooms: {
        Inside:  { outline: [[0, 0], [500, 0], [500, 500]], name: 'Inside',  room_id: 'i', icon: '', x: 300, y: 300 },
        Outside: { outline: [[5000, 0], [6000, 0], [6000, 500]], name: 'Outside', room_id: 'o', icon: '', x: 5500, y: 300 },
      } }),
    });
    const html = renderHistoryZone(hass, baseConfig,
      { ...defaultCaps, hasCoverageImage: true, hasAlignment: true }, n,
      { ...emptyState, historyTab: 'coverage' }, false);
    expect(html).toContain('data-room-label="Inside"');
    expect(html).not.toContain('data-room-label="Outside"');
  });
});

describe('renderHistoryZone() — v2.5.0 zone legend + marker framing (bug hunt 2)', () => {
  const n = 'roomba';
  const cov = st('idle', { entity_picture: '/x.png', x_min_mm: 0, x_max_mm: 1000, y_min_mm: 0, y_max_mm: 1000, cell_size_mm: 150 });
  const caps = { ...defaultCaps, hasCoverageImage: true, hasAlignment: true, hasZoneOverlays: true, hasDoorMarkers: true, hasFurnitureShadows: true };
  const rooms = { K: { outline: [[0, 0], [500, 0], [500, 500]], name: 'K', room_id: 'k', icon: '', x: 200, y: 200 } };

  it('legend shows overlay swatches (not the retired 🚧/🚫 pins) when zones are drawn', () => {
    const html = renderHistoryZone(makeHass({
      [`image.${n}_coverage_map`]: cov,
      [`image.${n}_map`]: st('idle', { rooms, zones: [{ type: 'observed', x: 300, y: 300 }, { type: 'keepout', polygon: [[0, 0], [100, 0], [100, 100]] }] }),
    }), baseConfig, caps, n, { ...emptyState, historyTab: 'coverage' }, false);
    expect(html).toContain('rpc-legend-observed');
    expect(html).toContain('rpc-legend-keepout');
    expect(html).not.toContain('🚧');
    expect(html).not.toContain('🚫');
  });

  it('drops door markers and furniture outside the picture', () => {
    const html = renderHistoryZone(makeHass({
      [`image.${n}_coverage_map`]: cov,
      [`image.${n}_map`]: st('idle', {
        rooms,
        door_markers: [{ id: 'in', cx: 300, cy: 300, label: 'Inner', mission_count: 3 }, { id: 'out', cx: 9000, cy: 300, label: 'Far', mission_count: 3 }],
        furniture_candidates: [{ x_mm: 9000, y_mm: 9000 }],
      }),
    }), baseConfig, caps, n, { ...emptyState, historyTab: 'coverage' }, false);
    expect(html).toContain('Inner');
    expect(html).not.toContain('Far');
    expect(html).not.toContain('rpc-furniture-shadow');
  });
});

// ── Integration 4.2.19 (I9): hazards carry their coordinate frame ──────────
describe('renderHistoryZone() — hazard pins by `space` (integration 4.2.19)', () => {
  const n = 'roomba';
  const cov = st('idle', { entity_picture: '/x.png', x_min_mm: 0, x_max_mm: 2000, y_min_mm: 0, y_max_mm: 2000, cell_size_mm: 150 });
  const pin = (source: 'stuck_events' | 'robot_learned' | 'keepout', space?: 'pose' | 'umf') => ({
    gx: null, gy: null, x_mm: 500, y_mm: 500, stuck_count: source === 'stuck_events' ? 4 : null,
    room_name: null, bearing_deg: space === 'umf' ? null : 45, distance_mm: space === 'umf' ? null : 700,
    source, dominant_weekday: null, dominant_hour: null, ...(space ? { space } : {}),
  });
  const render = (hazards: ReturnType<typeof pin>[], extraCaps = {}, extraStates = {}) => renderHistoryZone(
    makeHass({ [`image.${n}_coverage_map`]: cov, ...extraStates }), baseConfig,
    { ...defaultCaps, hasCoverageImage: true, ...extraCaps }, n,
    { ...emptyState, historyTab: 'coverage', hazards }, false);

  it('pose-space obstacle and keep-out pins are placed when no zone overlay shows them', () => {
    const html = render([pin('robot_learned', 'pose'), pin('keepout', 'pose')]);
    expect(html).toContain('rpc-pin-robot_learned');
    expect(html).toContain('rpc-pin-keepout');
    expect(html).toContain('🚧');
  });

  it('umf-space pins (map not aligned yet) are never placed', () => {
    const html = render([pin('robot_learned', 'umf'), pin('keepout', 'umf')]);
    expect(html).not.toContain('rpc-pin-robot_learned');
    expect(html).not.toContain('rpc-pin-keepout');
  });

  it('no duplicate: pose pins are left out when the zone overlay draws the same data', () => {
    const html = render([pin('robot_learned', 'pose'), pin('stuck_events', 'pose')],
      { hasAlignment: true, hasZoneOverlays: true },
      { [`image.${n}_map`]: st('idle', {
        rooms: { K: { outline: [[0, 0], [900, 0], [900, 900]], name: 'K', room_id: 'k', icon: '', x: 300, y: 300 } },
        zones: [{ type: 'observed', x: 500, y: 500 }],
      }) });
    expect(html).not.toContain('rpc-pin-robot_learned');
    expect(html).toContain('rpc-zone-observed');
    expect(html).toContain('rpc-pin-stuck_events');
  });

  it('older integrations (no `space`): stuck pins placed, map-sourced pins not', () => {
    const html = render([pin('stuck_events'), pin('keepout')]);
    expect(html).toContain('rpc-pin-stuck_events');
    expect(html).not.toContain('rpc-pin-keepout');
  });
});

// ── v3.0.1 map_room_labels on the coverage view ─────────────────────────
describe('renderHistoryZone() — v3.0.1 map_room_labels', () => {
  const coverage = st('idle', { entity_picture: '/c.png', x_min_mm: 0, x_max_mm: 3000, y_min_mm: 0, y_max_mm: 3000, cell_size_mm: 100 });
  const map = st('idle', { rooms: { Kitchen: { outline: [[0, 0], [2000, 0], [2000, 2000], [0, 2000]], name: 'Kitchen', room_id: 'kitchen', icon: 'mdi:fridge', x: 1000, y: 1000 } } });
  const render = (cfg: Partial<typeof baseConfig>) => renderHistoryZone(
    makeHass({ [`image.${n}_coverage_map`]: coverage, [`image.${n}_map`]: map,
      [`select.${n}_smart_zone_select`]: st('Kitchen', { options: ['Kitchen'], region_areas_m2: { Kitchen: 20 } }) }),
    { ...baseConfig, ...cfg }, { ...defaultCaps, hasCoverageImage: true, hasAlignment: true, hasSmartZones: true }, n,
    { data: null, loading: false, error: null, openDay: null, dayMissions: null, openDaySummary: null,
      lifetimeExpanded: false, historyTab: 'coverage', hazards: [] }, true);
  it('default: name and area', () => expect(render({})).toContain('Kitchen / 20.0 m²'));
  it('name: no area', () => {
    const h = render({ map_room_labels: 'name' });
    expect(h).toContain('data-room-label="Kitchen"');
    expect(h).not.toContain('m²');
  });
  it('none: no labels, polygon still tappable and named on hover', () => {
    const h = render({ map_room_labels: 'none' });
    expect(h).not.toContain('data-room-label');
    expect(h).toMatch(/data-room-poly="Kitchen"><title>Kitchen<\/title>/);
  });
});

describe('renderHistoryZone() — calendar follows the HA first weekday (#30)', () => {
  const hassWith = (first_weekday: string, language = 'en') => {
    const h = makeHass({});
    h.language = language;
    h.locale = { language, first_weekday };
    return h;
  };
  const oneDay: DaySummary = { date: new Date().toLocaleDateString('en-CA'), total: 1, completed: 1, stuck: 0, area_sqft: null, result: 'completed' };
  const firstHeader = (html: string) => html.match(/<text [^>]*y="13"[^>]*>([^<]+)<\/text>/)?.[1];

  it('calendar starts on Sunday when the profile says sunday', () => {
    const html = renderHistoryZone(hassWith('sunday'), baseConfig, fullCaps, n,
      { ...emptyState, data: [oneDay] }, false);
    expect(firstHeader(html)).toBe('Su');
  });

  it('loading skeleton starts on the same day', () => {
    const html = renderHistoryZone(hassWith('sunday'), baseConfig, fullCaps, n,
      { ...emptyState, loading: true }, false);
    expect(firstHeader(html)).toBe('Su');
  });

  it('monday setting keeps the Monday-first layout', () => {
    const html = renderHistoryZone(hassWith('monday', 'de'), baseConfig, fullCaps, n,
      { ...emptyState, data: [oneDay] }, false);
    expect(firstHeader(html)).toBe('Mo');
  });
});

// ── v3.0.3 (C8, C14) ──────────────────────────────────────────────────────
describe('renderHistoryZone() — v3.0.3 robustness', () => {
  const summary: DaySummary = { date: '2025-05-14', total: 1, completed: 1, stuck: 0, area_sqft: null, result: 'completed' };
  const prime = {
    id: 'p1', started_at: '2025-05-14T07:14:00Z', ended_at: null, duration_min: null, run_min: null, area_sqft: null,
    result: 'completed', initiator: 'manual', zones: [], error_code: null, recharges: null, evacuations: null,
    dirt_events: null, wifi_signal: null, source: 'cloud',
  } as unknown as MissionRecord;
  it('C8: a Prime mission without a duration shows "—", not "null min"', () => {
    const html = render({}, { openDay: '2025-05-14', dayMissions: [prime], openDaySummary: summary });
    expect(html).not.toContain('null min');
    expect(html).toContain('rpc-day-dur">—<');
  });
  it('C14: the coverage picture address is escaped', () => {
    const html = renderWithCoverage({
      [`image.${n}_coverage_map`]: st('x', { entity_picture: '/x.png" onerror="alert(1)' }),
    }, { historyTab: 'coverage' });
    expect(html).not.toContain('onerror="alert(1)"');
    expect(html).toContain('/x.png&quot; onerror=&quot;alert(1)');
  });
});

// ── v3.5: last run, today, empty, errors ─────────────────────────────────
describe('History tab (3.5)', () => {
  const today = new Date().toLocaleDateString('en-CA');
  const rec = (id: string, time: string, over: Partial<MissionRecord> = {}): MissionRecord => ({
    id, started_at: `${today}T${time}:00`, ended_at: null, duration_min: 42, run_min: null, area_sqft: 420, result: 'completed',
    initiator: 'schedule', zones: ['Kitchen'], error_code: null, recharges: null, evacuations: null, dirt_events: null,
    wifi_signal: null, source: 'cloud', n_mssn: 7, ...over });
  const day = (missions: MissionRecord[], over: Partial<DaySummary> = {}): DaySummary => ({
    date: today, total: missions.length, completed: missions.length, stuck: 0, area_sqft: 625, result: 'completed', missions, ...over });
  const dom = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d; };

  const primeBot = { [`binary_sensor.${n}_prime_start_blocked`]: st('off') };
  it('V1: the last run stands above the calendar without a tap', () => {
    const d = dom(render(primeBot, { data: [day([rec('m1', '00:01')])] }));
    const last = d.querySelector('.rpc-last-run')!;
    expect(last.textContent).toContain('Cleaned 1 room in 42 min');
    expect(last.compareDocumentPosition(d.querySelector('[data-heatmap]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('V1: rooms a Classic run was only sent to are not called cleaned (review 3)', () => {
    const summary = (over: Record<string, unknown>) => ({ [`sensor.${n}_last_mission_summary`]: st('completed', { result: 'completed', started_at: `${today}T00:01:00`, duration_min: 42, ...over }) });
    const last = (states: Record<string, ReturnType<typeof st>>) =>
      dom(render(states, { data: [day([rec('m1', '00:01', { zones: ['Kitchen', 'Hall'] })])] })).querySelector('.rpc-last-run')!.textContent!;
    for (const s of [{}, summary({ cleaned_rooms: null, cleaned_rooms_source: null })]) {      // no sensor; waiting for the cloud
      expect(last(s)).toContain('Cleaned in 42 min');
      expect(last(s)).toContain('Sent to: Kitchen, Hall');
    }
    const none = last(summary({ cleaned_rooms: [], cleaned_rooms_source: 'cloud', rooms_to_retry: ['Kitchen', 'Hall'] }));
    expect(none).toContain('Cleaned in 42 min');
    expect(none).not.toContain('Sent to');
    expect(none.match(/Kitchen/g)).toHaveLength(1);      // left out, nothing else
    expect(last(summary({ cleaned_rooms: ['Hall'], cleaned_rooms_source: 'cloud' }))).toContain('Cleaned 1 room in 42 min');
  });

  it('V1: a start that never happened did not get stuck (review 4)', () => {
    const m = rec('m1', '00:01', { result: 'blocked_timeout', duration_min: 0, zones: [] });
    const d = dom(render({}, { data: [day([m])], openDay: today, dayMissions: [m], openDaySummary: day([m]) }));
    expect(d.querySelector('.rpc-last-run-sentence')!.textContent).toContain('Did not start: blocked for too long');
    expect(d.querySelector('.rpc-day-dur')!.textContent).toBe('—');
  });

  it('V1: not on the Map tab, which shows the picture only', () => {
    expect(render({}, { data: [day([rec('m1', '00:01')])], isMapContext: true })).not.toContain('rpc-last-run');
  });

  it('V3: today gets a line only when more than one mission ran', () => {
    expect(render({}, { data: [day([rec('m1', '00:01')])] })).not.toContain('rpc-today-line');
    const d = dom(render({}, { data: [day([rec('m1', '00:01'), rec('m2', '00:02')], { stuck: 1 })] }));
    expect(d.querySelector('.rpc-today-line')!.textContent).toBe('Today: 2 missions · 625 ft² · stuck 1×');
  });

  it('a panel opens where it was tapped, not at both places that show the mission', () => {
    const m = rec('m1', '00:01');
    const panel = { nMssn: 7, data: null, at: 'last' as const };
    const state = { data: [day([m])], openDay: today, dayMissions: [m], openDaySummary: day([m]), openReplay: panel };
    let d = dom(render({}, state));
    expect(d.querySelectorAll('.rpc-last-run .rpc-replay-panel')).toHaveLength(1);
    expect(d.querySelectorAll('.rpc-day-popover .rpc-replay-panel')).toHaveLength(0);
    d = dom(render({}, { ...state, openReplay: { ...panel, at: 'day' } }));
    expect(d.querySelectorAll('.rpc-last-run .rpc-replay-panel')).toHaveLength(0);
    expect(d.querySelectorAll('.rpc-day-popover .rpc-replay-panel')).toHaveLength(1);
  });

  it('V5: Wi-Fi and alignment are folded away; the buttons share one row', () => {
    const m = rec('m1', '00:01', { result: 'stuck', wifi_signal: [0, 0, 1, 1, 0], alignment_confidence: 0.7 });
    const d = dom(render({}, { data: [day([m])], openDay: today, dayMissions: [m], openDaySummary: day([m]) }));
    const row = d.querySelector('.rpc-day-mission')!;
    const details = row.querySelector('details')!;
    expect(details.hasAttribute('open')).toBe(false);
    expect(details.querySelector('.rpc-day-wifi')).not.toBeNull();
    expect(details.querySelector('.rpc-alignment-note')).not.toBeNull();
    expect([...row.querySelectorAll('.rpc-mission-actions button')].map(b => b.textContent)).toEqual(['Why?', 'Route', 'Map']);
    expect(row.querySelector('.rpc-mission-head')!.textContent).toContain('stuck');   // in words, not only a colour
  });

  it('V5: a day names the rooms a mission left out, only where that is known (I35)', () => {
    const show = (rooms: string[] | null | undefined) => {
      const m = rec('m1', '00:01', { rooms_to_retry: rooms });
      return dom(render({}, { data: [day([m])], openDay: today, dayMissions: [m], openDaySummary: day([m]) })).querySelector('.rpc-day-mission')!.textContent!;
    };
    expect(show(['Bedroom', 'Bath'])).toContain('Left out: Bedroom, Bath');
    for (const r of [[], null, undefined]) expect(show(r)).not.toContain('Left out');
  });

  it('V7: an empty history says so instead of an empty grid', () => {
    const none = { ...day([]), total: 0 };
    expect(render({}, { data: [] })).toContain('No missions yet');
    expect(render({}, { data: [none] })).not.toContain('role="grid"');
    // The robot has run before, just not lately.
    const long = { [`sensor.${n}_last_mission_summary`]: st('completed', { result: 'completed', started_at: '2025-01-02T08:00:00+00:00', duration_min: 30 }) };
    const html = render(long, { data: [none] });
    expect(html).toContain('No missions in the last 28 days.');
    expect(html).not.toContain('No missions yet');
  });

  it('V7: a failed load can be asked for again, and keeps the days already there', () => {
    const d = dom(render({}, { error: 'History temporarily unavailable', canRetry: true, data: [day([rec('m1', '00:01')])] }));
    expect(d.querySelector('[data-history-retry]')).not.toBeNull();
    expect(d.querySelector('[role="grid"]')).not.toBeNull();
    // Roomba+ has no history for this robot: nothing to ask for again.
    expect(render({}, { error: 'not available' })).not.toContain('data-history-retry');
  });
});
