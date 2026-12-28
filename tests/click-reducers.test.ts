/**
 * R2 — click-reducers tests.
 *
 * Focuses on the sibling-field resets and toggle semantics that were the
 * regression risk when extracting these from dispatchClick.
 */
import { describe, it, expect } from 'vitest';
import { clickReducer, isPureClickKey, ClickState } from '../src/click-reducers';

function baseState(over: Partial<ClickState> = {}): ClickState {
  return {
    activeTab: 'map',
    tabCollapsed: false,
    viewMode: 'robot',
    openPopover: null,
    resetError: null,
    legendShown: false,
    healthDetailsExpanded: false,
    navDetailsExpanded: false,
    openMaintPopover: null,
    settingsPanelOpen: false,
    lifetimeExpanded: false,
    historyTab: 'calendar',
    openDay: null,
    dayMissions: null,
    openDaySummary: null,
    openExplain: null,
    openReplay: null,
    openMissionMap: null,
    ...over,
  };
}

describe('isPureClickKey', () => {
  it('recognises pure keys', () => {
    expect(isPureClickKey('tab')).toBe(true);
    expect(isPureClickKey('bar')).toBe(true);
    expect(isPureClickKey('heatmap-cell')).toBe(true);
  });
  it('rejects effectful keys', () => {
    for (const k of ['action', 'clean-seg', 'clean-start', 'reset', 'hold-action', 'switch-entity', 'cycle-entity', 'fav-entity']) {
      expect(isPureClickKey(k)).toBe(false);
    }
  });
});

describe('room taps are not pure (v3.2)', () => {
  it('room / room-overlay go to the card, which puts them in the clean draft', () => {
    expect(isPureClickKey('room')).toBe(false);
    expect(isPureClickKey('room-overlay')).toBe(false);
  });
});

describe('tab', () => {
  it('switches to a new tab (and opens the panel)', () => {
    expect(clickReducer('tab', baseState({ activeTab: 'map' }), { tab: 'health' }))
      .toEqual({ activeTab: 'health', tabCollapsed: false });
  });
  // v3.0.1 #31 (@djdelorie): the open tab toggles the panel.
  it('tapping the open tab collapses the panel', () => {
    expect(clickReducer('tab', baseState({ activeTab: 'map' }), { tab: 'map' }))
      .toEqual({ activeTab: 'map', tabCollapsed: true });
  });
  it('tapping it again expands the same tab', () => {
    expect(clickReducer('tab', baseState({ activeTab: 'map', tabCollapsed: true }), { tab: 'map' }))
      .toEqual({ activeTab: 'map', tabCollapsed: false });
  });
  it('a different tab while collapsed opens that tab', () => {
    expect(clickReducer('tab', baseState({ activeTab: 'map', tabCollapsed: true }), { tab: 'history' }))
      .toEqual({ activeTab: 'history', tabCollapsed: false });
  });
  it('two-column layout: the highlighted tab (shownTab) is what toggles, not the hidden Map', () => {
    // activeTab 'map' lives in its own column; the bar highlights 'history'.
    expect(clickReducer('tab', baseState({ activeTab: 'map' }), { tab: 'history', shownTab: 'history' }))
      .toEqual({ activeTab: 'history', tabCollapsed: true });
  });
  it('a click without a tab id changes nothing', () => {
    expect(clickReducer('tab', baseState({ activeTab: 'map' }), {})).toEqual({});
  });
});

describe('popover toggles', () => {
  it('bar opens a popover and always clears resetError', () => {
    const patch = clickReducer('bar', baseState({ openPopover: null, resetError: 'filter' }), { bar: 'filter' });
    expect(patch.openPopover).toBe('filter');
    expect(patch.resetError).toBeNull();
  });
  it('bar closes the popover when tapping the same key', () => {
    const patch = clickReducer('bar', baseState({ openPopover: 'filter' }), { bar: 'filter' });
    expect(patch.openPopover).toBeNull();
  });
  it('bar patch never contains legendShown (shell handles it post-render)', () => {
    const patch = clickReducer('bar', baseState(), { bar: 'filter' });
    expect('legendShown' in patch).toBe(false);
  });
  it('maint toggles its own popover', () => {
    expect(clickReducer('maint', baseState({ openMaintPopover: null }), { maint: 'brush' }).openMaintPopover).toBe('brush');
    expect(clickReducer('maint', baseState({ openMaintPopover: 'brush' }), { maint: 'brush' }).openMaintPopover).toBeNull();
  });
  it('close clears openPopover', () => {
    expect(clickReducer('close', baseState({ openPopover: 'filter' })).openPopover).toBeNull();
  });
  it('close-maint clears openMaintPopover', () => {
    expect(clickReducer('close-maint', baseState({ openMaintPopover: 'brush' })).openMaintPopover).toBeNull();
  });
});

