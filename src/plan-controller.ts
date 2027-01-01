/**
 * plan-controller.ts — v3.7: the Plan tab's state and actions, outside the
 * card class.
 *
 * It holds the robot's plans as they were loaded, the plan or the quiet
 * hours being changed, and the line after a write; it loads, saves and
 * deletes. What it looks like is in zones/plan-zone.ts, the rules for plans
 * are in schedules.ts.
 *
 * Everything belongs to the robot shown: `reset()` (robot switch) forgets
 * it, and an answer that comes after a switch changes nothing.
 */
import { robot, robotIndex } from './registry.js';
import type { HomeAssistant } from './types.js';
import type { MissionApiClient } from './mission-api.js';
import type { Operations } from './operation.js';
import type { ClickActionKey } from './actions-resolver.js';
import {
  parseSchedules, plansFromCalendar, planSwitchIds, comingWeek, PlanSet, CalendarEventLite,
  PlanDraft, Weekday, WEEKDAYS, planRows, rowKey, draftFor, draftReady, canEditPlans, saveCalls, deleteCalls,
  compareSaved, ScheduleCall, SaveAnswer, sameRooms, sameDay, draftCurrent } from './schedules.js';
import { quietReady, type PlanNote } from './zones/plan-zone.js';
import { callServiceWithResponse, describeServiceError } from './service.js';
import { t, resolveLang } from './i18n/index.js';
import { TwoTap } from './two-tap.js';

/** What the controller needs from the card. */
export interface PlanHost {
  readonly hass: HomeAssistant;
  /** The robot shown: its vacuum's entity id, and that without `vacuum.`. */
  readonly robotId: string;
  readonly robotName: string;
  readonly root: ShadowRoot;
  readonly ops: Operations;
  client(): MissionApiClient;
  requestUpdate(): void;
  runService(key: string, domain: string, service: string, data: Record<string, unknown>): Promise<true | undefined>;
}

/** Per entity registry: more than one Prime robot of Roomba+ (review 2 #8). */
const SEVERAL_PRIME = new WeakMap<object, boolean>();

/** How long a write waits for the plans read once more. */
const READ_AGAIN_MS = 5000;

/** The plan behind the editor is another one by now. */
class PlanChanged extends Error {}

export class PlanController {
  /** The robot's plans, the state of their load, and what they were loaded
   *  against: the calendar, plan switches and hold as they were. */
  set: PlanSet | null = null;
  loading = false;
  error = false;
  private sig = '';
  /** Which load of the plans is the latest; an older answer is dropped. */
  private seq = 0;
  /** v3.4 b3: the plan being changed or made, Delete armed for the second
   *  tap, and what the last write left (Z6). */
  draft: PlanDraft | null = null;
  /** v3.5 (P1): the quiet hours being changed. One editor at a time. */
  quietDraft: { start: string; end: string } | null = null;
  private readonly deleteTap = new TwoTap(() => this.host.requestUpdate());
  get deleteArmed(): boolean { return this.deleteTap.armed !== null; }
  note: PlanNote | null = null;
  private noteTimer: ReturnType<typeof setTimeout> | null = null;
  /** v3.5 (P1): quiet hours just saved. Roomba+ reads them again only every
   *  15 minutes; until its answer changes, these are the ones in force. */
  private quietSent: { robot: string; start: string; end: string; before: string; until: number } | null = null;

  constructor(private readonly host: PlanHost) {}

  /** Another robot: forget what belongs to the last one. */
  reset(): void {
    this.set = null;
    this.loading = false;
    this.error = false;
    this.sig = '';
    this.draft = null;
    this.quietDraft = null;
    this.deleteTap.disarm();
    this.setNote(null);
  }

  /** The card is removed: no timer runs on. */
  clearTimers(): void {
    this.deleteTap.disarm();
    if (this.noteTimer !== null) { clearTimeout(this.noteTimer); this.noteTimer = null; }
  }

