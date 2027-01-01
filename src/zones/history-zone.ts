/**
 * history-zone.ts — the History tab: the last run, today, the calendar, a
 * day, the robot's totals. v3.5: lit-html, and in parts — a mission is
 * mission-view.ts, the coverage picture coverage-view.ts, the calendar grid
 * heatmap.ts.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { keyed } from 'lit-html/directives/keyed.js';
import { HomeAssistant, CardConfig, RobotCapabilities, DaySummary, MissionRecord, HazardRecord } from '../types.js';
import { robot } from '../registry.js';
import { renderHeatmap, renderSkeletonHeatmap, renderCalendarLegend, firstWeekdayIndex, missionResultText } from '../heatmap.js';
import { areaSqftFromEntity, localDateKey } from '../utils.js';
import { areaText, metricArea } from '../values.js';
import { zoneSelectMapAttr } from '../entity-ids.js';
import { t, resolveLang } from '../i18n/index.js';
import { renderCoverageView } from './coverage-view.js';
import type { ZoomOf } from './zoom-frame.js';
import { lastRun, renderDayMission, renderLastRun, MissionViewContext, OpenPanels, RetryState } from './mission-view.js';

type Part = TemplateResult | typeof nothing;

export interface HistoryZoneState {
  data: DaySummary[] | null;
  loading: boolean;
  /** What went wrong, in the user's language. */
  error: string | null;
  /** v3.5 (V7): loading again can help (not where Roomba+ has no history). */
  canRetry?: boolean;
  openDay: string | null;
  /** null = popover closed; [] = opened but no per-mission detail; [...] = real records */
  dayMissions: MissionRecord[] | null;
  /** The DaySummary for openDay, for showing aggregate when missions array is empty */
  openDaySummary: DaySummary | null;
  /** C1: whether the lifetime stats footer is expanded */
  lifetimeExpanded: boolean;
  /** F7: active tab — 'calendar' (default) or 'coverage' (requires hasCoverageImage) */
  historyTab: 'calendar' | 'coverage';
  /** F7: hazard pins from format=hazards — all three sources (stuck_events / robot_learned / keepout) */
  hazards: HazardRecord[];
  /** v3.2: rooms in the clean draft → their place in the run. */
  mapSelectedRooms?: ReadonlyMap<string, number>;
  /** v3.6: the excerpt shown of the coverage view. */
  zoomOf?: ZoomOf;
  /** v3.7: the mark on the map whose text shows. */
  mapTip?: string | null;
  /** v2.0: suppresses the internal Calendar/Coverage sub-tab toggle. */
  suppressSubTabToggle?: boolean;
  /** v2.0.2: Map tab context — only the picture, its legend and "Updated X
   *  ago"; the last run, the calendar's header and the totals belong to the
   *  History tab. */
  isMapContext?: boolean;
  /** v3.0 A5: the map column of a wide card — the History panel beside it
   *  already shows the day popover and the problem-zone callout. */
  suppressDetails?: boolean;
  /** The panels Why?, Route and Map opened. */
  openExplain?: OpenPanels['explain'];
  openReplay?: OpenPanels['replay'];
  openMissionMap?: OpenPanels['map'];
  /** v3.5 (V2): whether rooms a run left out can be cleaned now. */
  retry?: RetryState | null;
}

export function renderHistoryZone(
  hass: HomeAssistant,
  config: CardConfig,
  caps: RobotCapabilities,
  robotName: string,
  state: HistoryZoneState,
  isMetric: boolean
): TemplateResult {
  if (config.show_history === false) return html``;

  const n    = robotName;
  const lang = resolveLang(hass.language);
  const days = config.history_days ?? 28;
  const useMetric = metricArea(config, isMetric);
  const ctx: MissionViewContext = {
    hass, config, lang, useMetric,
    // v2.5.0: region_icons lives on the zone select, never on the vacuum.
    icons: zoneSelectMapAttr<string>(hass, n, 'region_icons'),
    panels: { explain: state.openExplain, replay: state.openReplay, map: state.openMissionMap },
    retry: state.retry,
  };
  // The days are Home Assistant's, as the integration counts them.
  const today = localDateKey(new Date().toISOString(), hass.config?.time_zone);
  const coverage = state.historyTab === 'coverage' && caps.hasCoverageImage;
  const main = !state.isMapContext;

  // F7 — Calendar / Coverage: only in companion mode, where no Map tab is.
  const toggle: Part = caps.hasCoverageImage && !state.suppressSubTabToggle ? html`
    <div class="rpc-history-tabs">
      ${(['calendar', 'coverage'] as const).map(id => html`<button class="rpc-tab${state.historyTab === id ? ' active' : ''}" data-history-tab=${id}
        aria-pressed=${state.historyTab === id ? 'true' : 'false'}>${t(lang, id === 'calendar' ? 'history.tabCalendar' : 'history.tabCoverage')}</button>`)}
    </div>` : nothing;

  const last = main ? lastRun(hass, n, state.data) : null;
  return html`
    <div class="rpc-zone rpc-zone6">
      ${last ? keyed(last.record?.id ?? last.startedAt.getTime(), renderLastRun(last, ctx)) : nothing}
      ${main ? renderToday(state.data, today, ctx) : nothing}
      ${main ? html`<div class="rpc-zone-header">${t(lang, 'history.zoneHeaderDays', { days })}</div>${renderSummary(hass, caps, n, lang)}` : nothing}
      ${toggle}
      <div class="rpc-heatmap-wrap" data-heatmap>
        ${coverage ? renderCoverageView({ hass, config, caps, n, lang, isMetric, hazards: state.hazards, selected: state.mapSelectedRooms, zoomOf: state.zoomOf, mapTip: state.mapTip })
          : renderCalendar(hass, caps, state, { days, unit: config.area_unit ?? 'auto', lang, today, everRan: !!last })}
      </div>
      ${state.suppressDetails ? nothing : renderProblemZone(hass, caps, n, lang)}
      ${state.suppressDetails || !state.openDay ? nothing : keyed(state.openDay, renderDay(state.openDay, state, today, n, ctx))}
      ${main ? renderLifetime(hass, config, n, lang, useMetric, state.lifetimeExpanded) : nothing}
    </div>`;
}