describe('simple boolean toggles', () => {
  it('health-details-toggle flips', () => {
    expect(clickReducer('health-details-toggle', baseState({ healthDetailsExpanded: false })).healthDetailsExpanded).toBe(true);
    expect(clickReducer('health-details-toggle', baseState({ healthDetailsExpanded: true })).healthDetailsExpanded).toBe(false);
  });
  it('settings-toggle flips', () => {
    expect(clickReducer('settings-toggle', baseState({ settingsPanelOpen: false })).settingsPanelOpen).toBe(true);
  });
  it('nav-details-toggle flips', () => {
    expect(clickReducer('nav-details-toggle', baseState({ navDetailsExpanded: false })).navDetailsExpanded).toBe(true);
    expect(clickReducer('nav-details-toggle', baseState({ navDetailsExpanded: true })).navDetailsExpanded).toBe(false);
  });
  it('lifetime-toggle flips', () => {
    expect(clickReducer('lifetime-toggle', baseState({ lifetimeExpanded: true })).lifetimeExpanded).toBe(false);
  });
  it('household-back returns to robot view', () => {
    expect(clickReducer('household-back', baseState({ viewMode: 'household' })).viewMode).toBe('robot');
  });
});

describe('history-tab closes the day popover', () => {
  it('switches sub-tab AND clears open day state', () => {
    const s = baseState({ historyTab: 'calendar', openDay: '2026-06-01', dayMissions: [{}], openDaySummary: {} });
    const patch = clickReducer('history-tab', s, { historyTab: 'coverage' });
    expect(patch.historyTab).toBe('coverage');
    expect(patch.openDay).toBeNull();
    expect(patch.dayMissions).toBeNull();
    expect(patch.openDaySummary).toBeNull();
  });
});

describe('heatmap-cell', () => {
  it('opens a day with shell-provided summary + missions', () => {
    const s = baseState({ openDay: null });
    const patch = clickReducer('heatmap-cell', s, {
      date: '2026-06-01', daySummaryForDate: { total: 3 }, dayMissionsForDate: [{}, {}],
    });
    expect(patch.openDay).toBe('2026-06-01');
    expect(patch.openDaySummary).toEqual({ total: 3 });
    expect(patch.dayMissions).toEqual([{}, {}]);
  });
  it('closes the day when tapping the already-open date', () => {
    const s = baseState({ openDay: '2026-06-01' });
    const patch = clickReducer('heatmap-cell', s, { date: '2026-06-01' });
    expect(patch.openDay).toBeNull();
    expect(patch.dayMissions).toBeNull();
    expect(patch.openDaySummary).toBeNull();
  });
});

describe('close-day', () => {
  it('clears all day-popover state', () => {
    const patch = clickReducer('close-day', baseState({ openDay: '2026-06-01', dayMissions: [{}], openDaySummary: {} }));
    expect(patch).toEqual({ openDay: null, dayMissions: null, openDaySummary: null, openExplain: null, openReplay: null, openMissionMap: null });
  });
});

describe('v2.2.0 F1 — openExplain lifecycle in day reducers', () => {
  it('close-day clears openExplain', () => {
    const patch = clickReducer('close-day', baseState({ openDay: '2026-06-26', openExplain: { missionId: 'm2', data: null } }));
    expect(patch.openExplain).toBeNull();
  });

  it('heatmap-cell (open new day) clears openExplain', () => {
    const patch = clickReducer('heatmap-cell',
      baseState({ openDay: '2026-06-25', openExplain: { missionId: 'm2', data: null } }),
      { date: '2026-06-26' });
    expect(patch.openExplain).toBeNull();
  });

  it('heatmap-cell (toggle same day closed) clears openExplain', () => {
    const patch = clickReducer('heatmap-cell',
      baseState({ openDay: '2026-06-26', openExplain: { missionId: 'm2', data: null } }),
      { date: '2026-06-26' });
    expect(patch.openExplain).toBeNull();
  });

  it('history-tab switch clears openExplain', () => {
    const patch = clickReducer('history-tab',
      baseState({ openExplain: { missionId: 'm2', data: null } }),
      { historyTab: 'coverage' });
    expect(patch.openExplain).toBeNull();
  });
});

describe('v2.2.0 F4 — openReplay lifecycle', () => {
  it('close-day clears openReplay', () => {
    const patch = clickReducer('close-day', baseState({ openDay: '2026-06-26', openReplay: { nMssn: 425, data: null } }));
    expect(patch.openReplay).toBeNull();
  });
  it('heatmap-cell clears openReplay', () => {
    const patch = clickReducer('heatmap-cell',
      baseState({ openDay: '2026-06-25', openReplay: { nMssn: 425, data: null } }),
      { date: '2026-06-26' });
    expect(patch.openReplay).toBeNull();
  });
});

describe('panels of the last run (3.5)', () => {
  it('a day opening or closing takes its own panels along, not the last run\'s', () => {
    const state = baseState({ openDay: '2026-12-24', openReplay: { nMssn: 1, at: 'last' }, openMissionMap: { recordId: 'x', at: 'day' }, openExplain: { missionId: 'y' } });
    for (const patch of [clickReducer('close-day', state), clickReducer('heatmap-cell', state, { date: '2026-12-23' }), clickReducer('heatmap-cell', state, { date: '2026-12-24' })]) {
      expect(patch.openReplay).toEqual({ nMssn: 1, at: 'last' });
      expect(patch.openMissionMap).toBeNull();
      expect(patch.openExplain).toBeNull();
    }
  });
});
