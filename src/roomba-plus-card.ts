/**
 * roomba-plus-card — HACS Lovelace card for the roomba_plus integration
 * Spec: roomba_plus_card_spec.md + roomba_plus_card_wave_features.md (Wave A)
 */

import { robot } from './registry.js';
import { html, nothing, render as litRender, TemplateResult } from 'lit-html';
import { CardConfig, HomeAssistant, MissionRecord } from './types.js';
import { detectCapabilities } from './capabilities.js';
import { MissionApiClient, apiVersionSeen } from './mission-api.js';
import { planRoomOptions } from './schedules.js';
import { isMetricSystem, localDateKey, formatState } from './utils.js';
import { icon } from './icons.js';
import { applyPrimarySurface } from './theme-contrast.js';
import { resolveLook } from './look.js';
import { maintenanceItems, todoItems } from './maintenance.js';
import { careAttentionCount, doneKey, snoozeKey, maintItemSelector } from './zones/care-zone.js';
import { renderAlertZone, visibleNotes } from './zones/alert-zone.js';
import { renderHouseholdZone } from './zones/household-zone.js';
import type { OpenPanels, PanelPlace, RetryState } from './zones/mission-view.js';
import { renderHeader, headerModel, HEADER_OPS } from './header.js';
import { Operations } from './operation.js';
import { CleanController, type CleanHost } from './clean-controller.js';
import { focusKey } from './focus-key.js';
import { PlanController, type PlanHost } from './plan-controller.js';
import { HistoryController } from './history-controller.js';
import { Subscriptions } from './subscriptions.js';
import { callService, describeServiceError } from './service.js';
import { availableTabs, planTabFor, defaultTab, startsCollapsed, healthTabHasBadge, renderTabBar, tabButtonId, tabKeyTarget, TAB_PANEL_ID, TabId } from './tabs.js';
import { resolveClick, resolveKeydownTarget, ClickActionKey } from './actions-resolver.js';
import { buildConfigFormSchema, stubConfig, computeLabel, computeHelper } from './config-form.js';
import { shouldReloadForEvent } from './mission-events.js';
import { renderTabContent, TabContentContext } from './tab-content.js';
import { isWideCard } from './layout.js';
import type { MapLayer } from './zones/map-zone.js';
import { diagnosticsData, diagnosticsMarkdown, renderDiagnostics } from './diagnostics.js';
import { isPureClickKey, clickReducer, ClickState, ClickPayload } from './click-reducers.js';
import { t, resolveLang } from './i18n/index.js';
import { planAction } from './action-plan.js';
import { emptyDraft, pickedList } from './clean-draft.js';
import { renderCleanDialog, precheck } from './dialogs/clean-dialog.js';
import { cleanOptionsRole, readinessRole, connectivityRole } from './robot-model.js';
import { favoriteList } from './favorites.js';
import { getMapView, setHiddenLayers, setMapZoom } from './map-view-store.js';
import { attachZoom, panBy, zoomBy, zoomStyle, PAN_STEP, WHOLE_MAP, settle, ZoomView, ZOOM_STEP } from './map-zoom.js';
import { rememberedView, rememberView, HOUSEHOLD_VIEW } from './view-memory.js';
import { relevantEntityIds, anyEntityChanged } from './relevant-entity-ids.js';
import { checkMinimums, compareVersions, fetchIntegrationVersion, renderVersionNotice, VersionProblem, CHECK_SNOOZE_FROM, PRIME_SKIP_BUTTON_FROM, SKIP_ROOM_CERTAIN_FROM } from './version-check.js';

import { STYLES } from './styles.js';


// ──────────────────────────────────────────────
// Card
// ──────────────────────────────────────────────

const placeOf = (v: string | undefined): PanelPlace => v === 'last' ? 'last' : 'day';

class RoombaPlusCard extends HTMLElement {
  private config!: CardConfig;
  private _hass!: HomeAssistant;
  private root!: ShadowRoot;
  /** v3.1 (B1): lit-html renders into this container; it is never replaced. */
  private mount!: HTMLElement;
  private robotName = '';
  /** F3: entity ID of the currently displayed robot (may differ from config.entity in multi-robot mode) */
  private activeRobot = '';
  /** v3.1 (B3): websocket subscriptions, ended with the card. */
  private readonly subs = new Subscriptions();
  /** v3.1 (B3): the robot's history (loads, reloads, time-out). */
  readonly history = new HistoryController(() => this.requestUpdate());
  /** v3.1 (B2): every service call — pending, spinner, still waiting, refused. */
  readonly ops = new Operations(() => this.requestUpdate(), undefined,
    () => String(this._hass?.states[this.activeRobot]?.attributes?.friendly_name ?? this.activeRobot));
  // v2.0 — tab architecture
  private activeTab: TabId | null = null;   // null until first render picks the default
  /** v3.0.1 (#31): tab panel collapsed — set by tapping the open tab or by
   *  `default_tab: none`; any tab tap opens it again. */
  private tabCollapsed = false;
  /** v3.0.1 (#31): tab the panel showed at the last render (two-column
   *  layout maps an active Map tab to the bar's first tab). */
  private shownTab: TabId | null = null;
  /** v2.0: robot selector dropdown also offers a "All robots" view
   *  that replaces the header + tabs entirely with the combined multi-robot
   *  summary. Independent of activeRobot — does not reset on robot switch. */
  private viewMode: 'robot' | 'household' = 'robot';
  /** v3.5 (G1): the remembered view is taken up once, with the first `hass`. */
  private viewRestored = false;
  /** v3.5 (V6): robot → its config entry, for the household summary. */
  private householdEntries = new Map<string, string>();
  private householdEntriesFor = '';
  private householdEntriesKnown = false;
  private entriesTimer: ReturnType<typeof setTimeout> | null = null;
  /** v3.5 (S1): the room whose "Skip" waits for its second tap. */
  private skipArmed: string | null = null;
  private skipArmTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the last question that a second tap answers was asked. */
  private armedAt = 0;
  /** v3.5: what was just sent and must not go out twice — `skip:` and
   *  `retry:` + robot, until when. Only their own button waits; Pause and
   *  Return to dock stay free. */
  private readonly sentUntil = new Map<string, number>();

  /** v3.7: the clean dialog, and the runs started from it. */
  private readonly clean: CleanController;
  /** v3.7: the Plan tab's plans, editors and writes. */
  private readonly plans: PlanController;
  private settingsPanelOpen = false;     // B3: settings panel expanded state

  // Zone 3 health popovers
  private openPopover: string | null = null;
  /** v3.0.3 (C18): reset key armed by a first tap; a second tap within 5 s runs it. */
  private confirmPending: string | null = null;
  private confirmTimer: ReturnType<typeof setTimeout> | null = null;
  /** The reset last started; running while `ops` has `reset:<key>`. */
  private resettingKey: string | null = null;
  private legendShown = false;   // wear arrow legend shown once per session
  // v2.0 C1-HEALTH / C2-MAINT
  private healthDetailsExpanded = false;
  private navDetailsExpanded = false;  // A1 (v2.1.0): navigation health detail expanded
  private openMaintPopover: string | null = null;
  /** v3.3 (D2): the maintenance entry whose "done" waits for its second tap. */
  private maintArmed: string | null = null;
  /** v3.3: the entry whose "Later" choices are open. */
  private maintLaterOpen: string | null = null;
  private maintArmTimer: ReturnType<typeof setTimeout> | null = null;

  // Zone 4 schedule

  // Zone 5 alerts — 100ms collapse debounce
  private alertsVisible = false;
  private lastAlert: TemplateResult | null = null;
  private alertCollapseTimer: ReturnType<typeof setTimeout> | null = null;

  // Zone 6 history (the data itself lives in `history`)
  private openDay: string | null = null;
  private dayMissions: MissionRecord[] | null = null;
  private openDaySummary: import('./types.js').DaySummary | null = null;
  private openExplain: NonNullable<OpenPanels['explain']> | null = null; // v2.2.0 F1
  private openReplay: NonNullable<OpenPanels['replay']> | null = null;   // v2.2.0 F4
  // v2.3.0 MISSION-MAP — status undefined while loading; 'absent' = honest
  // 404 (no coverage map for this mission); 'error' = 409/502/network.
  private openMissionMap: NonNullable<OpenPanels['map']> | null = null;
  private lifetimeExpanded = false;      // C1: lifetime stats footer expanded
  /** v3.0 C: Map tab layers switched off this session. */
  /** v3.2 (X9): map layers switched off, per robot, kept across reloads
   *  (map-view-store.ts). */
  private hiddenLayersByRobot = new Map<string, Set<MapLayer>>();
  private get hiddenMapLayers(): Set<MapLayer> {
    let s = this.hiddenLayersByRobot.get(this.activeRobot);
    if (!s) {
      s = new Set(getMapView(this.activeRobot)?.hidden ?? []);
      this.hiddenLayersByRobot.set(this.activeRobot, s);
    }
    return s;
  }
  /** v3.6: the excerpt of each map, per robot, kept across reloads. */
  private zoomByRobot = new Map<string, Map<string, ZoomView>>();
  private zoomOf(map: string): ZoomView {
    let views = this.zoomByRobot.get(this.activeRobot);
    if (!views) {
      views = new Map(Object.entries(getMapView(this.activeRobot)?.zoom ?? {}));
      this.zoomByRobot.set(this.activeRobot, views);
    }
    return views.get(map) ?? WHOLE_MAP;
  }
  /** The map frames in the card that listen for gestures. */
  private zoomFrames = new Map<HTMLElement, () => void>();
  /** What a running gesture shows, not yet kept in this browser. */
  private zoomUnkept: { robot: string; map: string; view: ZoomView } | null = null;
  /** v3.2 (U15): map frame width as last drawn, px (0: not yet known). */
  private mapWidthPx = 0;
  private historyTab: 'calendar' | 'coverage' = 'calendar'; // F7: active tab in history zone
  private apiClient: MissionApiClient | null = null;
  /** v2.5.0: components below the card's minimum (version-check.ts). */
  private versionProblems: VersionProblem[] = [];
  /** v3.0 A4: for the card diagnostics. */
  private integrationVersion: string | null = null;
  private diagOpen = false;
  private diagCopied = false;
  private versionCheckStarted = false;
  private prevVacuumState  = '';
  private prevMissionActive = '';   // tracks binary_sensor.*_mission_active across updates
  /** v3.1 (B3): last state of `event.*_mission_completed`. */
  private prevMissionCompleted: string | null = null;
  /** v3.4.1: the last mission's rooms and coverage on the vacuum. */
  private prevCleanedRooms: string | null = null;
  /** v3.1 (B7): a configuration the card cannot show — said in the card,
   *  not thrown (HA would replace the whole card with a red box). */
  private configError: string | null = null;
  /** v3.1 (B1): a render is queued for the next microtask. */
  private updateQueued = false;

