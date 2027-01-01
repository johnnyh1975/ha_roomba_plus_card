/**
 * clean-controller.ts — v3.7: the clean dialog and the runs started from
 * it, outside the card class.
 *
 * It holds what is being put together (clean-draft.ts has the rules),
 * whether the dialog is open, what Roomba+ says the selection takes, and
 * the runs the card started. What the dialog looks like is in
 * dialogs/clean-dialog.ts.
 *
 * The draft and the estimate belong to the robot shown: `reset()` (robot
 * switch) forgets them. Started runs stay, one per robot.
 */
import { robot, RobotEntities } from './registry.js';
import type { CardConfig, HomeAssistant, RobotCapabilities } from './types.js';
import type { Operations } from './operation.js';
import type { ClickActionKey } from './actions-resolver.js';
import { emptyDraft, started as draftStarted, toggle as draftToggle, confirmSwitch, cancelSwitch, move as draftMove, setFocus, clear as draftClear,
  setOption, setTab, fromNames, request as draftRequest, forRun, CleanDraft, DialogTab, RunOptions } from './clean-draft.js';
import { CLEAN_RUN_OP, PlanView, waitKept } from './dialogs/clean-dialog.js';
import { segmentsRole, cleanOptionsRole, readinessRole, connectivityRole, batteryRole, CleanOptionsRole } from './robot-model.js';
import { favoriteList } from './favorites.js';
import { callService, callServiceWithResponse, describeServiceError } from './service.js';
import { roomsOverdueId } from './entity-ids.js';
import { ActiveRoomRun, advanceActiveRoomRun, nextActiveRoomRunDeadline } from './active-room-run.js';
import { compareVersions, PRIME_MIXED_RUNS_FROM, SUCTION_PICK_FROM, SUCTION_WITH_START_FROM } from './version-check.js';
import { focusKey } from './focus-key.js';
import { formatState, isMetricSystem } from './utils.js';
import { metricArea } from './values.js';

/** What the controller needs from the card. */
export interface CleanHost {
  readonly hass: HomeAssistant;
  readonly config: CardConfig;
  /** The robot shown: its vacuum's entity id, and that without `vacuum.`. */
  readonly robotId: string;
  readonly robotName: string;
  readonly root: ShadowRoot;
  readonly ops: Operations;
  readonly integrationVersion: string | null;
  /** The suggestion whose first tap asked. */
  readonly confirmPending: string | null;
  requestUpdate(): void;
}