/** v3.5 (V3): today in one line, when there was more than the last run. */
function renderToday(data: DaySummary[] | null, today: string, c: MissionViewContext): Part {
  const d = data?.find(x => x.date === today);
  if (!d || d.total < 2) return nothing;
  const parts = [
    t(c.lang, 'history.aggregateMissionCount', { count: d.total }),
    d.area_sqft != null ? areaText(d.area_sqft, c.useMetric, c.lang) : '',
    d.stuck > 0 ? t(c.lang, 'history.timesStuck', { count: d.stuck }) : '',
  ].filter(Boolean).join(' · ');
  return html`<div class="rpc-today-line">${t(c.lang, 'history.today', { parts })}</div>`;
}

/** Streak, completion rate and speed trend in one line. */
function renderSummary(hass: HomeAssistant, caps: RobotCapabilities, n: string, lang: string): Part {
  const R = robot(hass, n);
  const streak     = parseInt(R.st('sensor', 'clean_streak')?.state ?? '', 10);
  const completion = parseInt(R.st('sensor', 'completion_rate_30d')?.state ?? '', 10);
  // F6a — speed trend: a 14-day analytical signal. 'stable' stays silent.
  const trend = caps.hasCleaningSpeedTrend ? R.st('sensor', 'cleaning_performance')?.attributes?.trend : undefined;
  const parts: (string | TemplateResult)[] = [];
  if (streak > 0) parts.push(`🔥 ${t(lang, 'history.streak', { count: streak })}`);
  if (!Number.isNaN(completion)) parts.push(t(lang, 'history.completionRate', { pct: completion }));
  if (trend === 'declining') parts.push(html`<span class="rpc-trend-declining">↓ ${t(lang, 'history.speedDeclining')}</span>`);
  else if (trend === 'improving') parts.push(html`<span class="rpc-trend-improving">↑ ${t(lang, 'history.speedImproving')}</span>`);
  if (!parts.length) return nothing;
  return html`<div class="rpc-history-summary">${parts.map((p, i) => html`${i ? html`<span class="rpc-summary-sep">·</span>` : nothing}${p}`)}</div>`;
}

function renderCalendar(hass: HomeAssistant, caps: RobotCapabilities, state: HistoryZoneState,
  o: { days: number; unit: 'auto' | 'sqft' | 'm2'; lang: string; today: string; everRan: boolean }): Part {
  const { lang, days } = o;
  // v3.5 (V7): a failed load keeps what was loaded before, and can be asked
  // for again.
  const failed: Part = state.error ? html`<div class="rpc-history-error" role="status">${state.error}
    ${state.canRetry ? html`<button class="rpc-explain-btn" data-history-retry>${t(lang, 'header.retry')}</button>` : nothing}</div>` : nothing;
  if (!state.data) {
    if (state.loading) return renderSkeletonHeatmap(Math.ceil(days / 7), lang, firstWeekdayIndex(hass));
    return failed;
  }
  if (state.data.every(d => !d.total)) {
    return html`${failed}<div class="rpc-history-empty">${o.everRan ? t(lang, 'history.emptyDays', { days }) : t(lang, 'history.emptyNever')}</div>`;
  }
  return html`${failed}
    ${renderHeatmap(state.data, days, o.unit, hass.language, caps.hasDirtDensity, lang, firstWeekdayIndex(hass), o.today)}
    ${renderCalendarLegend(state.data, days, lang, o.today)}
    ${state.data.length < days ? html`<div class="rpc-history-partial">${t(lang, 'history.partialDays', { shown: state.data.length, days })}</div>` : nothing}`;
}

function renderProblemZone(hass: HomeAssistant, caps: RobotCapabilities, n: string, lang: string): Part {
  if (!caps.hasProblemZone) return nothing;
  const zone = robot(hass, n).st('sensor', 'problem_zone')?.state;
  const count = parseInt(robot(hass, n).st('sensor', 'stuck_count_30d')?.state ?? '', 10);
  if (!zone || zone === 'unknown' || zone === 'unavailable' || !(count > 0)) return nothing;
  return html`<div class="rpc-problem-zone">⚠ ${t(lang, 'history.problemZone', { zone, count })}</div>`;
}

