import { html, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, HouseholdSummary, HouseholdRobotSummary } from '../types.js';
import { headerModel, OpsView, Tone } from '../header.js';
import { detectCapabilities } from '../capabilities.js';
import { batteryMdi, icon } from '../icons.js';
import { pastText } from '../utils.js';
import { areaText, metricArea } from '../values.js';
import { t, resolveLang } from '../i18n/index.js';
import { lastRun, missionTier } from './mission-view.js';
import { missionResultText } from '../heatmap.js';

/** v2.5.0 — placeholders while the summary loads. */
const renderSkeletonRows = () => [0, 1].map(i => html`
  <div class="rpc-household-skel-row" style="animation-delay:${i * 150}ms">
    <span class="rpc-skel-bar rpc-skel-bar--name"></span>
    <span class="rpc-skel-bar rpc-skel-bar--pct"></span>
    <span class="rpc-skel-bar rpc-skel-bar--meta"></span>
  </div>`);

const pctClass = (pct: number): string => pct >= 90 ? 'rpc-cov-green' : pct >= 70 ? 'rpc-cov-amber' : 'rpc-cov-red';

/** No service calls belong to a robot's row. */
const NO_OPS: OpsView = { pending: () => false, busy: () => false, slow: () => false, anySlow: () => false, anyPending: () => false, error: () => null };

export interface HouseholdProps {
  hass: HomeAssistant;
  config: CardConfig;
  data: HouseholdSummary | null;
  loading: boolean;
  isMetric: boolean;
  /** Robot (vacuum entity) → its config entry, as far as known: the summary
   *  names entries, the card robots. */
  entries: ReadonlyMap<string, string>;
  /** Every robot was asked for its entry: what matched none is another one. */
  entriesKnown: boolean;
}

/**
 * F17 — all robots at once (`/household`, integration ≥ 2.3). v3.5 (V6): each
 * robot with what it does now and when it last cleaned, from its entities, so
 * a row is there and right before (and without) the summary; tapping it opens
 * the robot. The 28 days stand below.
 */
