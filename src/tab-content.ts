/**
 * tab-content.ts — R1 (refactor)
 *
 * Pure composition of each tab. No effects, no timers, no `this` — a context
 * object carries the 26 state fields the switch read. The two class-method
 * dependencies (maintenance links, alert zone) are passed in as templates, keeping this function pure and unit-testable.
 *
 * This also creates the seam the planned A1–A3 sensor features (navigation
 * health, dirt detection, dock health) slot into, instead of growing render().
 */
import { CardConfig, HomeAssistant, DaySummary, MissionRecord, HazardRecord, RobotCapabilities } from './types.js';
import { html, nothing, TemplateResult } from 'lit-html';
import { TabId } from './tabs.js';
import { resolveLang } from './i18n/index.js';
import { metricArea } from './values.js';
import { renderHistoryZone } from './zones/history-zone.js';
import type { OpenPanels, RetryState } from './zones/mission-view.js';
import { renderHealthTop, renderHealthRooms, renderHealthDetails } from './zones/health-zone.js';
import { renderCareTodo, renderCareParts, renderCareTasks, renderCareStation, renderCareMissing, renderObstacleReview } from './zones/care-zone.js';
import type { MaintItem } from './maintenance.js';
import { renderPlanZone } from './zones/plan-zone.js';
import type { PlanSet, PlanDraft } from './schedules.js';
import type { PlanNote, PlanRoomOption } from './zones/plan-zone.js';
import { firstWeekdayIndex } from './heatmap.js';
import { renderSettingsPanel } from './zones/room-selector-zone.js';
import { renderMapZone, MapLayer, classicMapUnaligned } from './zones/map-zone.js';
import type { ZoomOf } from './zones/zoom-frame.js';

export interface TabContentContext {
  hass: HomeAssistant;
  config: CardConfig;
  caps: RobotCapabilities;
  robotName: string;
  isMetric: boolean;

  // history / map state
  missionData: DaySummary[] | null;
  historyLoading: boolean;
  historyError: string | null;
  /** v3.5: loading again can help. */
  historyCanRetry?: boolean;
  /** v3.5 (V2): cleaning the rooms the last run left out; null: not now. */
  retryRooms?: RetryState | null;
  openDay: string | null;
  dayMissions: MissionRecord[] | null;
  openDaySummary: DaySummary | null;
  openExplain: OpenPanels['explain'];
  openReplay: OpenPanels['replay'];
  openMissionMap: OpenPanels['map'];
  lifetimeExpanded: boolean;
  historyTab: 'calendar' | 'coverage';
  hazards: HazardRecord[];
  /** v3.2: rooms in the clean draft → their place in the run. */
  mapOrder: ReadonlyMap<string, number>;
  /** v3.0 C: map layers switched off (v3.2: kept per robot). */
  hiddenMapLayers: Set<MapLayer>;
  /** v3.2 (U15): width of the map frame as last drawn, px. */
  mapWidthPx?: number;
  /** v3.6: the excerpt shown of each map. */
  zoomOf?: ZoomOf;
  /** v3.7: the mark on a map whose text shows. */
  mapTip?: string | null;
  /** v3.7: the header names the next run. */
  nextInHeader?: boolean;

  // health state
  openPopover: string | null;
  resetting: string | null;
  resetError: string | null;
  confirmPending?: string | null;
  legendShown: boolean;
  healthDetailsExpanded: boolean;
  openMaintPopover: string | null;
  navDetailsExpanded: boolean;

  /** v3.3: the integration's maintenance entries (null: none to read), the
   *  entry armed for its second tap, and whether an operation waits. */
  care?: { items: MaintItem[] | null; armed: string | null; laterOpen?: string | null; checkSnooze?: boolean; pending: (key: string) => boolean };