/** v3.5 (V5): a day — one block per mission. */
function renderDay(day: string, state: HistoryZoneState, today: string, n: string, c: MissionViewContext): TemplateResult {
  const { hass, lang } = c;
  const title = new Date(`${day}T00:00:00`).toLocaleDateString(hass.language, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const missions = state.dayMissions;
  const summary = state.openDaySummary;
  // F12: the order of the rooms and the destination are the vacuum's live
  // attributes, not part of a record — they say something about today's last
  // mission only.
  const live = hass.states[robot(hass, n).vacuumId]?.attributes ?? {};
  const order = Array.isArray(live.last_cleaned_rooms) ? (live.last_cleaned_rooms as unknown[]).map(String) : [];
  const destination = typeof live.mission_destination === 'string' ? live.mission_destination : null;

  let body: Part = nothing;
  if (missions && summary && summary.total === 0) {
    body = html`<div class="rpc-day-empty">${t(lang, 'history.noMissionsThisDay')}</div>`;
  } else if (missions && missions.length > 0) {
    body = html`${(summary?.total ?? 0) > 0 ? html`<div class="rpc-day-count">${t(lang, 'history.aggregateMissionCount', { count: summary!.total })}</div>` : nothing}
      ${missions.map((m, i) => renderDayMission(m, c, day === today && i === missions.length - 1 ? { order, destination } : {}))}`;
  } else if (missions && summary && summary.total > 0) {
    // The API sent no per-mission detail — the day's sum, and that said.
    body = html`
      <div class="rpc-day-aggregate">
        <div>${t(lang, 'history.aggregateMissionCount', { count: summary.total })} · ${missionResultText(String(summary.result), lang)}${summary.area_sqft != null ? t(lang, 'history.aggregateAreaTotal', { area: areaText(summary.area_sqft, c.useMetric, c.lang) }) : ''}</div>
        <div class="rpc-day-no-detail">${t(lang, 'history.noPerMissionDetail')}</div>
      </div>`;
  }
  return html`
    <div class="rpc-popover rpc-day-popover">
      <div class="rpc-popover-header">
        <span>${title}</span>
        <button class="rpc-popover-close" data-close-day="true" aria-label=${t(lang, 'history.close')}>×</button>
      </div>
      <div class="rpc-popover-divider"></div>
      ${body}
    </div>`;
}

/**
 * C1 — the robot's totals, one tap away. Each value shows only where its
 * sensor has a number, so a missing one hides that line, not the section.
 */
function renderLifetime(hass: HomeAssistant, config: CardConfig, n: string, lang: string, useMetric: boolean, open: boolean): Part {
  if (config.show_lifetime === false) return nothing;
  const R = robot(hass, n);
  const count = (key: string): number => parseInt(R.st('sensor', key)?.state ?? '', 10);
  const missions = count('lifetime_missions');
  // SC1 (integration v2.7.0): state is the area of 30 days, `time_h` hours.
  const analytics = R.st('sensor', 'cleaning_analytics_30d');
  const hours = typeof analytics?.attributes?.time_h === 'number' ? analytics.attributes.time_h as number : NaN;
  const area = areaSqftFromEntity(analytics);
  // v2.2.0 A2 — dirt counters (i/s series), disabled by default in Home
  // Assistant: shown to who enabled them. Lifetime counters, so here and
  // not with a mission.
  const dirt = ([['optical_dirt_detections', 'history.dirtOptical'], ['piezo_dirt_detections', 'history.dirtPiezo'], ['scrubs_count', 'history.dirtScrubEvents']] as const)
    .map(([key, text]) => ({ v: count(key), text }))
    .filter(d => !Number.isNaN(d.v))
    .map(d => t(lang, d.text, { count: d.v }));
  const totals = [
    Number.isNaN(missions) ? '' : t(lang, 'history.lifetimeMissions', { count: missions }),
    Number.isNaN(area) ? '' : areaText(area, useMetric, lang),
    Number.isNaN(hours) ? '' : t(lang, 'history.lifetimeHours', { hours: hours }),
  ].filter(Boolean);
  if (!totals.length && !dirt.length) return nothing;
  return html`
    <div class="rpc-lifetime-divider"></div>
    <button class="rpc-lifetime-toggle" data-lifetime-toggle aria-expanded=${open ? 'true' : 'false'}>${t(lang, 'history.statsToggle')} ${open ? '▲' : '▼'}</button>
    ${open ? html`
      <div class="rpc-lifetime-stats"><span class="rpc-lifetime-arrow">→</span>${totals.map(x => html`<span>${x}</span>`)}</div>
      ${dirt.length ? html`<div class="rpc-lifetime-stats rpc-lifetime-dirt"><span class="rpc-lifetime-arrow">→</span><span>${t(lang, 'history.dirtDetectLabel', { parts: dirt.join(' · ') })}</span></div>` : nothing}` : nothing}`;
}