  /** A tap in the Plan tab. False: not one of these. */
  click(key: ClickActionKey, ds: DOMStringMap): boolean {
    switch (key) {
    case 'plan-same-day':
      if (!this.draft) return true;
      this.draft = { ...this.draft, sameDay: ds.planSameDay === 'replace' ? 'replace' : 'keep' };
      this.host.requestUpdate();
      return true;

    case 'quiet-edit': {
      if (this.host.ops.error()?.key.startsWith('plan:')) this.host.ops.dismissError();
      const w = this.set?.quietHours[0];
      this.quietDraft = this.quietDraft ? null : { start: w?.start ?? '22:00', end: w?.end ?? '07:00' };
      this.draft = null;
      this.deleteTap.disarm();
      this.setNote(null);
      this.host.requestUpdate();
      if (this.quietDraft) queueMicrotask(() => this.host.root.querySelector<HTMLElement>('[data-quiet-time="start"]')?.focus());
      return true;
    }

    case 'quiet-cancel':
      this.quietDraft = null;
      if (this.host.ops.error()?.key.startsWith('plan:')) this.host.ops.dismissError();
      this.host.requestUpdate();
      queueMicrotask(() => this.host.root.querySelector<HTMLElement>('[data-quiet-edit]')?.focus());
      return true;

    case 'quiet-save':
      void this.saveQuiet();
      return true;

    case 'plan-retry':
      this.sig = '';
      this.error = false;
      this.maybeLoad();
      return true;

    // v3.4 b3 (Z4): a row opens its editor (again: closes it); New plan.
    case 'plan-edit':
    case 'plan-new': {
      const k = key === 'plan-new' ? 'new' : ds.planEdit!;
      this.quietDraft = null;
      this.deleteTap.disarm();
      this.setNote(null);
      if (this.host.ops.error()?.key.startsWith('plan:')) this.host.ops.dismissError();
      if (this.draft?.key === k) {
        this.draft = null;
      } else {
        const row = k === 'new' || !this.set ? null : planRows(this.set).find(r => rowKey(r) === k) ?? null;
        if (k !== 'new' && !row) return true;
        this.draft = draftFor(row);
      }
      this.host.requestUpdate();
      // Into the editor, its first field — after the render that makes it
      // (review b3 #4: queued before it, focus stayed or fell to the page).
      if (this.draft) queueMicrotask(() => this.host.root.querySelector<HTMLElement>('[data-plan-time]')?.focus());
      return true;
    }

    case 'plan-day': {
      const d = ds.planDay as Weekday;
      if (!this.draft || !WEEKDAYS.includes(d)) return true;
      const days = this.draft.days.includes(d) ? this.draft.days.filter(x => x !== d) : [...this.draft.days, d];
      this.draft = { ...this.draft, days: WEEKDAYS.filter(x => days.includes(x)) };
      this.host.requestUpdate();
      return true;
    }

    // b4 (Z5): rooms in tap order, how often, wetness.
    case 'plan-room': {
      const name = ds.planRoom;
      if (!this.draft || !name) return true;
      // By its id where it has one: two rooms of a plan may share a name.
      const id = ds.planRoomId ?? null;
      const same = (r: { name: string; id: string | null }) => id ? r.id === id : (r.id === null && r.name === name);
      const m = this.draft.more;
      const has = m.rooms.some(same);
      // Put back or added with its id: the plan's own, or the list's (I33).
      const rooms = has ? m.rooms.filter(r => !same(r)) : [...m.rooms, { name, id }];
      this.draft = { ...this.draft, more: { ...m, rooms } };
      this.host.requestUpdate();
      return true;
    }
    case 'plan-freq':
      if (!this.draft || !ds.planFreq) return true;
      this.draft = { ...this.draft, more: { ...this.draft.more, frequency: ds.planFreq } };
      this.host.requestUpdate();
      return true;
    case 'plan-wet': {
      const v = Number(ds.planWet);
      if (!this.draft || !(v >= 1 && v <= 3)) return true;
      this.draft = { ...this.draft, more: { ...this.draft.more, padWetness: v } };
      this.host.requestUpdate();
      return true;
    }

    case 'plan-enabled':
      if (!this.draft || this.draft.enabled === null) return true;
      this.draft = { ...this.draft, enabled: !this.draft.enabled };
      this.host.requestUpdate();
      return true;

    case 'plan-cancel': {
      const back = this.draft && this.draft.key !== 'new' ? `[data-plan-edit="${this.draft.key}"]` : '[data-plan-new]';
      this.draft = null;
      this.deleteTap.disarm();
      if (this.host.ops.error()?.key.startsWith('plan:')) this.host.ops.dismissError();
      this.host.requestUpdate();
      queueMicrotask(() => this.host.root.querySelector<HTMLElement>(back)?.focus());
      return true;
    }

    case 'plan-save':
      void this.save();
      return true;

    case 'plan-delete':
      // D8: the first tap arms, the second deletes.
      if (this.deleteTap.tap('delete')) void this.remove();
      return true;
      default:
        return false;
    }
  }