  /** v3.4: the Plan tab — the robot's plans (null: not loaded), whether a
   *  load runs or failed, and whether an operation waits. */
  plan?: {
    set: PlanSet | null; loading: boolean; error: boolean; robotLabel: string; pending: (key: string) => boolean;
    /** v3.4 b3: the editor. */
    slow?: (key: string) => boolean; draft?: PlanDraft | null; deleteArmed?: boolean; note?: PlanNote | null; writeError?: string | null;
    severalPrime?: boolean;
    /** v3.5 (P1): the quiet hours being changed. */
    quietDraft?: { start: string; end: string } | null;
    planRooms?: PlanRoomOption[]; mapCount?: number | null; wetnessLevels?: number;
  };

  // settings state
  settingsPanelOpen: boolean;

  /** v3.0 A5: rendering the map column of a wide card (not the Map tab). */
  mapColumn?: boolean;
  /** v3.0 A4: card diagnostics (⚙ tab), rendered by the card. */
  diagnostics?: TemplateResult | typeof nothing;
  alertZone: TemplateResult | null;
}

/**
 * Compose the HTML for the given tab. Nothing for an unknown tab.
 */
export function renderTabContent(tab: TabId | null, ctx: TabContentContext): TemplateResult | typeof nothing {
  const { hass, config, caps, robotName, isMetric } = ctx;

  switch (tab) {
    case 'map':
      // v3.0 C: the rooms map (both generations) when it can carry the tab;
      // the 2.x coverage view otherwise (rooms map absent, not calibrated,
      // or no rooms yet).
      if (caps.hasRoomsMap) {
        const map = renderMapZone(hass, config, caps, robotName,
          { mapOrder: ctx.mapOrder, hazards: ctx.hazards, hiddenLayers: ctx.hiddenMapLayers, widthPx: ctx.mapWidthPx, zoomOf: ctx.zoomOf, mapTip: ctx.mapTip });
        // A Classic map not yet matched to the robot's pose cannot carry
        // the heatmap and pins (different frames); 2.5 showed them, so the
        // coverage view follows below the rooms map until alignment.
        if (map !== nothing && !(caps.hasCoverageImage && classicMapUnaligned(hass, robotName))) return map;
        if (map !== nothing) return html`${map}${coverageView(ctx)}`;
      }
      return coverageView(ctx);

    case 'history':
      return renderHistoryZone(hass, config, caps, robotName,
        { data: ctx.missionData, loading: ctx.historyLoading, error: ctx.historyError, canRetry: ctx.historyCanRetry,
          openDay: ctx.openDay, dayMissions: ctx.dayMissions, openDaySummary: ctx.openDaySummary,
          retry: ctx.retryRooms, openExplain: ctx.openExplain, openReplay: ctx.openReplay, openMissionMap: ctx.openMissionMap,
          lifetimeExpanded: ctx.lifetimeExpanded,
          // Companion mode keeps the Calendar/Coverage sub-tab toggle — it's the
          // only mode where this History tab needs to reach the coverage view,
          // since no separate Map tab exists there. Standalone forces 'calendar'
          // AND suppresses the toggle, since Coverage has its own Map tab.
          historyTab: config.mode === 'companion' ? ctx.historyTab : 'calendar',
          hazards: ctx.hazards, zoomOf: ctx.zoomOf, mapTip: ctx.mapTip,
          suppressSubTabToggle: config.mode !== 'companion' },
        isMetric);

    case 'health': {
      // v3.3: the Care tab on the integration's maintenance model — to do,
      // health score, parts, care tasks, station, rooms, details.
      if (config.show_health === false) return ctx.alertZone ? html`${ctx.alertZone}` : nothing;
      const hs = { openPopover: ctx.openPopover, resetting: ctx.resetting, resetError: ctx.resetError, confirmPending: ctx.confirmPending, legendShown: ctx.legendShown,
        healthDetailsExpanded: ctx.healthDetailsExpanded, openMaintPopover: ctx.openMaintPopover, navDetailsExpanded: ctx.navDetailsExpanded };
      const cp = { hass, n: robotName, lang: resolveLang(hass.language), items: ctx.care?.items ?? null,
        armed: ctx.care?.armed ?? null, laterOpen: ctx.care?.laterOpen ?? null, checkSnooze: ctx.care?.checkSnooze,
        pending: ctx.care?.pending ?? (() => false),
        areaMetric: metricArea(config, isMetric),
        hoursAsDays: config.care_time_unit === 'days' };
      return html`<div class="rpc-zone rpc-zone3 rpc-care">
        ${ctx.alertZone ?? nothing}
        ${renderCareMissing(cp)}
        ${config.show_alerts === false ? nothing : renderObstacleReview(cp)}
        ${renderCareTodo(cp)}
        ${renderHealthTop(hass, config, caps, robotName, hs)}
        ${renderCareParts(cp)}
        ${renderCareTasks(cp)}
        ${renderCareStation(cp)}
        ${renderHealthRooms(hass, config, caps, robotName, hs)}
        ${renderHealthDetails(hass, config, caps, robotName, hs)}
      </div>`;
    }

    case 'plan': {
      // v3.4 (Z1, Z8): when next and the schedule switch, the plans, quiet
      // hours, then the good times to clean (the 3.3 section, from ⚙).
      return renderPlanZone({ hass, config, caps, n: robotName, lang: resolveLang(hass.language),
        set: ctx.plan?.set ?? null, loading: ctx.plan?.loading ?? false,
        error: ctx.plan?.error ?? false, firstWeekday: firstWeekdayIndex(hass),
        robotLabel: ctx.plan?.robotLabel ?? '', pending: ctx.plan?.pending ?? (() => false),
        slow: ctx.plan?.slow, draft: ctx.plan?.draft ?? null, deleteArmed: ctx.plan?.deleteArmed ?? false,
        note: ctx.plan?.note ?? null, writeError: ctx.plan?.writeError ?? null, severalPrime: ctx.plan?.severalPrime ?? false,
        quietDraft: ctx.plan?.quietDraft ?? null, nextInHeader: ctx.nextInHeader,
        planRooms: ctx.plan?.planRooms ?? [], mapCount: ctx.plan?.mapCount ?? null, wetnessLevels: ctx.plan?.wetnessLevels ?? 0 });
    }

    case 'settings':
      return html`${renderSettingsPanel(hass, config, robotName, ctx.settingsPanelOpen)}${ctx.diagnostics ?? nothing}`;

    default:
      return nothing;
  }
}