export class CleanController {
  draft: CleanDraft = emptyDraft();
  isOpen = false;
  /** What opened the dialog: focus goes back there. */
  private opener: string | null = null;
  /** When the dialog went, and which opening of it is the present one. */
  closedAt = 0;
  opening = 0;
  /** What `plan_clean` says of the selection, and which selection it is for. */
  plan: PlanView | null = null;
  private planKey = '';
  private planTimer: ReturnType<typeof setTimeout> | null = null;
  /** v3.2 (R4): runs the card started, per robot (they outlive a view switch). */
  readonly runs = new Map<string, ActiveRoomRun>();
  private runTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly host: CleanHost) {}

  /** Another robot: forget what belongs to the last one. */
  reset(): void {
    this.draft = emptyDraft();
    this.close(false);
    this.plan = null;
    this.planKey = '';
  }

  /** The card is removed or shows another robot: no timer runs on. */
  clearTimers(): void {
    if (this.runTimer !== null) { clearTimeout(this.runTimer); this.runTimer = null; }
  }

  /** v3.2 (R1, X2): a room tapped on the map joins the run with its number,
   *  the same selection the dialog shows. */
  toggleNamed(name: string): void {
    const seg = segmentsRole(this.host.hass, this.host.robotName).segments.find(s => s.name === name);
    if (seg) this.toggle(seg.key);
  }

  private toggle(key: string): void {
    const { segments, zonesWithRooms } = this.segs();
    this.update(d => draftToggle(d, key, segments, zonesWithRooms));
  }

  /** v3.7: the button goes with the selection, so the focus goes to the
   *  first room that was picked, in the dialog or on the map. */
  private clearSelection(inDialog: boolean): void {
    const first = this.draft.picked[0];
    const name = this.segs().segments.find(s => s.key === first)?.name;
    this.update(d => draftClear(d));
    queueMicrotask(() => queueMicrotask(() => {
      const all = [...this.host.root.querySelectorAll<HTMLElement>(inDialog ? 'dialog [data-clean-seg]' : '[data-room-label], [data-action="open-clean"]')];
      (all.find(b => inDialog ? b.dataset.cleanSeg === first : b.dataset.roomLabel === name) ?? all[0])?.focus();
    }));
  }

  /** v3.2 (X2): a room one place earlier or later; focus stays on it. */
  move(key: string, dir: -1 | 1): void {
    this.update(d => draftMove(setFocus(d, key), dir));
  }
  /** A tap in the clean dialog, or on what opens it. False: not one of these. */
  click(key: ClickActionKey, ds: DOMStringMap, el: Element): boolean {
    switch (key) {
    case 'clean-open':
      this.open((ds.cleanOpen as DialogTab | undefined) || 'rooms', el);
      return true;

    case 'clean-close':
      this.close(true);
      return true;

    case 'clean-seg':
      this.toggle(ds.cleanSeg!);
      return true;

    case 'clean-tab':
      this.update(d => setTab(d, ds.cleanTab as DialogTab));
      return true;

    case 'clean-switch':
      this.update(d => ds.cleanSwitch === 'yes' ? confirmSwitch(d) : cancelSwitch(d));
      return true;

    case 'clean-move':
      this.update(d => draftMove(d, ds.cleanMove === '-1' ? -1 : 1));
      return true;

    case 'clean-focus':
      this.update(d => setFocus(d, ds.cleanFocus!));
      return true;

    case 'clean-clear':
      this.clearSelection(!!el.closest('dialog'));
      return true;

    case 'clean-opt': {
      const k = ds.cleanOpt as keyof RunOptions;
      const v = ds.cleanVal || null;
      this.update(d => setOption(d, k, ((k === 'twoPass' || k === 'smartScrub' || k === 'waitBattery') ? (v ? true : null) : v) as never));
      return true;
    }

    case 'clean-take': {
      const overdue = this.overdueRooms();
      this.update(d => fromNames(d, overdue, this.segs().segments));
      return true;
    }

    case 'clean-start':
      void this.start();
      return true;
      default:
        return false;
    }
  }

  /** What the dialog offers; `show_rooms: false` keeps rooms and zones out
   *  (favourites and suggestions stay). */
  segs(): ReturnType<typeof segmentsRole> {
    // v3.3 (I19/I20): from integration 4.8 a Prime run mixes rooms and zones.
    const primeMixed = !!this.host.integrationVersion && (compareVersions(this.host.integrationVersion, PRIME_MIXED_RUNS_FROM) ?? -1) >= 0;
    const r = segmentsRole(this.host.hass, this.host.robotName, undefined, { primeMixed });
    return this.host.config.show_rooms === false ? { ...r, segments: [] } : r;
  }

  private update(f: (d: CleanDraft) => CleanDraft): void {
    this.draft = f(this.draft);
    this.askPlan();
    this.host.requestUpdate();
  }

  /** Rooms the integration calls overdue, worst first (`rooms_overdue`). */
  private overdueRooms(): string[] {
    const s = this.host.hass.states[roomsOverdueId(this.host.hass, this.host.robotName) ?? ''];
    const list = s?.attributes?.overdue_rooms;
    return Array.isArray(list) ? list.map(String) : [];
  }

  open(tab: DialogTab, opener: Element | null): void {
    // Without rooms to choose from, what there is to start comes first.
    if (tab === 'rooms' && this.segs().segments.length === 0
      && favoriteList(this.host.hass, this.host.robotName).length > 0) tab = 'favorites';
    this.opening++;
    this.opener = focusKey(opener);
    this.draft = setTab(this.draft, tab);
    this.isOpen = true;
    // The finish time counts from now: ask again, also for the same rooms.
    this.plan = null;
    this.planKey = '';
    this.askPlan();
    this.host.requestUpdate();
  }

  /** Close the dialog; `restoreFocus` puts focus back on what opened it. */
  close(restoreFocus: boolean): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.closedAt = Date.now();
    if (this.planTimer !== null) { clearTimeout(this.planTimer); this.planTimer = null; }
    const el = this.host.root?.querySelector?.('dialog.rpc-clean-dialog') as HTMLDialogElement | null;
    if (el?.open && typeof el.close === 'function') el.close();
    this.host.requestUpdate();
    if (restoreFocus && this.opener) {
      const sel = this.opener;
      queueMicrotask(() => queueMicrotask(() => this.host.root.querySelector<HTMLElement>(sel)?.focus()));
    }
  }

  /** After what was started from the dialog — unless that dialog is gone and
   *  another one is open now (a slow answer, perhaps another robot's). */
  closeIfOk(opKey: string, dialogNo: number): void {
    if (this.isOpen && this.opening === dialogNo && this.host.ops.error()?.key !== opKey) this.close(true);
  }

  /** Open the native dialog modally once it is in the DOM. */
  sync(): void {
    const el = this.host.root.querySelector('dialog.rpc-clean-dialog') as HTMLDialogElement | null;
    if (!el || el.open) return;
    try {
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
    } catch { el.setAttribute('open', ''); }
  }

  props(caps: RobotCapabilities, segs: ReturnType<typeof segmentsRole>, lang: string) {
    const R = robot(this.host.hass, this.host.robotName);
    const repeat = R.st('button', 'repeat_mission');
    const readiness = readinessRole(this.host.hass, this.host.robotName, R);
    return {
      lang,
      locale: this.host.hass.language || 'en',
      timeZone: this.host.hass.config?.time_zone,
      entityId: this.host.robotId,
      robotLabel: String(this.host.hass.states[this.host.robotId]?.attributes?.friendly_name ?? this.host.robotName),
      draft: this.draft,
      segs,
      run: this.runOptions(R),
      readiness,
      connectivity: connectivityRole(this.host.hass, this.host.robotName, R),
      favorites: favoriteList(this.host.hass, this.host.robotName),
      canRepeat: !!repeat && repeat.state !== 'unavailable',
      overdue: this.overdueRooms(),
      hasSuggestions: caps.hasRoomsOverdue,
      plan: this.plan,
      areaMetric: metricArea(this.host.config, isMetricSystem(this.host.hass)),
      hideRooms: this.host.config.show_rooms === false,
      battery: batteryRole(this.host.hass, this.host.robotName, R)?.level ?? null,
      docked: this.host.hass.states[this.host.robotId]?.state === 'docked',
      notReadyText: readiness.notReady ? formatState(this.host.hass, readiness.notReady.entityId, readiness.notReady.slug) : null,
      ops: this.host.ops,
      confirmPending: this.host.confirmPending,
    };
  }

  /**
   * R3: ask `plan_clean` what the selection takes (integration ≥ 4.6.0),
   * 400 ms after the last change; a late answer for an older selection is
   * dropped. Zone runs have no plan.
   */
  private askPlan(): void {
    if (this.planTimer !== null) { clearTimeout(this.planTimer); this.planTimer = null; }
    const segs = this.segs();
    const req = draftRequest(this.draft, segs.segments, this.host.robotId, segs.zonesWithRooms);
    const has = !!this.host.hass?.services?.roomba_plus?.plan_clean;
    if (!this.isOpen || !req || req.service !== 'clean_room' || !has) { this.plan = null; this.planKey = ''; return; }
    const key = JSON.stringify([this.host.robotId, req.names]);
    if (key === this.planKey && this.plan && !this.plan.loading) return;
    this.planKey = key;
    this.plan = { loading: true, totalSec: null, end: null, withoutEstimate: [], batteryNeeded: null };
    this.planTimer = setTimeout(() => {
      this.planTimer = null;
      callServiceWithResponse<{ total_sec?: number | null; end?: string | null; rooms_without_estimate?: string[]; battery_needed?: number | null }>(
        this.host.hass, 'roomba_plus', 'plan_clean', { entity_id: this.host.robotId, room_name: req.names })
        .then(r => {
          if (this.planKey !== key) return;
          this.plan = {
            loading: false,
            totalSec: typeof r?.total_sec === 'number' ? r.total_sec : null,
            end: typeof r?.end === 'string' ? r.end : null,
            withoutEstimate: Array.isArray(r?.rooms_without_estimate) ? r.rooms_without_estimate.map(String) : [],
            batteryNeeded: typeof r?.battery_needed === 'number' ? r.battery_needed : null,
          };
          this.host.requestUpdate();
        })
        .catch(() => {
          if (this.planKey !== key) return;
          this.plan = null;          // no estimate — the start still works
          this.host.requestUpdate();
        });
    }, 400);
  }

  /** The run's options as the robot offers them; suction only where the
   *  select is a pick for the next start (Roomba+ 4.8 on) — before, it is
   *  the robot's stored setting, and a run would change it for good. */
  runOptions(R?: RobotEntities): CleanOptionsRole['run'] {
    const run = (R ? cleanOptionsRole(this.host.hass, this.host.robotName, R) : cleanOptionsRole(this.host.hass, this.host.robotName)).run;
    const pick = !!this.host.integrationVersion && (compareVersions(this.host.integrationVersion, SUCTION_PICK_FROM) ?? -1) >= 0;
    return pick ? run : { ...run, suction: null };
  }

  async start(): Promise<void> {
    const segs = this.segs();
    // Only what the robot is offered now and fits the run's mode (review b3
    // #11, b4): see forRun.
    const run = this.runOptions();
    const draft = { ...this.draft, options: forRun(this.draft.options, run) };
    // I33: from Roomba+ 4.9.0b5 the suction goes with the start (see request).
    const withStart = !!this.host.integrationVersion && (compareVersions(this.host.integrationVersion, SUCTION_WITH_START_FROM) ?? -1) >= 0;
    // I34: only `clean_room` waits for the battery (the dialog offers it there).
    const waitFor = draftRequest(draft, segs.segments, this.host.robotId, segs.zonesWithRooms)?.service === 'clean_room' && waitKept({
      plan: this.plan, battery: batteryRole(this.host.hass, this.host.robotName)?.level ?? null,
      readiness: readinessRole(this.host.hass, this.host.robotName),
      docked: this.host.hass.states[this.host.robotId]?.state === 'docked',
    }, !!draft.options.waitBattery);
    const req = draftRequest(draft, segs.segments, this.host.robotId, segs.zonesWithRooms, withStart, waitFor);
    if (!req) return;
    // v3.4 b4 (#67): otherwise the suction is a pick the next start carries.
    const suction = draft.options.suction && run.suction && !('suction_level' in req.data)
      ? { id: run.suction.id, option: draft.options.suction } : null;
    // R4: the state shown when the call goes out — that report predates it.
    const entity = this.host.robotId;
    const before = this.host.hass.states[entity];
    const startedAt = Date.now();
    const dialogNo = this.opening;
    const ok = await this.host.ops.run(CLEAN_RUN_OP, async () => {
      if (suction) await callService(this.host.hass, 'select', 'select_option', { entity_id: suction.id, option: suction.option });
      await callService(this.host.hass, 'roomba_plus', req.service, req.data);
      return true;
    }, { describeError: e => describeServiceError(this.host.hass, e) });
    if (ok) {
      // A start that waits for the battery is not a run yet: the header
      // shows the wait (`waiting_start`) and the run when the robot goes.
      if (!waitFor) {
        this.runs.set(entity, {
          entity, names: req.names, startedAt, seenActive: false,
          reportedState: before?.state, reportedChangedAt: before?.last_changed,
        });
        this.advanceRuns();
      }
      this.draft = draftStarted(this.draft, draft.picked);
      // Rooms tapped meanwhile are another run: they stay, and so does the
      // dialog, as does one opened since.
      if (this.draft.picked.length === 0 && this.opening === dialogNo) this.close(false);
      else this.askPlan();
      this.host.requestUpdate();
    }
  }

  /**
   * R4: move every started run on with its robot's state (active-room-run.ts):
   * it shows from the start until the robot is done, and goes when the robot
   * never started. A quiet Home Assistant sends no update at the deadline, so
   * a timer re-checks then.
   */
  advanceRuns(): void {
    if (this.runTimer !== null) { clearTimeout(this.runTimer); this.runTimer = null; }
    const now = Date.now();
    let next = Infinity;
    for (const [entity, run] of [...this.runs]) {
      const s = this.host.hass?.states[entity];
      const r = advanceActiveRoomRun(run, s?.state, now, s?.last_changed);
      if (r) { this.runs.set(entity, r); next = Math.min(next, nextActiveRoomRunDeadline(r)); }
      else this.runs.delete(entity);
    }
    if (next !== Infinity) {
      this.runTimer = setTimeout(() => { this.runTimer = null; this.advanceRuns(); this.host.requestUpdate(); },
        Math.max(0, Math.min(next - now, 2 ** 31 - 1)));
    }
  }
}