  /** b4 (review #8): the plan's name as it is typed, so Save knows of it
   *  before the field loses focus. Only the draft: no render needed for the
   *  field itself; Save's state follows. */
  input(target: Element | null): void {
    const name = target?.closest?.<HTMLInputElement>('[data-plan-name]');
    if (name) this.edit({ name: name.value });
  }

  /** A field of an editor has a new value. False: not one of its fields. */
  change(target: Element | null): boolean {
    const name = target?.closest<HTMLInputElement>('[data-plan-name]');
    const time = target?.closest<HTMLInputElement>('[data-plan-time]');
    const quiet = target?.closest<HTMLInputElement>('[data-quiet-time]');
    if (name) this.edit({ name: name.value });
    else if (time && this.draft) {
      this.draft = { ...this.draft, time: time.value.slice(0, 5) };
      this.host.requestUpdate();
    } else if (quiet && this.quietDraft) {
      this.quietDraft = { ...this.quietDraft, [quiet.dataset.quietTime === 'end' ? 'end' : 'start']: quiet.value.slice(0, 5) };
      this.host.requestUpdate();
    }
    return !!(name || time || quiet);
  }

  /** Esc closes an open editor, like its Cancel. False: not in one. */
  escape(target: Element | null): boolean {
    const plan = !!this.draft && !!target?.closest?.('.rpc-plan-editor');
    if (!plan && !(this.quietDraft && target?.closest?.('.rpc-plan-quiet-block'))) return false;
    // Not while a write runs (review 2 #6): Cancel is disabled then too.
    const { ops, root } = this.host;
    const writing = plan ? ops.pending('plan:save') || ops.pending('plan:delete') : ops.pending('plan:quiet');
    const key = plan ? 'plan-cancel' : 'quiet-cancel';
    if (!writing && root.querySelector(`[data-${key}]`)) this.click(key, {});
    return true;
  }

  private edit(more: Partial<PlanDraft['more']>): void {
    if (!this.draft) return;
    this.draft = { ...this.draft, more: { ...this.draft.more, ...more } };
    this.host.requestUpdate();
  }

  withQuietSent(set: PlanSet | null): PlanSet | null {
    const q = this.quietSent;
    if (!set || !q || q.robot !== this.host.robotId) return set;
    if (Date.now() > q.until || JSON.stringify(set.quietHours) !== q.before) { this.quietSent = null; return set; }
    return { ...set, quietHours: [{ ...set.quietHours[0], start: q.start, end: q.end, enabled: true }] };
  }

  /** v3.4: what the plans were loaded against — the schedule calendar, the
   *  plan switches and the hold. A change (a plan switched, the app edited
   *  the schedule) loads them again. */
  private signature(): string {
    const hass = this.host.hass;
    const r = robot(hass, this.host.robotName);
    const ids = [r.id('calendar', 'schedule'), r.id('switch', 'schedule_hold'), r.id('binary_sensor', 'prime_quiet_hours'),
      ...planSwitchIds(hass, this.host.robotName)]
      .filter((id): id is string => !!id);
    return ids.map(id => `${id}=${hass.states[id]?.state}@${hass.states[id]?.last_updated}`).join('|');
  }