/** The 2.x Map tab: coverage heatmap with pins (and room outlines once
 *  aligned) — Classic without a usable rooms map, or below a not yet
 *  aligned one. */
function coverageView(ctx: TabContentContext): TemplateResult {
  const { hass, config, caps, robotName, isMetric } = ctx;
  // Promotes the existing F7 coverage heatmap + hazard pins to a
  // first-class tab by forcing historyTab to 'coverage'. C7-ROOM-BOUNDS
  // room polygon overlays render when caps.hasAlignment. Tap-to-select
  // shares the clean draft with the dialog (v3.2).
  // suppressSubTabToggle: true — this tab IS the coverage view at the
  // top-level tab bar already.
  return renderHistoryZone(hass, config, caps, robotName,
    { data: ctx.missionData, loading: ctx.historyLoading, error: ctx.historyError,
      openDay: ctx.openDay, dayMissions: ctx.dayMissions, openDaySummary: ctx.openDaySummary,
      openExplain: ctx.openExplain, openReplay: ctx.openReplay, openMissionMap: ctx.openMissionMap,
      lifetimeExpanded: ctx.lifetimeExpanded,
      historyTab: 'coverage', hazards: ctx.hazards, zoomOf: ctx.zoomOf, mapTip: ctx.mapTip,
      mapSelectedRooms: ctx.mapOrder,
      suppressSubTabToggle: true,
      isMapContext: true,
      suppressDetails: ctx.mapColumn === true },
    isMetric);
}