  // Tap-outside close
  private readonly handleOutsideClick = (e: Event): void => {
    const path = e.composedPath();
    if (!path.includes(this)) {
      let changed = false;
      if (this.openPopover !== null) { this.openPopover = null; changed = true; }
      if (this.openMaintPopover !== null) { this.openMaintPopover = null; changed = true; }
      if (this.openDay !== null)     { this.openDay = null; this.dayMissions = null; this.openDaySummary = null; this.openExplain = null; this.openReplay = null; this.openMissionMap = null; changed = true; }
      if (changed) this.requestUpdate();
    }
  };

  /** v3.0 A5: card width ≥ WIDE_PX — map column beside the content. */
  private wide = false;
  private resizeObserver: ResizeObserver | null = null;
  /** v3.3: a theme applied to the page (or switched to dark) changes the
   *  variables the look and the readable colours are worked out from. */
  private themeObserver: MutationObserver | null = null;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    // v3.1 (B1): the stylesheet once per card through adoptedStyleSheets —
    // up to 3.0.3 the whole CSS (790 lines) was part of every innerHTML
    // write. Old browsers without constructable sheets get a <style>.
    let adopted = false;
    try {
      if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in this.root) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(STYLES);
        this.root.adoptedStyleSheets = [sheet];
        adopted = true;
      }
    } catch { adopted = false; }
    if (!adopted) {
      const style = document.createElement('style');
      style.textContent = STYLES;
      this.root.appendChild(style);
    }
    this.mount = document.createElement('div');
    this.mount.className = 'rpc-mount';
    this.root.appendChild(this.mount);
    const host = this.host();
    this.plans = new PlanController(host);
    this.clean = new CleanController(host);
  }

  /** What the controllers need, read from the card when they need it. */
  private host(): PlanHost & CleanHost {
    const card = this;
    return {
      get hass() { return card._hass; },
      get config() { return card.config; },
      get robotId() { return card.activeRobot; },
      get robotName() { return card.robotName; },
      get root() { return card.root; },
      get ops() { return card.ops; },
      get integrationVersion() { return card.integrationVersion; },
      get confirmPending() { return card.confirmPending; },
      client: () => card.apiClient ?? new MissionApiClient(card._hass, card.config, card.activeRobot),
      requestUpdate: () => card.requestUpdate(),
      runService: (...a) => card.runService(...a),
      arm: () => { card.armedAt = Date.now(); },
      sameTap: () => card.sameTap(),
    };
  }

  connectedCallback() {
    document.addEventListener('click', this.handleOutsideClick);
    // B3 (v2.1.0): delegated listeners on the persistent ShadowRoot.
    this.root.addEventListener('click', this.handleDelegatedClick);
    this.root.addEventListener('change', this.handleDelegatedChange);
    this.root.addEventListener('input', this.handleInput);
    this.root.addEventListener('keydown', this.handleDelegatedKeydown);
    // v3.0 A5: two columns on a wide card. Observed, not a media query —
    // the card's own width counts (a sections dashboard column, a panel
    // view), not the window's.
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(entries => {
        const w = entries[0]?.contentRect?.width ?? 0;
        const wide = isWideCard(w, this.wide);
        if (wide !== this.wide) {
          this.wide = wide;
          this.requestUpdate();
        } else if (this.mapWidthPx > 0) {
          // The map follows the card's width: measure it again after a render.
          this.requestUpdate();
        }
      });
      this.resizeObserver.observe(this);
    }
    // v3.3: Home Assistant applies a theme as inline variables on <html>;
    // Bubble Card watches the same. Theme switch, dark mode, a view's theme
    // set after the first render — the card's look is worked out again.
    if (typeof MutationObserver !== 'undefined' && !this.themeObserver) {
      this.themeObserver = new MutationObserver(() => this.requestUpdate());
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    // Back on the page (view switch): subscriptions again, a fresh render.
    if (this._hass && this.config) {
      this.maybeSubscribeMissionEvents();
      this.requestUpdate();
    }
  }

  disconnectedCallback() {
    document.removeEventListener('click', this.handleOutsideClick);
    this.root.removeEventListener('click', this.handleDelegatedClick);
    this.root.removeEventListener('change', this.handleDelegatedChange);
    this.root.removeEventListener('input', this.handleInput);
    this.root.removeEventListener('keydown', this.handleDelegatedKeydown);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    for (const off of this.zoomFrames.values()) off();
    this.zoomFrames.clear();
    this.keepZoom();
    this.subs.clear();
    // Put back later, the dialog would be there without its modal state.
    this.clean.close(false);
    this.clearAllTimers();
    if (this.entriesTimer !== null) { clearTimeout(this.entriesTimer); this.entriesTimer = null; }
    this.householdEntriesFor = '';      // looked up anew when the card is back
  }

  /** B7 (v2.1.0): single source of truth for timer cleanup, called on
   *  disconnect and robot switch. v3.1: service-call timers belong to
   *  `ops`, which forgets its operations here too. */
  private clearAllTimers(): void {
    if (this.maintArmTimer !== null) { clearTimeout(this.maintArmTimer); this.maintArmTimer = null; }
    this.maintArmed = null;
    this.maintLaterOpen = null;
    this.disarmSkip();
    this.clean.clearTimers();
    [this.alertCollapseTimer, this.confirmTimer].forEach(t => { if (t !== null) clearTimeout(t); });
    this.alertCollapseTimer = this.confirmTimer = null;
    this.confirmPending = null;
    // v3.4 b3: the plan editor's Delete arming and the timed note.
    this.plans.clearTimers();
    // v3.0.3 (C3): a running "Locate" pulse or start ends with the robot or
    // view it was for.
    this.ops.clear();
  }

  setConfig(config: CardConfig) {
    // Support both single-entity and multi-entity config
    const entityList = config?.entities && config.entities.length > 0
      ? config.entities
      : [config?.entity];
    // v3.1 (B7): a missing robot is said in the card (and the editor's
    // preview), not thrown — a throw replaces the card with HA's red box
    // and loses the editor preview while the user is still typing.
    this.configError = entityList[0] ? null : 'card.configNoRobot';
    if (this.configError) {
      this.config = config ?? ({ type: 'custom:roomba-plus-card' } as unknown as CardConfig);
      this.requestUpdate();
      return;
    }

    // On first call or when active robot no longer in entity list, pick first
    const prevActive  = this.activeRobot;
    const nextDefault = entityList.includes(prevActive) ? prevActive : entityList[0]!;
    const entityChanged = nextDefault !== prevActive;

    // v3.0.1 (#31): a changed default_tab (card editor preview) applies at
    // once instead of only after a page reload.
    if (this.config && this.config.default_tab !== config.default_tab) this.activeTab = null;
    this.config    = config;
    this.activeRobot = nextDefault;
    this.robotName   = nextDefault.replace('vacuum.', '');

    if (entityChanged) {
      this.resetRobotState();
    }
    if (entityList.length < 2) this.viewMode = 'robot';
    // v3.0: a config edit with hass already set renders right away.
    this.requestUpdate();
  }

  set hass(hass: HomeAssistant) {
    if (!this.config || this.configError) { this._hass = hass; this.requestUpdate(); return; }
    this.restoreView(hass);
    // Compute relevance BEFORE updating reference so we can diff old vs new
    // v2.5.0: some ids are resolved from what exists (entity-ids.ts), so the
    // watch list is taken from BOTH snapshots — an entity that just appeared
    // (or vanished) counts as a change.
    const everyRobot = this.viewMode === 'household' ? this.entityList() : [];
    const relevant = Array.from(new Set([
      // v3.5 (V6): the household view shows every robot live.
      ...everyRobot.flatMap(id => relevantEntityIds(hass, id.replace('vacuum.', ''), id)),
      ...relevantEntityIds(this._hass, this.robotName, this.activeRobot, this.config.robot_selector_helper, this.config.presence_entities ?? []),
      ...relevantEntityIds(hass, this.robotName, this.activeRobot, this.config.robot_selector_helper, this.config.presence_entities ?? []),
    ]));
    // v3.0: last_updated too — it moves on an attribute-only change.
    // v3.1 (B7): a language switch and a changed entity registry (an entity
    // renamed or enabled) re-render as well.
    const prev = this._hass;
    const changed = !prev || anyEntityChanged(prev, hass, relevant)
      || prev.language !== hass.language || prev.entities !== hass.entities
      // v3.3: a theme or dark-mode switch re-renders (look, readable colours).
      || prev.themes !== hass.themes || prev.selectedTheme !== hass.selectedTheme;

    // Always update the hass reference — mission detection and apiClient need current data
    this._hass = hass;

    this.detectMissionEnd(hass);
    this.detectLateReport(hass);
    if (this.clean.runs.size) this.clean.advanceRuns();

    // Initial history load
    if (this.apiClient === null) {
      if (this.config.show_history !== false) {
        this.apiClient = new MissionApiClient(hass, this.config, this.activeRobot);
        this.loadHistory();
      }
    } else {
      this.apiClient.updateHass(hass);
    }

    this.maybeSubscribeMissionEvents();

    // v2.5.0: minimum versions (HA 2025.5, integration 4.2) — once per card.
    this.maybeCheckVersions();

    if (changed) this.requestUpdate();
  }

  /**
   * History reload at a mission's end. v3.1 (B3): first choice is the
   * integration's `event.*_mission_completed` (4.2.19): an ordinary state
   * every user can see change. The bus event `roomba_plus_mission_completed`
   * reaches admins only — Home Assistant lets other users subscribe to its
   * own event types alone — so up to 3.0.3 a card opened by a non-admin
   * never heard a mission end. Older integrations: the `mission_active`
   * on→off edge, else cleaning→docked.
   */
  private detectMissionEnd(hass: HomeAssistant): void {
    const completed = robot(hass, this.robotName).st('event', 'mission_completed');
    if (completed) {
      const now = completed.state;
      if (this.prevMissionCompleted !== null && now !== this.prevMissionCompleted && now !== 'unavailable' && now !== 'unknown') {
        this.loadHistory();
      }
      this.prevMissionCompleted = now;
      return;
    }
    const missionActiveId    = (robot(hass, this.robotName).id('binary_sensor', 'mission_active') ?? '');
    const missionActiveState = hass.states[missionActiveId]?.state ?? '';
    if (missionActiveState) {
      if (this.prevMissionActive === 'on' && missionActiveState === 'off') this.loadHistory();
      this.prevMissionActive = missionActiveState;
    } else {
      const vacState = hass.states[this.activeRobot]?.state ?? '';
      if (this.prevVacuumState === 'cleaning' && vacState === 'docked') this.loadHistory();
      this.prevVacuumState = vacState;
    }
  }

  /**
   * v3.4.1: iRobot's cloud files which rooms a mission cleaned, and how much
   * of each, minutes after its end — after the reload above. The vacuum's
   * attributes change when Roomba+ has it, so the history loads again then.
   * Not `roomba_plus_mission_reported` (Roomba+ 4.9): a bus event reaches
   * admins only.
   *
   * During a mission and while Home Assistant starts the attributes are
   * missing: that says nothing, so the last value stays. An empty report is
   * remembered but loads nothing, so the same rooms again after it count as
   * new.
   */
  private detectLateReport(hass: HomeAssistant): void {
    const attrs = hass.states[this.activeRobot]?.attributes;
    if (!attrs || !('last_cleaned_rooms' in attrs)) return;
    const rooms = attrs.last_cleaned_rooms;
    const now = JSON.stringify([rooms ?? null, attrs.room_coverage ?? null]);
    const changed = this.prevCleanedRooms !== null && now !== this.prevCleanedRooms;
    this.prevCleanedRooms = now;
    if (changed && Array.isArray(rooms) && rooms.length > 0) this.loadHistory();
  }

  /** v3.1 (B1): render once in the next microtask, however many state
   *  changes asked for it in this one. */
  requestUpdate(): void {
    if (this.updateQueued) return;
    this.updateQueued = true;
    queueMicrotask(() => {
      this.updateQueued = false;
      this.render();
    });
  }

  /** F3: Resolved list of robot entity IDs (entities[] takes precedence over entity). */
  private entityList(): string[] {
    return this.config.entities && this.config.entities.length > 0
      ? this.config.entities
      : [this.config.entity];
  }

  /** F3: Reset all per-robot state — called when switching active robot. */
  /** v3.7: the mark on a map whose text shows under it. */
  private mapTip: string | null = null;

  /** v3.7: the focus goes on to `selector` once what was tapped is drawn
   *  without it. Not for a finger: focus that is nowhere stays nowhere. */
  private focusAfterRender(...selectors: string[]): void {
    queueMicrotask(() => queueMicrotask(() => {
      for (const sel of selectors) {
        const el = this.root.querySelector<HTMLElement>(sel);
        if (el) { el.focus(); return; }
      }
    }));
  }

  /** An opened day closes; the focus goes back to it. */
  private closeDay(): void {
    const day = this.openDay;
    Object.assign(this, clickReducer('close-day', this as unknown as ClickState));
    this.render();
    if (day) this.root.querySelector<HTMLElement>(`[data-date="${day}"]`)?.focus();
  }

  private resetRobotState(): void {
    this.apiClient         = null;
    this.history.reset();
    this.clean.reset();
    this.plans.reset();
    this.openPopover       = null;
    this.legendShown       = false;
    this.healthDetailsExpanded = false;
    this.openMaintPopover  = null;
    this.activeTab          = null;   // re-pick default for the new robot's capability tier
    this.openDay           = null;
    this.dayMissions       = null;
    this.openDaySummary    = null;
    this.openExplain       = null;
    this.openReplay        = null;
    this.openMissionMap    = null;
    this.mapTip            = null;
    this.settingsPanelOpen = false;
    this.lifetimeExpanded  = false;
    this.historyTab        = 'calendar';      // F7: reset to default tab
    this.prevVacuumState   = '';
    this.prevMissionActive = '';
    this.prevMissionCompleted = null;
    this.prevCleanedRooms = null;
    this.alertsVisible     = false;
    this.lastAlert         = null;
    // v3.0.3 (C5) / v3.1: errors and running calls belong to the robot they
    // were for; `ops.clear()` (in clearAllTimers) drops them.
    this.clearAllTimers();
  }

  /**
   * v3.5 (G1): open with the view last chosen in this browser. With a
   * `robot_selector_helper` the helper says which robot — other cards on the
   * dashboard follow it, and this one agrees with them.
   */
  private restoreView(hass: HomeAssistant): void {
    if (this.viewRestored) return;
    this.viewRestored = true;
    const list = this.entityList();
    if (list.length < 2) return;
    const kept = rememberedView(list);
    const helper = this.config.robot_selector_helper;
    const said = helper ? hass.states[helper]?.state : undefined;
    const robotId = said && list.includes(said) ? said : kept !== HOUSEHOLD_VIEW ? kept : null;
    if (kept === HOUSEHOLD_VIEW && !robotId) this.viewMode = 'household';
    if (robotId && robotId !== this.activeRobot) {
      this.activeRobot = robotId;
      this.robotName = robotId.replace('vacuum.', '');
    }
  }

  /** v3.5: the user picked a robot or the household view. */
  private chooseView(view: string): void {
    rememberView(this.entityList(), view);
    if (view === HOUSEHOLD_VIEW) {
      this.viewMode = 'household';
    } else {
      this.viewMode = 'robot';
      void this.switchRobot(view);
    }
    this.requestUpdate();
  }

  /** v3.5 (V6): which row of the household summary is which robot. */
  private maybeLoadHouseholdEntries(): void {
    const key = this.entityList().join(',');
    if (this.householdEntriesFor === key) return;
    this.householdEntriesFor = key;
    this.householdEntries = new Map();
    this.householdEntriesKnown = false;
    void this.lookUpEntries(key, 3);
  }

  /** A lookup that failed is tried again, twice; until then that robot's sums
   *  stand under its own name below. What is known stays. */
  private async lookUpEntries(key: string, tries: number): Promise<void> {
    const missing = this.entityList().filter(id => !this.householdEntries.has(id));
    const found = await Promise.allSettled(missing.map(id => new MissionApiClient(this._hass, this.config, id).getEntryId()));
    if (this.householdEntriesFor !== key) return;
    found.forEach((f, i) => { if (f.status === 'fulfilled' && f.value) this.householdEntries.set(missing[i], f.value); });
    this.householdEntriesKnown = true;
    this.requestUpdate();
    if (tries > 1 && this.householdEntries.size < this.entityList().length) {
      this.entriesTimer = setTimeout(() => void this.lookUpEntries(key, tries - 1), 30000);
    }
  }

  /** v3.5 (I37): Roomba+ before 4.9.1b6 — not while its version is unknown. */
  private primeSkipByCommand(): boolean {
    return compareVersions(this.integrationVersion, PRIME_SKIP_BUTTON_FROM) === -1;
  }

  /** v3.5: hold the button of what was just sent, unless it was refused. */
  private holdSent(op: 'skip' | 'retry', robotId: string, ms: number): void {
    if (this.ops.error()?.key === `${op}-room` || this.ops.error()?.key === `${op}-rooms`) return;
    this.sentUntil.set(`${op}:${robotId}`, Date.now() + ms);
    this.requestUpdate();
    setTimeout(() => this.requestUpdate(), ms + 50);
  }
  private justSent(op: 'skip' | 'retry'): boolean { return Date.now() < (this.sentUntil.get(`${op}:${this.activeRobot}`) ?? 0); }

  private disarmSkip(): void {
    if (this.skipArmTimer !== null) { clearTimeout(this.skipArmTimer); this.skipArmTimer = null; }
    this.skipArmed = null;
  }

  /** F3: Switch active robot, reset state, trigger history reload, write helper. */
  private async switchRobot(entityId: string): Promise<void> {
    if (entityId === this.activeRobot) return;
    this.activeRobot = entityId;
    this.robotName   = entityId.replace('vacuum.', '');
    this.resetRobotState();
    if (this.config.show_history !== false && this._hass) {
      this.apiClient = new MissionApiClient(this._hass, this.config, entityId);
      this.loadHistory();
    }
    this.requestUpdate();

    // F3b: write robot_selector_helper so conditional xiaomi cards can follow
    const helper = this.config.robot_selector_helper;
    if (helper && this._hass.states[helper]) {
      const domain  = helper.split('.')[0];
      const service = domain === 'input_select' ? 'select_option' : 'set_value';
      const data    = domain === 'input_select'
        ? { entity_id: helper, option: entityId }
        : { entity_id: helper, value: entityId };
      try {
        await callService(this._hass, domain, service, data);
      } catch (err) {
        // Non-fatal — helper write failure must never break robot switching.
        console.warn('roomba-plus-card: robot_selector_helper write failed', err);
      }
    }
  }

  /** v2.5.0: compare HA and integration with the card's minimums once; a
   *  notice appears at the top of the card only when something is below. */
  private maybeCheckVersions(): void {
    if (this.versionCheckStarted || !this._hass || typeof this._hass.callWS !== 'function') return;
    this.versionCheckStarted = true;
    const haVersion = this._hass.config?.version;
    fetchIntegrationVersion(this._hass).then(integrationVersion => {
      this.integrationVersion = integrationVersion;
      const problems = checkMinimums(haVersion, integrationVersion);
      if (problems.length > 0) this.versionProblems = problems;
      // v3.3: what depends on the version (mixed Prime runs, Later for a
      // check) shows now, not only at the next state change.
      this.requestUpdate();
    }).catch(() => { /* no version, no notice */ });
  }

  /**
   * v2.1.0 A5 — the bus event `roomba_plus_mission_completed`, for
   * integrations without `event.*_mission_completed` (< 4.2.19). Admins
   * only (see detectMissionEnd). Filtered by this robot's config entry.
   */
  private maybeSubscribeMissionEvents(): void {
    const conn = this._hass?.connection;
    if (!conn || !this.apiClient || !this.isConnected) return;
    if (robot(this._hass, this.robotName).st('event', 'mission_completed')) return;
    this.subs.add('mission_completed', () => conn.subscribeMessage<{ data?: { entry_id?: string } }>(
      (msg) => { void this.onMissionCompletedEvent(msg?.data?.entry_id); },
      { type: 'subscribe_events', event_type: 'roomba_plus_mission_completed' },
    ));
  }

  /** Handle a roomba_plus_mission_completed event; reload only when it belongs
   *  to the robot this card is currently showing. */
  private async onMissionCompletedEvent(entryId?: string): Promise<void> {
    if (!this.apiClient) return;
    let myEntryId: string | null = null;
    try {
      myEntryId = await this.apiClient.getEntryId();
    } catch {
      myEntryId = null;
    }
    if (shouldReloadForEvent(myEntryId, entryId)) this.loadHistory();
  }

  /** Load (or reload) the history of the robot shown. */
  loadHistory(): Promise<void> {
    if (!this.apiClient) return Promise.resolve();
    return this.history.load(this.apiClient, {
      days: this.config.history_days ?? 28,
      household: (this.config.entities?.length ?? 0) >= 2,
      timeZone: this._hass?.config?.time_zone,
    });
  }

  render(): void {
    if (!this.config) return;
    const lang = resolveLang(this._hass?.language ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'));
    if (this.configError) {
      litRender(html`<ha-card class="rpc-card"><div class="rpc-config-error" role="alert">${t(lang, 'card.configNoRobot')}</div></ha-card>`, this.mount);
      return;
    }
    if (!this._hass) {
      litRender(html`<ha-card class="rpc-card"><div class="rpc-loading">${t(lang, 'card.loading')}</div></ha-card>`, this.mount);
      return;
    }
    const hs = this.history.state;
    const caps     = detectCapabilities(this._hass, this.robotName, this.config, hs.firstRecord, hs.firstSummary);
    const isMetric = isMetricSystem(this._hass);

    // Today's mission count for the context line (HA's day, not UTC).
    const todayIso = localDateKey(new Date().toISOString(), this._hass.config?.time_zone);
    const todaySummary = hs.missionData?.find(d => d.date === todayIso) ?? null;
    const todayMissionCount = todaySummary?.total ?? null;

    // v2.0: pick the default tab on first render / after a robot switch reset it to null.
    const tabs = availableTabs(this.config, caps, lang, planTabFor(this._hass, this.robotName));
    const tabIds = tabs.map(tb => tb.id);
    if (this.activeTab === null) {
      this.activeTab = defaultTab(this.config, caps, tabIds);
      this.tabCollapsed = startsCollapsed(this.config);
    }
    if (!tabIds.includes(this.activeTab!)) {
      this.activeTab = defaultTab(this.config, caps, tabIds);
    }

    // Alerts live in the Care tab, debounced by 100 ms so they do not flap.
    const freshAlert = renderAlertZone(this._hass, this.config, caps, this.robotName);
    let alertZone = freshAlert;
    if (freshAlert) {
      if (this.alertCollapseTimer !== null) { clearTimeout(this.alertCollapseTimer); this.alertCollapseTimer = null; }
      this.alertsVisible = true;
      this.lastAlert = freshAlert;
    } else if (this.alertsVisible) {
      if (this.alertCollapseTimer === null) {
        this.alertCollapseTimer = setTimeout(() => {
          this.alertsVisible      = false;
          this.alertCollapseTimer = null;
          this.requestUpdate();
        }, 100);
      }
      alertZone = this.lastAlert; // keep showing during debounce window
    }

    // The chip and the Care tab's badge agree: the badge also fires on
    // conditions that are no alert (a low health score, rooms overdue).
    const segs = this.clean.segs();
    // v3.3 (M1): what Care has to do — the integration's due entries and an
    // obstacle review waiting — plus the notes at its top.
    const maintItems = maintenanceItems(this._hass, this.robotName);
    // Only what the tab shows counts: its notes (`show_alerts`) and the rest
    // of it (`show_health`).
    const withNotes = this.config.show_alerts !== false;
    const withCare  = this.config.show_health !== false;
    const todo = withCare ? todoItems(maintItems) : [];
    // Review F3: a full or missing bin and a robot error are one thing to
    // do — the integration lists them as a check too; the note does not
    // count a second time.
    const careNotes = visibleNotes(this._hass, this.config, caps, this.robotName)
      .filter(a => !(a.about === 'bin' && todo.some(i => i.part === 'bin'))
        && !(a.about === 'error' && todo.some(i => i.error !== null))).length;
    const careTodo = withCare ? careAttentionCount(this._hass, this.robotName, maintItems, Date.now(), withNotes) : 0;
    const careBadge = careNotes + careTodo > 0 || (withCare && healthTabHasBadge(this._hass, caps, this.robotName, withNotes));
    const attentionCount = Math.max(careNotes + careTodo, careBadge ? 1 : 0);
    // v3.2: the selection as the map shows it — name → number in the run.
    const mapOrder = new Map<string, number>();
    for (const p of pickedList(this.clean.draft, segs.segments)) if (p.segment && p.n !== null) mapOrder.set(p.segment.name, p.n);

    const badges = {
      health: careBadge,
    };
    // v3.0 A5: a wide card shows the map in its own column.
    const twoCol   = this.wide && this.viewMode !== 'household' && tabs.some(tb => tb.id === 'map');
    const barTabs  = twoCol ? tabs.filter(tb => tb.id !== 'map') : tabs;
    const panelTab: TabId | null = twoCol && this.activeTab === 'map' ? (barTabs[0]?.id ?? null) : this.activeTab;
    this.shownTab = panelTab;
    const tabBar = renderTabBar(barTabs, this.tabCollapsed ? null : panelTab, badges, lang);

    // The bar with the rooms picked stands under a map that shows.
    const mapShown = twoCol || (panelTab === 'map' && !this.tabCollapsed);
    const headerProps = {
      hass: this._hass, config: this.config, caps,
      robotName: this.robotName,
      todayMissionCount,
      missionData: hs.missionData,
      canChoose: segs.segments.length > 0 || favoriteList(this._hass, this.robotName).length > 0,
      activeRobot: this.activeRobot,
      ops: this.ops,
      attentionCount,
      sentRun: this.clean.runs.get(this.activeRobot)?.names ?? null,
      skipArmed: this.skipArmed,
      skipByCommand: this.primeSkipByCommand(),
      skipRoomCertain: (compareVersions(this.integrationVersion, SKIP_ROOM_CERTAIN_FROM) ?? -1) >= 0,
      skipLocked: this.justSent('skip'),
      picking: mapOrder.size > 0 && mapShown && caps.hasRoomsMap,
    };
    const headerNow = headerModel(headerProps);
    const header = renderHeader(headerProps, headerNow);

    const err = this.ops.error();
    const tabCtx: TabContentContext = {
      hass: this._hass, config: this.config, caps, robotName: this.robotName, isMetric,
      missionData: hs.missionData, historyLoading: hs.loading,
      historyError: hs.error === null ? null : t(lang, hs.error === 'not_available' ? 'card.historyNotAvailable' : 'card.historyUnavailable'),
      historyCanRetry: hs.error === 'unavailable',
      retryRooms: panelTab === 'history' ? this.retryRooms(lang) : null,
      openDay: this.openDay, dayMissions: this.dayMissions, openDaySummary: this.openDaySummary,
      openExplain: this.openExplain, openReplay: this.openReplay, openMissionMap: this.openMissionMap,
      lifetimeExpanded: this.lifetimeExpanded, historyTab: this.historyTab, hazards: hs.hazards,
      mapOrder, hiddenMapLayers: this.hiddenMapLayers, mapWidthPx: this.mapWidthPx, zoomOf: map => this.zoomOf(map),
      mapTip: this.mapTip, nextInHeader: headerNow.nextShown,
      openPopover: this.openPopover,
      resetting: this.resettingKey && this.ops.pending(`reset:${this.resettingKey}`) ? this.resettingKey : null,
      resetError: err && err.key.startsWith('reset:') ? err.key.slice('reset:'.length) : null,
      confirmPending: this.confirmPending,
      legendShown: this.legendShown, healthDetailsExpanded: this.healthDetailsExpanded,
      openMaintPopover: this.openMaintPopover, navDetailsExpanded: this.navDetailsExpanded,
      settingsPanelOpen: this.settingsPanelOpen,
      plan: {
        set: this.plans.set, loading: this.plans.loading, error: this.plans.error,
        robotLabel: String(this._hass.states[this.activeRobot]?.attributes?.friendly_name ?? ''),
        pending: (k: string) => this.ops.pending(k),
        slow: (k: string) => this.ops.slow(k),
        quietDraft: this.plans.quietDraft,
        draft: this.plans.draft, deleteArmed: this.plans.deleteArmed, note: this.plans.note,
        severalPrime: panelTab === 'plan' && this.plans.severalPrime(),
        ...(panelTab === 'plan' && this.plans.draft ? (() => {
          const o = planRoomOptions(this._hass, this.robotName);
          return { planRooms: o.options, mapCount: o.mapCount,
            wetnessLevels: cleanOptionsRole(this._hass, this.robotName).run.wetnessLevels };
        })() : {}),
        writeError: err && err.key.startsWith('plan:') ? err.message : null,
      },
      care: {
        items: maintItems, armed: this.maintArmed, laterOpen: this.maintLaterOpen,
        checkSnooze: (compareVersions(this.integrationVersion, CHECK_SNOOZE_FROM) ?? -1) >= 0,
        pending: (k: string) => this.ops.pending(k),
      },
      diagnostics: panelTab === 'settings' && !this.tabCollapsed
        ? renderDiagnostics(this.diagOpen ? diagnosticsData(this._hass, this.robotName, this.integrationVersion, apiVersionSeen()) : null,
            this.diagOpen, this.diagCopied, lang)
        : nothing,
      alertZone,
    };
    if (panelTab === 'plan' && !this.tabCollapsed) this.plans.maybeLoad();
    const tabPanel = this.tabCollapsed || panelTab === null ? nothing : html`
      <div class="rpc-tab-panel" id=${TAB_PANEL_ID} role="tabpanel" aria-labelledby=${tabButtonId(panelTab)}>
        ${renderTabContent(panelTab, tabCtx)}
      </div>`;
    const mapColumn = twoCol ? renderTabContent('map', { ...tabCtx, mapColumn: true }) : nothing;

    // v3.0.3 (C7): the household summary is built for its view only.
    let body: TemplateResult;
    if (this.viewMode === 'household') {
      this.maybeLoadHouseholdEntries();
      body = html`
        ${this.robotBarShown() ? nothing : html`<button class="rpc-household-back" data-household-back>${icon('mdi:arrow-left', '←')}<span>${t(lang, 'card.back')}</span></button>`}
        ${renderHouseholdZone({ hass: this._hass, config: this.config, data: hs.household, loading: hs.loading, isMetric,
          entries: this.householdEntries, entriesKnown: this.householdEntriesKnown })}`;
    } else {
      const main = html`${header}${tabBar}${tabPanel}`;
      body = twoCol
        ? html`<div class="rpc-two-col"><div class="rpc-col-map">${mapColumn}</div><div class="rpc-col-main">${main}</div></div>`
        : main;
    }

    applyPrimarySurface(this, this.mount);
    // v3.3: Bubble Card's or Mushroom's look, by option or by the theme.
    const look = resolveLook(this.config?.look, typeof getComputedStyle === 'function' ? getComputedStyle(this) : null);
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
    const refocus = focusKey(this.root.activeElement);
    litRender(html`
      <ha-card class="rpc-card">
        ${this.renderRobotSelectorBar(lang)}
        ${renderVersionNotice(this.versionProblems, lang)}
        ${body}
      </ha-card>
      ${this.clean.isOpen ? html`<dialog class="rpc-clean-dialog" aria-labelledby="rpc-clean-title"
          @close=${() => this.clean.close(true)}>${renderCleanDialog(this.clean.props(caps, segs, lang))}</dialog>` : nothing}
    `, this.mount);
    this.clean.sync();
    this.measureMap();
    this.syncZoom();
    // v3.1 (U30): the header and the tab bar keep their elements across
    // renders. The zones still built as strings are replaced when their
    // markup changes; the control that had focus there gets it back.
    // v3.7: also where a list moved up and another entry has its element now.
    if (refocus && !this.root.activeElement?.matches(refocus)) {
      this.root.querySelector<HTMLElement>(refocus)?.focus();
    }
  }

  private robotBarShown(): boolean {
    const n = this.entityList().length;
    return n >= 2 && n <= 4;
  }

  /** F3: Renders the robot selector dropdown bar when entities[] has 2+ entries.
   *  v2.0: also offers a "All robots" option that switches the
   *  whole card into the combined household view (renderRobotSelectorBar
   *  itself stays visible in that mode so the user can switch back). */
  private renderRobotSelectorBar(lang: string): TemplateResult | typeof nothing {
    const list = this.entityList();
    if (list.length < 2) return nothing;
    const name = (id: string) => String(this._hass.states[id]?.attributes?.['friendly_name'] ?? id);
    // v3.5 (V6): up to four robots side by side — one tap instead of two,
    // and every name in sight.
    if (this.robotBarShown()) {
      const pick = (view: string, label: string, on: boolean) => html`<button class="rpc-robot-pick${on ? ' active' : ''}" data-robot-pick=${view} aria-pressed=${on ? 'true' : 'false'}>${label}</button>`;
      return html`
        <div class="rpc-robot-bar" role="group" aria-label=${t(lang, 'card.robotSelectLabel')}>
          ${list.map(id => pick(id, name(id), this.viewMode === 'robot' && id === this.activeRobot))}
          ${pick(HOUSEHOLD_VIEW, t(lang, 'card.allRobots'), this.viewMode === 'household')}
        </div>`;
    }
    // v3.1 (U32): the select has a name.
    return html`
      <div class="rpc-robot-selector">
        <label class="rpc-visually-hidden" for="rpc-robot-select">${t(lang, 'card.robotSelectLabel')}</label>
        <select class="rpc-robot-select" id="rpc-robot-select" data-robot-select>
          <optgroup label=${t(lang, 'card.myRobots')}>
            ${list.map(id => html`<option value=${id} ?selected=${this.viewMode === 'robot' && id === this.activeRobot}>${name(id)}</option>`)}
          </optgroup>
          <optgroup label=${t(lang, 'card.viewLabel')}>
            <option value=${HOUSEHOLD_VIEW} ?selected=${this.viewMode === 'household'}>${t(lang, 'card.allRobots')}</option>
          </optgroup>
        </select>
      </div>`;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // B3 (v2.1.0) — Delegated event handling.
  //
  // Three listeners on this.root (registered once in connectedCallback) replace
  // the former ~22 per-element listener groups that were re-attached on every
  // render. resolveClick()/resolveKeydownTarget() (pure, unit-tested in
  // tests/delegation.test.ts) map a clicked element to an action key; the
  // switch below carries the original handler bodies verbatim.
  //
  // Outside-click closing is handled separately by handleOutsideClick on
  // document, which uses composedPath().includes(this) — it does not depend on
  // propagation being stopped, so the per-handler stopPropagation calls are no
  // longer needed. One stopPropagation at the top guards against nested
  // re-dispatch within the shadow root.
  // ─────────────────────────────────────────────────────────────────────────

  /** A double click is one tap, not a question and its answer. */
  private sameTap(): boolean { return Date.now() - this.armedAt < 500; }

  private readonly handleDelegatedClick = (e: Event): void => {
    const target = e.target as Element | null;
    const hit = resolveClick(target);
    if (!hit) return;
    e.stopPropagation();
    // The second click of a double click on Start: the dialog is gone, and it
    // would press what lay under it, such as "Start full clean". Not for a
    // key or a screen reader (detail 0).
    const { detail, clientX: x, clientY: y } = e as MouseEvent;
    const t0 = Date.now();
    if (detail > 0 && t0 - this.clean.closedAt < 500) return;
    // The same for anything else that changed under the pointer: where
    // "Cancel" of a waiting start was, "Start full clean" is now.
    if (detail > 0) {
      const id = focusKey(hit.el) ?? hit.key;
      const last = this.lastClick;
      if (last && t0 - last.t < 500 && last.id !== id && Math.hypot(x - last.x, y - last.y) < 10) return;
      this.lastClick = { t: t0, x, y, id };
    }
    this.dispatchClick(hit.key, hit.el);
  };
  /** The last click that counted: when, where and on which control. */
  private lastClick: { t: number; x: number; y: number; id: string } | null = null;

  private readonly handleInput = (e: Event): void => this.plans.input(e.target as Element | null);

  private readonly handleDelegatedChange = (e: Event): void => {
    if (this.plans.change(e.target as Element | null)) { e.stopPropagation(); return; }
    // v3.2 (U16): a select entity's menu (floor, carpet boost, passes).
    const sel = (e.target as Element | null)?.closest('[data-select-entity]') as HTMLSelectElement | null;
    if (sel) {
      e.stopPropagation();
      const entityId = sel.dataset.selectEntity!;
      const before = sel.dataset.current ?? '';
      const option = sel.value;
      if (option === before) return;
      void this.runService(`select:${entityId}`, 'select', 'select_option', { entity_id: entityId, option }).then(() => {
        // Refused: back to the robot's value (the markup did not change, so
        // a render would not reset it).
        if (this.ops.error()?.key === `select:${entityId}`) sel.value = before;
      });
      return;
    }
    const el = (e.target as Element | null)?.closest('[data-robot-select]') as HTMLSelectElement | null;
    if (!el) return;
    e.stopPropagation();
    this.chooseView(el.value);
  };

  private readonly handleDelegatedKeydown = (e: Event): void => {
    const ke = e as KeyboardEvent;
    // v3.3: Esc closes the clean dialog (natively) — and only the dialog. A
    // Bubble Card pop-up around the card closes on any Escape that reaches
    // window; without this it closed together with the dialog.
    if (ke.key === 'Escape' && this.clean.isOpen) e.stopPropagation();
    if (ke.key === 'Escape' && !this.clean.isOpen && this.plans.escape(e.target as Element | null)) { e.stopPropagation(); return; }
    // v3.7: Esc closes an opened day, from the day itself or its details.
    if (ke.key === 'Escape' && !this.clean.isOpen && this.openDay
      && (e.target as Element | null)?.closest?.(`.rpc-day-popover, [data-date="${this.openDay}"]`)) {
      e.stopPropagation();
      this.closeDay();
      return;
    }
    // v3.2 (X2): in the clean dialog's order list, the arrow keys move the
    // focused room one place earlier or later; focus stays on it.
    const chip = (e.target as Element | null)?.closest?.('[data-clean-focus]') as HTMLElement | null;
    if (chip && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ke.key)) {
      e.preventDefault();
      const key = chip.dataset.cleanFocus!;
      const dir = ke.key === 'ArrowLeft' || ke.key === 'ArrowUp' ? -1 : 1;
      this.clean.move(key, dir);
      return;
    }
    // v3.6: the arrow keys move a zoomed map, from one of its rooms or its
    // zoom buttons.
    const at = (e.target as Element | null)?.closest?.('[data-map-frame], [data-zoom-map]') as HTMLElement | null;
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[ke.key];
    // With a modifier they are the browser's (Alt + ←: back).
    if (at && step && !ke.altKey && !ke.ctrlKey && !ke.metaKey) {
      const map = (at.dataset.mapFrame ?? at.dataset.zoomMap)!, view = this.zoomOf(map);
      if (view.z <= 1) return;
      e.preventDefault();
      this.setZoom(map, panBy(view, step[0] * PAN_STEP, step[1] * PAN_STEP), true);
      return;
    }
    // v3.1 (U31): WAI-ARIA tabs — arrows, Home and End move and select.
    const tabEl = (e.target as Element | null)?.closest?.('[role="tab"][data-tab]') as HTMLElement | null;
    if (tabEl && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ke.key)) {
      const ids = [...this.root.querySelectorAll<HTMLElement>('[role="tab"][data-tab]')].map(b => b.dataset.tab as TabId);
      const next = tabKeyTarget(ids, tabEl.dataset.tab as TabId, ke.key);
      if (next) {
        e.preventDefault();
        this.activeTab = next;
        this.tabCollapsed = false;
        this.render();
        this.root.getElementById(tabButtonId(next))?.focus();
      }
      return;
    }
    // v3.1 (U31): calendar days — arrows move a day or a week, Home/End
    // to the first/last day; one day stays in the Tab order.
    const day = (e.target as Element | null)?.closest?.('[role="gridcell"][data-date]') as HTMLElement | null;
    if (day && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ke.key)) {
      const all = [...this.root.querySelectorAll<HTMLElement>('[role="gridcell"][data-date]')];
      const i = all.indexOf(day);
      const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      const j = ke.key === 'Home' ? 0 : ke.key === 'End' ? all.length - 1 : i + step[ke.key];
      const next = all[j];
      if (next) {
        e.preventDefault();
        day.setAttribute('tabindex', '-1');
        next.setAttribute('tabindex', '0');
        next.focus();
      }
      return;
    }
    if (ke.key !== 'Enter' && ke.key !== ' ') return;
    const hit = resolveKeydownTarget(e.target as Element | null);
    // A key held down is one press. The browser clicks a button again for
    // each repeat of Enter, which answered "Really delete?" by itself.
    if (ke.repeat && (hit || (ke.key === 'Enter' && (e.target as Element | null)?.closest?.('button')))) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    this.dispatchClick(hit.key, hit.el);
  };

  /** Run the action body for a resolved click/keydown target. */
  private dispatchClick(key: ClickActionKey, el: Element): void {
    const ds = (el as HTMLElement).dataset;

    // R2: pure UI-state cases go through the tested reducer; the shell computes
    // the two impure inputs (wear-legend presence, day summary/missions) and
    // applies the returned patch, then renders once.
    if (key === 'close-day') { this.closeDay(); return; }
    if (isPureClickKey(key)) {
      const payload: ClickPayload = {
        tab: ds.tab,
        shownTab: key === 'tab' ? this.shownTab : undefined,
        bar: ds.bar,
        maint: ds.maint,
        historyTab: ds.historyTab as 'calendar' | 'coverage' | undefined,
      };
      if (key === 'heatmap-cell') {
        const date = (el as HTMLElement).getAttribute('data-date')!;
        payload.date = date;
        if (this.openDay !== date) {
          payload.daySummaryForDate = this.history.state.missionData?.find(d => d.date === date) ?? null;
          payload.dayMissionsForDate = this.buildDayMissions(date);
        }
      }
      const patch = clickReducer(key, this as unknown as ClickState, payload);
      Object.assign(this, patch);
      if (key === 'household-back') rememberView(this.entityList(), this.activeRobot);
      this.render();
      // 'bar' legend-shown is decided AFTER render, against the freshly-drawn
      // DOM — the legend element only exists once the popover is open. Matches
      // the original dispatchClick timing (render → then query → then flip).
      if (key === 'bar' && !this.legendShown && this.root.querySelector('[data-wear-legend]')) {
        this.legendShown = true;
      }
      return;
    }

    if (this.plans.click(key, ds) || this.clean.click(key, ds, el)) return;

    // Effectful cases — service calls / async — stay imperative.
    switch (key) {
      case 'action':
        this.handleAction(ds.action!);
        return;

      case 'pick-robot':
        this.chooseView((ds.robotPick ?? ds.householdRobot)!);
        // The row that had the focus is gone: on to the robot's own button
        // or the menu, for whoever came by keyboard.
        if (ds.householdRobot) queueMicrotask(() => this.root.querySelector<HTMLElement>('.rpc-robot-pick.active, [data-robot-select]')?.focus());
        return;

      case 'history-retry':
        void this.loadHistory();
        return;

      case 'skip-room': {
        // v3.5 (S1, E3): a skipped room cannot be taken back, so the first
        // tap arms. The room is part of it: the robot may have moved on
        // between the taps, and then the new room is asked about.
        const room = ds.skipRoom!, id = this.activeRobot;
        if (this.justSent('skip')) return;
        if (this.skipArmed !== room) {
          this.disarmSkip();
          this.skipArmed = room;
          this.armedAt = Date.now();
          this.skipArmTimer = setTimeout(() => { this.disarmSkip(); this.requestUpdate(); }, 5000);
          this.requestUpdate();
          return;
        }
        if (this.sameTap()) return;
        this.disarmSkip();
        const R = robot(this._hass, this.robotName);
        // How, the header worked out with the room it shows (`skip.by`).
        const button = R.id('button', 'skip_room');
        const sent = ds.skipBy === 'button'
          ? (button ? this.runService('skip-room', 'button', 'press', { entity_id: button }) : null)
          : this.runService('skip-room', 'vacuum', 'send_command', ds.skipBy === 'name'
            ? { entity_id: id, command: 'skip', params: { room } } : { entity_id: id, command: 'skip' });
        // 20 s: how long the robot may take until it reports the next room.
        void sent?.then(() => this.holdSent('skip', id, 20000));
        return;
      }

      case 'retry-rooms':
        // Held: the robot still says "docked" for some seconds after the
        // start, and a second tap would send the rooms again.
        if (this.justSent('retry')) return;
        { const id = this.activeRobot;
          void this.runService('retry-rooms', 'roomba_plus', 'retry_missed_rooms', { entity_id: id, mission_id: ds.retryRooms! }).then(() => this.holdSent('retry', id, 15000)); }
        return;


      case 'attention':
        // v3.1 (U1, U21): the header's "⚠ n" opens the Care tab; v3.3 (M1):
        // at its "To do".
        this.viewMode = 'robot';
        this.activeTab = 'health';
        this.tabCollapsed = false;
        this.requestUpdate();
        // The render is queued first; this runs after it.
        queueMicrotask(() => this.root.getElementById?.('rpc-care-todo')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
        return;

      case 'maint-done': {
        // v3.3 (D2): the first tap arms, the second sends — maintenance_done
        // resets counters (on Prime in the iRobot cloud too) and cannot be
        // undone.
        const id = ds.maintDone!;
        const act = ds.maintAction === 'replace' ? 'replace' : 'clean';
        if (this.maintArmed === id && this.sameTap()) return;
        if (this.maintArmTimer !== null) { clearTimeout(this.maintArmTimer); this.maintArmTimer = null; }
        if (this.maintArmed !== id) {
          this.armedAt = Date.now();
          this.maintArmed = id;
          this.maintArmTimer = setTimeout(() => { this.maintArmed = null; this.maintArmTimer = null; this.requestUpdate(); }, 5000);
          this.requestUpdate();
          return;
        }
        this.maintArmed = null;
        // The button goes with the entry; the entry's own line stays.
        this.focusAfterRender(maintItemSelector(id));
        void this.runService(doneKey(id), 'roomba_plus', 'maintenance_done', { entity_id: this.activeRobot, item: id, action: act });
        return;
      }

      case 'maint-later': {
        // v3.3 (D3, review F10): "Later" opens 1 day / 1 week; a second tap closes.
        const id = ds.maintLater!;
        this.maintLaterOpen = this.maintLaterOpen === id ? null : id;
        this.requestUpdate();
        return;
      }

      case 'maint-snooze': {
        const item = ds.maintSnooze!;
        const days = parseInt(ds.days ?? '', 10);
        this.maintLaterOpen = null;
        this.requestUpdate();
        this.focusAfterRender(maintItemSelector(item));
        if (days > 0) void this.runService(snoozeKey(item), 'roomba_plus', 'maintenance_snooze', { entity_id: this.activeRobot, item, days });
        return;
      }

      case 'room':
      case 'room-overlay': {
        // v3.2 (R1, X2): a room tapped on the map joins the run with its
        // number, the same selection the dialog shows.
        const name = ds.room ?? ds.roomPoly ?? ds.roomLabel;
        if (name) this.clean.toggleNamed(name);
        return;
      }


      case 'reset': {
        const key     = ds.reset!;
        const service = ds.service!;
        // v3.0.3 (C18): starting a whole-home clean from the Care tab takes
        // two taps. The first only arms it for 5 s.
        if (key === 'auto-clean-dirty' && this.confirmPending !== key) {
          this.confirmPending = key;
          this.armedAt = Date.now();
          if (this.confirmTimer !== null) clearTimeout(this.confirmTimer);
          this.confirmTimer = setTimeout(() => {
            this.confirmPending = null; this.confirmTimer = null; this.requestUpdate();
          }, 5000);
          this.requestUpdate();
          return;
        }
        if (key === 'auto-clean-dirty' && this.sameTap()) return;
        if (this.confirmTimer !== null) { clearTimeout(this.confirmTimer); this.confirmTimer = null; }
        this.confirmPending = null;
        this.resettingKey = key;
        const entity = this.activeRobot, dialogNo = this.clean.opening;
        void this.ops.run(`reset:${key}`, () => callService(this._hass, 'roomba_plus', service, { entity_id: entity }), {
          describeError: e => describeServiceError(this._hass, e),
        }).then(() => {
          // Only the popover this reset lives in closes (bug-hunt round 1);
          // `ops` keeps it open on failure, with the reason.
          const ok = this.ops.error()?.key !== `reset:${key}`;
          if (this.openPopover === key && ok) { this.openPopover = null; this.requestUpdate(); }
          // v3.2: a suggestion started from the clean dialog closes it.
          if (service === 'clean_overdue_rooms' || service === 'auto_clean_dirty_rooms') this.clean.closeIfOk(`reset:${key}`, dialogNo);
        });
        return;
      }

      case 'hold-action': {
        // v3.4: the Plan tab's schedule switch. A pause the presence
        // automation set is explained there and not switchable.
        const switchId = (robot(this._hass, this.robotName).id('switch', 'schedule_hold') ?? '');
        const isOn     = this._hass.states[switchId]?.state === 'on';
        this.runService('hold', 'switch', isOn ? 'turn_off' : 'turn_on', { entity_id: switchId });
        return;
      }

      case 'switch-entity': {
        const entityId = ds.switchEntity!;
        const isOn     = this._hass.states[entityId]?.state === 'on';
        this.runService(`switch:${entityId}`, 'switch', isOn ? 'turn_off' : 'turn_on', { entity_id: entityId });
        return;
      }

      case 'fav-id': {
        // v3.0 B4: favourites from the vacuum's `favorites` attribute, both
        // generations, started through the integration's service.
        const dialogNo = this.clean.opening;
        void this.runService('favorite', 'roomba_plus', 'run_favorite', { entity_id: this.activeRobot, favorite_id: ds.favId! })
          .then(() => this.clean.closeIfOk('favorite', dialogNo));
        return;
      }

      case 'diag-toggle':
        this.diagOpen = !this.diagOpen;
        this.diagCopied = false;
        this.requestUpdate();
        // v3.3 (M7): the REST API version comes with any answer; before the
        // first one (History not opened yet) ask for one day of summary.
        if (this.diagOpen && apiVersionSeen() === undefined && this._hass && this.config) {
          // Also with show_history: false, where the card keeps no client.
          const client = this.apiClient ?? new MissionApiClient(this._hass, this.config, this.activeRobot);
          client.fetchSummary(1).catch(() => undefined).finally(() => this.requestUpdate());
        }
        return;


      case 'diag-copy': {
        // v3.0 A4: Markdown for an issue. Clipboard needs a secure context
        // (https or localhost); without it the text is selected in a dialog
        // so it can be copied by hand.
        const md = diagnosticsMarkdown(diagnosticsData(this._hass, this.robotName, this.integrationVersion, apiVersionSeen()));
        const done = () => { this.diagCopied = true; this.requestUpdate(); };
        const clip = (navigator as Navigator | undefined)?.clipboard;
        if (clip?.writeText) clip.writeText(md).then(done, () => window.prompt('', md));
        else window.prompt('', md);
        return;
      }

      case 'map-layer': {
        // v3.0 C: switch a Map tab layer on/off; v3.2 (X9): kept per robot.
        const layer = ds.mapLayer as MapLayer;
        const hidden = this.hiddenMapLayers;
        if (hidden.has(layer)) hidden.delete(layer);
        else hidden.add(layer);
        setHiddenLayers(this.activeRobot, [...hidden]);
        this.requestUpdate();
        return;
      }

      case 'map-tip':
        this.mapTip = this.mapTip === ds.mapTip ? null : ds.mapTip!;
        this.requestUpdate();
        return;

      case 'map-zoom': {
        // v3.6: the buttons go by the middle of the excerpt.
        if (el.getAttribute('aria-disabled') === 'true') return;
        const map = ds.zoomMap!, view = this.zoomOf(map);
        this.setZoom(map, ds.mapZoom === 'reset' ? { ...WHOLE_MAP } : zoomBy(view, ds.mapZoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP), true);
        // "Whole map" goes with the zoom: the focus moves on to "+".
        if (ds.mapZoom === 'reset') queueMicrotask(() => this.zoomButton(map)?.focus());
        return;
      }

      case 'press-entity':
        // v3.0: station actions (Prime empty bin / wash pad) — button.press.
        this.runService(`press:${ds.pressEntity}`, 'button', 'press', { entity_id: ds.pressEntity! });
        return;

      case 'fav-entity': {
        // A3 (v2.1.0): favourite routines — stateless button.press.
        const dialogNo = this.clean.opening;
        void this.runService(`press:${ds.favEntity}`, 'button', 'press', { entity_id: ds.favEntity! })
          .then(() => this.clean.closeIfOk(`press:${ds.favEntity}`, dialogNo));
        return;
      }

      // Why?, Route and Map: a second tap closes; an answer that comes after
      // another mission was tapped or the day closed is dropped. The panel
      // opens where it was tapped — the last run and a day can show the same
      // mission.
      case 'replay': {
        const nMssn = parseInt(ds.replay!, 10);
        const at = placeOf(ds.place);
        if (this.openReplay?.nMssn === nMssn && this.openReplay.at === at) { this.openReplay = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openReplay, p => { this.openReplay = p; }, { nMssn, data: null, at },
          c => c.fetchPath(nMssn).then(data => data === null ? { error: true } : { data }), { error: true });
        return;
      }

      case 'map': {
        // 'absent' (404) is a calm answer ("no coverage map for this
        // mission"), not a failure.
        const recordId = ds.map!;
        const at = placeOf(ds.place);
        if (this.openMissionMap?.recordId === recordId && this.openMissionMap.at === at) { this.openMissionMap = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openMissionMap, p => { this.openMissionMap = p; }, { recordId, data: null, at },
          c => c.fetchMissionMap(recordId).then(r => r.status === 'ok' ? { data: r.data } : { status: r.status }), { status: 'error' as const });
        return;
      }

      case 'explain': {
        const missionId = ds.explain!;
        const at = placeOf(ds.place);
        if (this.openExplain?.missionId === missionId && this.openExplain.at === at) { this.openExplain = null; this.requestUpdate(); return; }
        void this.openPanel(() => this.openExplain, p => { this.openExplain = p; }, { missionId, data: null, at },
          c => c.fetchExplain(missionId).then(data => data === null ? { error: true } : { data }), { error: true });
        return;
      }
    }
  }

  /** Open a mission's panel: loading at once, then the answer — if that
   *  panel is still the one open. */
  private async openPanel<P extends object>(get: () => P | null, set: (p: P) => void, opened: P,
    load: (c: MissionApiClient) => Promise<Partial<P>>, failed: Partial<P>): Promise<void> {
    set(opened);
    this.requestUpdate();
    const client = this.apiClient;
    const answer = client ? await load(client).catch(() => failed) : failed;
    if (get() !== opened) return;
    set({ ...opened, ...answer });
    this.requestUpdate();
  }

  /** Derive per-mission records for the day detail popover */
  private buildDayMissions(date: string): MissionRecord[] {
    const summary = this.history.state.missionData?.find(d => d.date === date);
    if (!summary || summary.total === 0) return [];
    if (summary.missions && summary.missions.length > 0) return summary.missions;
    return [];
  }

  private async handleAction(action: string): Promise<void> {
    const plan = planAction(action);
    switch (plan.kind) {
      case 'open-clean':
        this.clean.open('rooms', this.root.querySelector('[data-action="open-clean"]'));
        return;
      case 'repeat-last': {
        const dialogNo = this.clean.opening;
        await this.runRepeatLast();
        this.clean.closeIfOk('repeat-last', dialogNo);
        return;
      }
      case 'vacuum':         return this.runVacuumAction(plan.domain, plan.service, plan.action, plan.pulse);
      case 'noop':           return;
    }
  }

  /** v3.1 (B2, B4): one service call as an operation — pending, spinner,
   *  "still waiting", and a refusal in the integration's words. True once it
   *  was answered without one; undefined when refused or the card moved on. */
  private runService(key: string, domain: string, service: string, data: Record<string, unknown>, holdMs?: number): Promise<true | undefined> {
    return this.ops.run<true>(key, async () => { await callService(this._hass, domain, service, data); return true; }, {
      holdMs,
      describeError: e => describeServiceError(this._hass, e),
    });
  }

  /** v3.2 (U15): the map frame's width decides which labels fit. Measured
   *  after a render; a change of more than a few px draws again (once —
   *  the width does not depend on the labels). */
  private measureMap(): void {
    const w = Math.round((this.root.querySelector('.rpc-map-wrap') as HTMLElement | null)?.clientWidth ?? 0);
    if (w > 0 && Math.abs(w - this.mapWidthPx) > 8) {
      this.mapWidthPx = w;
      this.requestUpdate();
    }
  }

  private zoomButton(map: string): HTMLElement | undefined {
    return [...this.root.querySelectorAll<HTMLElement>('[data-map-zoom="in"]')].find(b => b.dataset.zoomMap === map);
  }

  /** v3.6: show another excerpt of a map. While a gesture runs (`done`
   *  false) only the content moves; then the card draws again, for the
   *  labels that fit now, and keeps the excerpt in this browser. */
  private setZoom(map: string, view: ZoomView, done: boolean): void {
    if (done) view = settle(view);
    this.zoomOf(map);
    this.zoomByRobot.get(this.activeRobot)!.set(map, view);
    for (const frame of this.zoomFrames.keys()) {
      if (frame.dataset.mapFrame === map) frame.querySelector('.rpc-map-content')?.setAttribute('style', zoomStyle(view));
    }
    const { robot: r, map: m } = this.zoomUnkept ?? {};
    if (this.zoomUnkept && (r !== this.activeRobot || m !== map)) this.keepZoom();
    this.zoomUnkept = { robot: this.activeRobot, map, view };
    if (!done) return;
    this.keepZoom();
    this.requestUpdate();
  }

  /** Also when the map goes in the middle of a gesture (another tab, the card
   *  removed). */
  private keepZoom(): void {
    const u = this.zoomUnkept;
    this.zoomUnkept = null;
    if (u) setMapZoom(u.robot, u.map, settle(u.view));
  }

  /** Gestures on the maps drawn now. A frame that shows another map after an
   *  update keeps its listeners: they ask which map it is. */
  private syncZoom(): void {
    // A render that was still due when the card was removed: nothing would
    // take the listeners off again. connectedCallback draws anew.
    if (!this.isConnected) return;
    const frames = new Set(this.root.querySelectorAll<HTMLElement>('[data-map-frame]'));
    for (const [frame, off] of this.zoomFrames) {
      if (!frames.has(frame)) { off(); this.zoomFrames.delete(frame); this.keepZoom(); }
    }
    for (const frame of frames) {
      if (this.zoomFrames.has(frame)) continue;
      this.zoomFrames.set(frame, attachZoom(frame, {
        view: () => this.zoomOf(frame.dataset.mapFrame!),
        set: (v, done) => this.setZoom(frame.dataset.mapFrame!, v, done),
      }));
    }
  }

  /** v3.5 (V2): whether the rooms the last run left out can be cleaned now —
   *  only at rest, with the clean dialog's checks before a start. */
  private retryRooms(lang: string): RetryState | null {
    const state = this._hass.states[this.activeRobot]?.state;
    if (state !== 'docked' && state !== 'idle') return null;
    const R = robot(this._hass, this.robotName);
    const readiness = readinessRole(this._hass, this.robotName, R);
    const check = precheck({
      lang, readiness, connectivity: connectivityRole(this._hass, this.robotName, R), draft: emptyDraft(), run: this.clean.runOptions(R),
      notReadyText: readiness.notReady ? formatState(this._hass, readiness.notReady.entityId, readiness.notReady.slug) : null,
    });
    return { ...check, pending: this.ops.anyPending(HEADER_OPS) || this.justSent('retry'), busy: this.ops.busy('retry-rooms') };
  }

  /** Start what the dialog holds: `clean_room` (rooms, Classic zones) in the
   *  tapped order, or `clean_zone` (Prime zones). Closes the dialog on
   *  success; a refusal stays in it with the integration's reason. */
  /** Repeat the last mission. */
  private async runRepeatLast(): Promise<void> {
    await this.runService('repeat-last', 'button', 'press', { entity_id: (robot(this._hass, this.robotName).id('button', 'repeat_mission') ?? '') });
  }

  /** A vacuum-domain action. "Locate" stays pending 2 s — the beep is the
   *  confirmation, the button should not flicker. */
  private async runVacuumAction(domain: string, service: string, action: string, pulse: boolean): Promise<void> {
    await this.runService(action, domain, service, { entity_id: this.activeRobot }, pulse ? 2000 : undefined);
  }

  getCardSize(): number {
    if (!this.config || !this._hass) return 10;
    const caps = detectCapabilities(this._hass, this.robotName, this.config, this.history.state.firstRecord, this.history.state.firstSummary);
    let size = 4;
    if (caps.hasSmartZones && this.config.show_rooms !== false) size += 3;
    if (this.config.show_health   !== false) size += 2;
    if (this.config.show_schedule !== false) size += 2;
    if (this.config.show_history  !== false) size += 4;
    return size;
  }

  /**
   * Built-in form editor — lets HA render a config UI without a custom editor element.
   * Covers the most commonly changed options; advanced options remain YAML-only.
   */
  static getConfigForm() {
    // B4 (v2.1.0): schema lives in ./config-form.ts (pure, unit-tested).
    // v3.1 (U41): labels and help texts in the user's language.
    return {
      schema: buildConfigFormSchema(),
      computeLabel: (schema: { name: string }) => computeLabel(schema),
      computeHelper: (schema: { name: string }) => computeHelper(schema),
    };
  }

  static getStubConfig(hass?: HomeAssistant) { return stubConfig(hass); }

  /** v3.0 A5: sections dashboards — full width by default, never narrower
   *  than half; height follows the content. */
  getGridOptions(): { columns: number; min_columns: number } {
    return { columns: 12, min_columns: 6 };
  }
}

// v3.1 (B7): loaded twice (a resource listed twice, a cached and a new
// bundle side by side), the second define threw and the whole dashboard
// logged an error; the card list got a second entry.
if (typeof customElements !== 'undefined' && !customElements.get('roomba-plus-card')) {
  customElements.define('roomba-plus-card', RoombaPlusCard);
}

if (typeof window !== 'undefined') {
  const cards = ((window as unknown as Record<string, unknown[]>).customCards ??= []);
  if (!cards.some(c => (c as { type?: string }).type === 'roomba-plus-card')) {
    cards.push({
      type:             'roomba-plus-card',
      name:             'Roomba+ Card',
      description:      'Full-featured card for the roomba_plus integration',
      preview:          true,
      documentationURL: 'https://github.com/johnnyh1975/ha_roomba_plus_card',
    });
  }
}