  /** v3.4: load the plans while the Plan tab shows, once per change. */
  maybeLoad(): void {
    if (!this.host.hass || this.loading) return;
    const sig = this.signature();
    if (sig === this.sig && (this.set || this.error)) return;
    this.sig = sig;
    void this.load();
  }

  /** v3.4: the integration's `/schedules` (Roomba+ 4.9, I27); before
   *  that, the schedule calendar's coming week and the plan switches. */
  private async load(): Promise<void> {
    const hass = this.host.hass;
    const n = this.host.robotName;
    const robotAtStart = this.host.robotId;
    const client = this.host.client();
    const seq = ++this.seq;
    this.loading = true;
    this.error = false;
    this.host.requestUpdate();
    let set: PlanSet | null = null;
    let failed = false;
    try {
      const json = await client.fetchSchedules();
      if (json !== undefined) set = parseSchedules(json);
      if (!set) {
        const cal = robot(hass, n).id('calendar', 'schedule');
        const { start, end } = comingWeek();
        const events = cal ? await client.fetchCalendarEvents(cal, start, end) : [];
        set = plansFromCalendar(events as CalendarEventLite[], hass, n, hass.config?.time_zone);
      }
    } catch {
      failed = true;
    }
    // Another robot, or a newer load started meanwhile (review 2 #12).
    if (this.host.robotId !== robotAtStart || seq !== this.seq) return;
    this.loading = false;
    if (failed) this.error = true;
    else {
      this.set = this.withQuietSent(set);
      // b3: a plan open in the editor that is gone (changed in the app,
      // deleted) closes; its draft would change something that is not there.
      const open = this.draft;
      // Not while a write runs (review 2 #3): a Classic robot's report
      // between two calls changes the rows; the write closes it itself.
      const writing = this.host.ops.pending('plan:save') || this.host.ops.pending('plan:delete');
      if (open && !writing && open.key !== 'new' && !(set && canEditPlans(set) && draftCurrent(set, open))) {
        const gone = !set || !planRows(set).some(r => rowKey(r) === open.key);
        this.draft = null;
        this.deleteTap.disarm();
        // A refusal shown in that editor goes to the line above the plans
        // (review b3 #5: a create went through, a delete did not).
        const err = this.host.ops.error();
        if (err?.key.startsWith('plan:')) {
          this.setNote({ kind: 'error', message: err.message });
          this.host.ops.dismissError();
        } else if (!gone && set?.source === 'integration') this.setNote({ kind: 'error', message: this.changedText() });
      }
    }
    this.host.requestUpdate();
  }

  private changedText(): string { return t(resolveLang(this.host.hass.language), 'plan.changedMeanwhile'); }

  /** The Plan tab comes into view: read the plans again. A Classic robot's
   *  calendar tells only of its next run, so a change in the app to another
   *  plan shows in no entity. */
  shown(): void { if (this.set) this.sig = ''; }