export function renderHouseholdZone(p: HouseholdProps): TemplateResult {
  const { hass, config, data, isMetric, entries } = p;
  const ids = config.entities ?? [];
  if (ids.length < 2) return html``;
  const lang = resolveLang(hass.language);
  const useMetric = metricArea(config, isMetric);
  const area = (sqft: number | null | undefined): string => sqft == null ? '' : areaText(sqft, useMetric, lang);
  const sum = (missions: number, sqft: number | null | undefined, ...more: string[]): string =>
    [t(lang, 'household.missionCount', { count: missions }), area(sqft), ...more].filter(Boolean).join(' · ');

  // v2.5.0 FLEET-1 (integration ≥ 3.4.3): `needs_attention` is maintenance
  // due or a declining health trend — the same two reasons are named here.
  const attention = (r: HouseholdRobotSummary | undefined) => {
    if (!r?.needs_attention) return nothing;
    const why = [r.maintenance_due ? t(lang, 'household.maintenanceDue') : '',
      r.health_trend === 'declining' ? t(lang, 'household.healthTrendDeclining') : ''].filter(Boolean).join('; ')
      || t(lang, 'household.needsAttention');
    return html`<span class="rpc-household-line rpc-household-attention">${icon('mdi:alert-circle-outline', '⚠')}${why}</span>`;
  };
  const totals = (r: HouseholdRobotSummary) => {
    const pct = Math.round(r.completion_pct);
    const kept = typeof r.battery_capacity_retention_pct === 'number'
      ? t(lang, 'household.batteryPct', { pct: Math.round(r.battery_capacity_retention_pct) }) : '';
    return html`<span class="rpc-household-line rpc-household-meta"><span class=${pctClass(pct)}>${t(lang, 'household.completedPct', { pct })}</span> · ${sum(r.missions, r.area_sqft, kept)}</span>`;
  };

  const robots = Array.isArray(data?.robots) ? data!.robots : [];
  const shown = new Set<HouseholdRobotSummary>();
  // Roomba+ counts maintenance and trends; a robot in trouble now is not
  // "healthy" either.
  let trouble = false;
  const rows = ids.map(id => {
    const entry = entries.get(id);
    const n = id.replace('vacuum.', '');
    const m = headerModel({
      hass, config, caps: detectCapabilities(hass, n), robotName: n, activeRobot: id,
      todayMissionCount: null, missionData: null, canChoose: false, ops: NO_OPS, attentionCount: 0,
    });
    const row = robots.find(r => entry ? r.entry_id === entry : r.name === m.name);
    if (row) shown.add(row);
    if (m.tone === 'error' || m.tone === 'warn' || hass.states[id]?.state === 'unavailable') trouble = true;
    const last = lastRun(hass, n, null);
    return html`
      <button class="rpc-household-robot" data-household-robot=${id}>
        <span class="rpc-household-line"><span class="rpc-household-name">${m.name}</span>
          ${m.battery ? html`<span class="rpc-battery${m.battery.low ? ' rpc-battery-low' : ''}">${icon(batteryMdi(m.battery.level, m.battery.charging), '🔋', 'rpc-battery-icon')}${m.battery.level} %</span>` : nothing}</span>
        <span class="rpc-household-line ${toneClass(m.tone)}">${m.sentence}</span>
        ${last ? html`<span class="rpc-household-line rpc-household-meta">${t(lang, 'history.lastRun')} · ${pastText(last.startedAt, hass.language, hass.config?.time_zone)}${missionTier(last.result) === 'success' ? nothing : html` · <span class="rpc-day-caution">${missionResultText(last.result, lang)}</span>`}</span>` : nothing}
        ${attention(row)}
        ${row ? totals(row) : nothing}
      </button>`;
  });
  // Robots Roomba+ knows and this card does not show: their sums only.
  const others = p.entriesKnown ? robots.filter(r => !shown.has(r)) : [];

  const floors = data?.floors && data.floors.length > 1 ? data.floors : [];
  const fleet = data?.fleet_health;
  const total = data?.total;
  const totalPct = typeof total?.completion_pct === 'number' ? Math.round(total.completion_pct) : null;
  return html`
    <div class="rpc-zone rpc-zone7">
      <div class="rpc-zone-header">${data?.period_days ? t(lang, 'household.zoneHeaderWithDays', { days: String(data.period_days) }) : t(lang, 'household.zoneHeader')}</div>
      ${!fleet || (trouble && fleet.robots_needing_attention.length === 0) ? nothing : fleet.robots_needing_attention.length === 0
        ? html`<div class="rpc-household-fleet-health rpc-household-fleet-ok">${t(lang, 'household.allHealthy', { count: fleet.robot_count })}</div>`
        : html`<div class="rpc-household-fleet-health rpc-household-fleet-warn">${t(lang, 'household.needAttentionList', { count: fleet.robots_needing_attention.length, total: fleet.robot_count, names: fleet.robots_needing_attention.join(', ') })}</div>`}
      ${rows}
      ${others.map(r => html`<div class="rpc-household-robot"><span class="rpc-household-line"><span class="rpc-household-name">${r.name}</span></span>${attention(r)}${totals(r)}</div>`)}
      ${p.loading && !data ? renderSkeletonRows() : nothing}
      ${floors.length ? html`<div class="rpc-household-floors">${floors.map(f => html`
        <div class="rpc-household-floor"><span class="rpc-household-floor-label">${f.label}</span><span class="rpc-household-meta">${sum(f.missions, f.area_sqft)}</span></div>`)}</div>` : nothing}
      ${total && totalPct !== null ? html`<div class="rpc-household-combined">
        <span class="rpc-household-name">${t(lang, 'household.combined')}</span>
        <span class=${pctClass(totalPct)}>${t(lang, 'household.completedPct', { pct: totalPct })}</span>
        <span class="rpc-household-meta">${sum(total.missions, total.area_sqft)}</span>
      </div>` : nothing}
    </div>`;
}

const toneClass = (tone: Tone): string => tone === 'error' ? 'rpc-day-err' : tone === 'warn' ? 'rpc-day-caution' : '';