  /** The plan to change or delete, read once more: what is sent holds its id
   *  and, with changed rooms, all its rooms. A save may also take days from
   *  other plans (`from`: the plans its question was asked about). Throws
   *  when they are others now; without an answer in time the write goes on
   *  as it is. */
  private async stillThere(client: MissionApiClient, draft: PlanDraft, from: PlanSet | null): Promise<void> {
    const taken = (s: PlanSet) => JSON.stringify(sameDay(s, draft).taken);
    if (!draft.was && !(from && sameDay(from, draft).taken.length)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = await Promise.race([
      client.fetchSchedules().then(j => j === undefined ? null : parseSchedules(j)).catch(() => null),
      new Promise<null>(r => { timer = setTimeout(() => r(null), READ_AGAIN_MS); }),
    ]);
    clearTimeout(timer);
    if (now && (!draftCurrent(now, draft) || (from && taken(now) !== taken(from)))) throw new PlanChanged();
  }

  /** v3.4 b3: read the plans again, now (after a write: ids change). */
  reload(): Promise<void> {
    this.sig = this.signature();
    return this.load();
  }

  /** The line after a write. "Saved." and "Deleted." go after 10 s; what
   *  needs reading — stored otherwise, not confirmed, a refusal — stays
   *  until the next change. */
  private setNote(note: PlanNote | null): void {
    if (this.noteTimer !== null) { clearTimeout(this.noteTimer); this.noteTimer = null; }
    this.note = note;
    if (note && (note.kind === 'saved' || note.kind === 'deleted')) {
      this.noteTimer = setTimeout(() => {
        this.noteTimer = null;
        if (this.note !== note) return;
        // Focus on the line that goes moves on, not to the page (review 2 #4).
        const hadFocus = this.host.root.activeElement?.classList?.contains('rpc-plan-result');
        this.note = null;
        this.host.requestUpdate();
        if (hadFocus) queueMicrotask(() => this.host.root.querySelector<HTMLElement>('[data-plan-new], [data-plan-edit], .rpc-plan .rpc-btn')?.focus());
      }, 10000);
    }
  }

  /** A refusal for an editor that is no longer open (the plans were read
   *  again while the write ran, review 2 #3): to the line above the plans,
   *  so it is not lost — the header leaves plan errors to the Plan tab. */
  private keepError(draft: PlanDraft, done: unknown): void {
    if (done !== undefined || this.draft === draft) return;
    const err = this.host.ops.error();
    if (!err?.key.startsWith('plan:')) return;
    this.setNote({ kind: 'error', message: err.message });
    this.host.ops.dismissError();
  }

  /** The editor closed with its Save or Delete: focus to the line that
   *  says what happened (it is read out), not lost to the page. */
  private focusResult(): void {
    this.host.requestUpdate();
    queueMicrotask(() => this.host.root.querySelector<HTMLElement>('.rpc-plan-result')?.focus());
  }

  /** More than one Prime robot of Roomba+ in Home Assistant (review b3 #3). */
  severalPrime(): boolean {
    const hass = this.host.hass;
    const entities = hass?.entities;
    if (!entities) return false;
    const known = SEVERAL_PRIME.get(entities);
    if (known !== undefined) return known;
    const vacs = Object.values(entities)
      .filter(e => e.entity_id.startsWith('vacuum.') && e.platform === 'roomba_plus')
      .map(e => e.entity_id);
    const several = vacs.filter(id => robotIndex(hass, id).generation === 'prime').length > 1;
    SEVERAL_PRIME.set(entities, several);
    return several;
  }

  /** v3.4 b3: run schedule actions one after the other, as one operation.
   *  Returns the answer to the last write and that call, or undefined when
   *  one was refused (the reason shows in the editor). */
  private runCalls(key: string, calls: ScheduleCall[], draft: PlanDraft, from: PlanSet | null = null): Promise<{ answer: SaveAnswer | null; call: ScheduleCall | null } | undefined> {
    const hass = this.host.hass;
    const client = this.host.client();
    return this.host.ops.run(key, async () => {
      await this.stillThere(client, draft, from);
      let answer: SaveAnswer | null = null;
      let call: ScheduleCall | null = null;
      for (const c of calls) {
        const r = await callServiceWithResponse<SaveAnswer>(hass, 'roomba_plus', c.service, c.data);
        if (c.service !== 'delete_schedule') { answer = r; call = c; }
      }
      return { answer, call };
    }, { describeError: e => e instanceof PlanChanged ? this.changedText() : describeServiceError(hass, e) });
  }

  /** v3.4 b3 (Z4, Z6): save the editor, then read the plans again and say
   *  what the robot stored when it is not what was asked. */
  async save(): Promise<void> {
    const set = this.set;
    const draft = this.draft;
    if (!canEditPlans(set) || !draft || !draftReady(draft, set.limits) || sameDay(set, draft).blocked) return;
    const calls = saveCalls(set, draft, this.host.robotId);
    this.setNote(null);
    if (!calls.length) { this.draft = null; this.host.requestUpdate(); return; }
    const robotAtStart = this.host.robotId;
    const done = await this.runCalls('plan:save', calls, draft, set);
    if (this.host.robotId !== robotAtStart) return;
    this.keepError(draft, done);
    if (done) {
      const sent = done.call && Array.isArray(done.call.data.days) ? done.call.data.days as Weekday[] : null;
      const cmp = done.call ? compareSaved(set, draft, done.answer, sent) : { kind: 'ok' as const };
      // A new plan where plans have rooms (Prime) cleans what its template
      // cleaned (review b3 #2), and changed rooms are what Roomba+ made of
      // the names (review b4-2 S5): say what it stored.
      const roomsChanged = !draft.was || !sameRooms(draft.was.more.rooms, draft.more.rooms);
      const rooms = roomsChanged && set.limits.rooms && Array.isArray((done.answer as { rooms?: unknown } | null)?.rooms)
        ? ((done.answer as { rooms: unknown[] }).rooms) : null;
      // Names where the integration has them all; else how many (review 2
      // #7: never a room id like "map1/12").
      const lang = resolveLang(this.host.hass.language);
      const names = (rooms ?? []).map(r => (r as { name?: unknown })?.name).filter((x): x is string => typeof x === 'string' && x.trim() !== '');
      const what = rooms === null ? undefined
        : !rooms.length ? t(lang, 'plan.wholeHome')
        : names.length === rooms.length ? names.join(', ')
        : t(lang, 'plan.roomsCount', { count: rooms.length });
      this.setNote(cmp.kind === 'ok' ? { kind: 'saved', what } : cmp);
      this.draft = null;
      this.focusResult();
    }
    // Also after a refusal: of several calls, the first may have gone through.
    void this.reload();
  }

  private async remove(): Promise<void> {
    const draft = this.draft;
    if (!draft || !draft.ids.length) return;
    const robotAtStart = this.host.robotId;
    const done = await this.runCalls('plan:delete', deleteCalls(draft, this.host.robotId), draft);
    if (this.host.robotId !== robotAtStart) return;
    this.keepError(draft, done);
    if (done) {
      this.draft = null;
      this.setNote({ kind: 'deleted' });
      this.focusResult();
    }
    await this.reload();
    if (!done || this.host.robotId !== robotAtStart || this.error) return;
    // delete answers only with the id; the plans read again say whether it
    // is gone. By id, time and days: classic_rooms renumbers ("mon-wed~2"
    // becomes "mon-wed" when its twin goes, review 2 #2). Not after a
    // failed read — the list is the old one.
    const was = draft.was;
    const still = !!was && !!this.set?.plans.some(p => draft.ids.includes(p.id)
      && p.time === was.time && p.days.length > 0 && p.days.every(d => was.days.includes(d)));
    if (still && this.note?.kind === 'deleted') {
      this.setNote({ kind: 'deleteUnconfirmed' });
      this.host.requestUpdate();
    }
  }

  /** v3.5 (P1): send the quiet hours. They are the household's, and Roomba+
   *  reads them back later, so the line above says what was sent. */
  private async saveQuiet(): Promise<void> {
    const draft = this.quietDraft;
    if (!draft || !quietReady(draft)) return;
    const robotAtStart = this.host.robotId;
    this.setNote(null);
    // Without an answer (refused, or the card moved on and forgot the call)
    // nothing is known to be sent.
    const ok = await this.host.runService('plan:quiet', 'roomba_plus', 'set_quiet_hours', { entity_id: robotAtStart, start: `${draft.start}:00`, end: `${draft.end}:00` });
    if (!ok || this.host.robotId !== robotAtStart) return;
    if (this.quietDraft === draft) this.quietDraft = null;
    const before = this.quietSent?.robot === robotAtStart ? this.quietSent.before : JSON.stringify(this.set?.quietHours ?? []);
    this.quietSent = { robot: robotAtStart, start: draft.start, end: draft.end, before, until: Date.now() + 20 * 60 * 1000 };
    this.setNote({ kind: 'quiet', start: draft.start, end: draft.end });
    this.focusResult();
    void this.reload();
  }
}
