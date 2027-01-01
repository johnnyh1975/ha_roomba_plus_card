/**
 * clean-dialog.ts — v3.2 (R1–R3): the one place to put a clean together.
 *
 * Three tabs: Rooms (tap order = clean order, Classic zones under their
 * room, Prime zones as their own group), Favourites (a tap starts) and
 * Suggestions (the integration chooses; overdue rooms can be taken over).
 * Options apply to this run only. Before Start: what blocks, what warns,
 * and how long it will take (`plan_clean`).
 *
 * A native `<dialog>` in lit-html: the shell opens it with `showModal()`
 * (focus inside, Esc closes) and gives focus back to the control that
 * opened it. Clicks go through the card's delegated handler
 * (`data-clean-*` attributes), like every other control.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import type { CleanDraft, Picked } from '../clean-draft.js';
import { pickedList, request } from '../clean-draft.js';
import type { CleanOptionsRole, CleaningMode, ReadinessRole, ConnectivityRole, SegmentsRole, Segment } from '../robot-model.js';
import type { FavoriteItem } from '../favorites.js';
import type { OpsView } from '../header.js';
import { t } from '../i18n/index.js';
import { icon } from '../icons.js';
import { mdiToEmoji } from '../const.js';
import { areaTextM2 } from '../values.js';

/** What `plan_clean` answered for the current selection. */
export interface PlanView {
  loading: boolean;
  totalSec: number | null;
  end: string | null;
  withoutEstimate: string[];
  /** I34: the battery the selection needs by `min_battery: auto`'s rule;
   *  null where Roomba+ does not know (or is older). */
  batteryNeeded: number | null;
}

export interface CleanDialogProps {
  lang: string;
  locale: string;
  timeZone?: string;
  entityId: string;
  robotLabel: string;
  draft: CleanDraft;
  segs: SegmentsRole;
  run: CleanOptionsRole['run'];
  readiness: ReadinessRole;
  connectivity: ConnectivityRole;
  favorites: FavoriteItem[];
  canRepeat: boolean;
  overdue: string[];
  /** The Care block of the integration exists (rooms overdue / dirty). */
  hasSuggestions: boolean;
  plan: PlanView | null;
  /** Areas in m² (else ft²). */
  areaMetric: boolean;
  /** `show_rooms: false`: no Rooms tab, unless there is nothing else. */
  hideRooms?: boolean;
  /** Battery level now, for "start when the battery covers it". */
  battery: number | null;
  /** The vacuum is on its dock (`docked`): only there does it charge. */
  docked: boolean;
  /** The readiness sensor's reason in the integration's words, for a
   *  robot that reports it is not ready. */
  notReadyText?: string | null;
  ops: OpsView;
  confirmPending: string | null;
}

export const CLEAN_RUN_OP = 'clean-run';

/**
 * I34: whether the dialog offers "Start: when the battery covers it". Only
 * where it changes something and Roomba+ can do it: it can wait and cancel
 * (`waiting_start` on the vacuum), `plan_clean` knows what the rooms need,
 * and the battery is below that. Where Roomba+ knows nothing, `min_battery:
 * auto` would be refused; where the battery is enough, it starts at once.
 * Only on the dock: a robot idle in a room or in a mission does not charge.
 */
export function waitOffered(p: { plan: PlanView | null; battery: number | null; readiness: ReadinessRole; docked: boolean }): number | null {
  const need = p.plan && !p.plan.loading ? p.plan.batteryNeeded : null;
  return p.docked && p.readiness.canWait && need !== null && p.battery !== null && p.battery < need ? need : null;
}

/**
 * Whether a chosen "when the battery covers it" still counts: not only while
 * it is offered. The estimate is asked for anew after every change of the
 * rooms, and may fail; a start then must not turn into one at once. Roomba+
 * works out the need itself, and refuses with a reason where it cannot.
 */
export function waitKept(p: Parameters<typeof waitOffered>[0], chosen: boolean): boolean {
  if (!chosen || !p.docked || !p.readiness.canWait) return false;
  const need = p.plan && !p.plan.loading ? p.plan.batteryNeeded : null;
  return need === null || p.battery === null || p.battery < need;
}

const MODE_KEY: Record<CleaningMode, Parameters<typeof t>[1]> = {
  vacuum: 'clean.modeVacuum', mop: 'clean.modeMop',
  vacuum_and_mop: 'clean.modeBoth', vacuum_then_mop: 'clean.modeThen',
};

/** What stops a start, and what only warns. */
export function precheck(p: Pick<CleanDialogProps, 'lang' | 'readiness' | 'connectivity' | 'draft' | 'run'> & { notReadyText?: string | null }): { block: string | null; warn: string[] } {
  const { lang, readiness, connectivity, draft } = p;
  if (connectivity.state === 'no_contact' || connectivity.state === 'robot_offline') {
    return { block: t(lang, 'header.stateNoContact'), warn: [] };
  }
  if (readiness.startBlock && readiness.startBlock.availableModes.length === 0) {
    return { block: readiness.startBlock.reason ?? t(lang, 'header.startBlocked'), warn: [] };
  }
  const warn: string[] = [];
  if (readiness.bin === 'full') warn.push(t(lang, 'header.binFull'));
  if (readiness.bin === 'missing') warn.push(t(lang, 'header.binMissing'));
  if (readiness.startQueued) warn.push(t(lang, 'header.startQueuedNoNames'));
  if (readiness.handoff === 'map') warn.push(t(lang, 'clean.mapWork'));
  if (readiness.handoff === 'settle') warn.push(t(lang, 'clean.readySoon'));
  if (readiness.handoff === 'robot') warn.push(p.notReadyText || t(lang, 'header.robotNotReady'));
  // I34: a new start replaces a waiting one (or ends it by starting).
  if (readiness.waitingStart) warn.push(t(lang, 'clean.replacesWaiting'));
  const modes = readiness.startBlock?.availableModes ?? [];
  if (readiness.startBlock && modes.length > 0) {
    const wantsMop = draft.options.mode === 'mop' || draft.options.mode === 'vacuum_and_mop' || draft.options.mode === 'vacuum_then_mop';
    if (wantsMop && !modes.includes('mop')) warn.push(t(lang, 'header.onlyVacuumPossible'));
  }
  return { block: null, warn };
}

/** "Kitchen, Hall clean" / "Kitchen, Hall +2 clean". */
export function startLabel(names: string[], lang: string): string {
  if (names.length === 0) return t(lang, 'clean.startNothing');
  const shown = names.length <= 2 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
  return t(lang, 'clean.startNamed', { names: shown });
}

function formatDuration(sec: number, lang: string): string {
  const min = Math.max(1, Math.round(sec / 60));
  return min < 60 ? t(lang, 'clean.durationMin', { min }) : t(lang, 'clean.durationHours', { h: Math.floor(min / 60), min: min % 60 });
}

function formatEnd(iso: string, locale: string, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) }).format(new Date(iso));
  } catch { return iso; }
}

const badge = (n: number | null): TemplateResult =>
  html`<span class="rpc-clean-badge${n === null ? ' rpc-clean-badge--empty' : ''}" aria-hidden="true">${n ?? ''}</span>`;

function segmentRow(seg: Segment, n: number | null, { lang, areaMetric }: CleanDialogProps): TemplateResult {
  const picked = n !== null;
  const areaSaid = seg.areaM2 !== null ? areaTextM2(seg.areaM2, areaMetric, lang) : '';
  const area = areaSaid ? html`<span class="rpc-clean-area">${areaSaid}</span>` : nothing;
  const name = `${seg.kind === 'zone' && seg.parent ? `${t(lang, 'clean.zonePrefix')} ` : ''}${seg.name}`;
  // v3.7: the label says all the row shows.
  const said = [name, areaSaid].filter(Boolean).join(', ');
  const glyph = seg.icon ? mdiToEmoji(seg.icon, '') : '';
  return html`
    <li class="rpc-clean-row${seg.kind === 'zone' && seg.parent ? ' rpc-clean-row--sub' : ''}">
      <button class="rpc-clean-seg${picked ? ' rpc-clean-seg--on' : ''}" data-clean-seg=${seg.key}
              aria-pressed=${picked ? 'true' : 'false'}
              aria-label=${picked ? t(lang, 'clean.segPicked', { name: said, n: n! }) : said}>
        ${badge(n)}
        ${seg.icon ? icon(seg.icon, glyph || '•', 'rpc-clean-icon') : nothing}
        <span class="rpc-clean-name">${name}</span>
        ${area}
      </button>
    </li>`;
}

function roomsTab(p: CleanDialogProps, picked: Picked[]): TemplateResult {
  const { lang, segs, draft } = p;
  const num = new Map(picked.map(x => [x.key, x.n]));
  const rooms = segs.segments.filter(s => s.kind === 'room' || (segs.zonesWithRooms && s.parent));
  const zones = segs.segments.filter(s => s.kind === 'zone' && !(segs.zonesWithRooms && s.parent));
  const stale = picked.filter(x => !x.segment);
  const pendingName = draft.pendingSwitch ? segs.segments.find(s => s.key === draft.pendingSwitch)?.name : null;
  if (segs.segments.length === 0) return html`<p class="rpc-clean-empty">${t(lang, 'clean.noRooms')}</p>`;
  return html`
    <ul class="rpc-clean-list" aria-label=${t(lang, 'clean.tabRooms')}>
      ${rooms.map(s => segmentRow(s, num.get(s.key) ?? null, p))}
    </ul>
    ${zones.length ? html`
      <div class="rpc-clean-group">${t(lang, 'clean.zones')}</div>
      <ul class="rpc-clean-list" aria-label=${t(lang, 'clean.zones')}>
        ${zones.map(s => segmentRow(s, num.get(s.key) ?? null, p))}
      </ul>` : nothing}
    ${stale.length ? html`<p class="rpc-clean-stale">${t(lang, 'clean.stale', { count: stale.length })}</p>` : nothing}
    ${pendingName ? html`
      <div class="rpc-clean-switch" role="alert">
        <span>${t(lang, 'clean.switchKind', { name: pendingName })}</span>
        <button class="rpc-btn" data-clean-switch="yes">${t(lang, 'clean.switchYes')}</button>
        <button class="rpc-btn rpc-btn-quiet" data-clean-switch="no">${t(lang, 'clean.switchNo')}</button>
      </div>` : nothing}
    ${picked.length ? html`
      <div class="rpc-clean-order">
        <span class="rpc-clean-order-label" id="rpc-clean-order-label">${t(lang, 'clean.order')}</span>
        <ol class="rpc-clean-order-list" aria-labelledby="rpc-clean-order-label">
          ${picked.map(x => html`<li><button class="rpc-clean-chip${x.key === draft.focus ? ' rpc-clean-chip--focus' : ''}${x.segment ? '' : ' rpc-clean-chip--stale'}"
              data-clean-focus=${x.key} aria-current=${x.key === draft.focus ? 'true' : 'false'}>
              ${badge(x.n)}${x.segment?.name ?? t(lang, 'clean.gone')}</button></li>`)}
        </ol>
        <span class="rpc-clean-moves">
        <button class="rpc-btn rpc-btn-quiet rpc-clean-move" data-clean-move="-1" aria-label=${t(lang, 'clean.moveUp')}
          aria-disabled=${!draft.focus || draft.picked.indexOf(draft.focus) <= 0 ? 'true' : nothing}>${icon('mdi:arrow-up', '↑')}</button>
        <button class="rpc-btn rpc-btn-quiet rpc-clean-move" data-clean-move="1" aria-label=${t(lang, 'clean.moveDown')}
          aria-disabled=${!draft.focus || draft.picked.indexOf(draft.focus) >= draft.picked.length - 1 ? 'true' : nothing}>${icon('mdi:arrow-down', '↓')}</button>
        </span>
      </div>` : nothing}
    ${optionsBlock(p)}`;
}

const SUCTION_KEY: Record<string, Parameters<typeof t>[1]> = {
  low: 'clean.suctionLow', light: 'clean.suctionLight', normal: 'clean.suctionNormal', deep: 'clean.suctionDeep',
};
const suctionText = (lang: string, o: string) => SUCTION_KEY[o] ? t(lang, SUCTION_KEY[o]) : o;

function chips<T extends string>(label: string, id: string, values: { v: T | null; text: string }[], current: T | null, attr: string): TemplateResult {
  return html`
    <div class="rpc-clean-option" role="group" aria-labelledby=${id}>
      <span class="rpc-clean-option-label" id=${id}>${label}</span>
      ${values.map(({ v, text }) => html`<button class="rpc-pass-chip${current === v ? ' rpc-pass-chip--selected' : ''}"
          data-clean-opt=${attr} data-clean-val=${v ?? ''} aria-pressed=${current === v ? 'true' : 'false'}>${text}</button>`)}
    </div>`;
}

function optionsBlock(p: CleanDialogProps): TemplateResult {
  const { lang, run, draft } = p;
  const asSet = (now: string | null) => now ? t(lang, 'clean.asSetNamed', { value: now }) : t(lang, 'clean.asSet');
  const modeNow = run.currentMode ? t(lang, MODE_KEY[run.currentMode]) : null;
  // v3.4 b4: the mode this run cleans in decides what else fits — no
  // wetness when it only vacuums, no suction when it only mops.
  const mode = draft.options.mode ?? run.currentMode;
  return html`
    ${run.modes.length ? chips(t(lang, 'clean.mode'), 'rpc-clean-mode',
      [{ v: null, text: asSet(modeNow) }, ...run.modes.map(m => ({ v: m, text: t(lang, MODE_KEY[m]) }))],
      draft.options.mode, 'mode') : nothing}
    ${run.twoPass ? chips(t(lang, 'clean.passes'), 'rpc-clean-passes',
      [{ v: null, text: asSet(run.twoPassNow === null ? null : run.twoPassNow ? '2×' : '1×') }, { v: 'true' as const, text: '2×' }],
      draft.options.twoPass ? 'true' : null, 'twoPass') : nothing}
    ${run.suction && mode !== 'mop' ? chips(t(lang, 'clean.suction'), 'rpc-clean-suction',
      [{ v: null, text: asSet(run.suction.now ? suctionText(lang, run.suction.now) : null) },
        ...run.suction.options.map(o => ({ v: o, text: suctionText(lang, o) }))],
      draft.options.suction, 'suction') : nothing}
    ${run.wetness && mode !== 'vacuum' ? chips(t(lang, 'clean.wetness'), 'rpc-clean-wetness',
      [{ v: null, text: asSet(run.wetnessNow) },
        ...(['1', '2', '3'] as const).slice(0, run.wetnessLevels).map(v => ({ v, text: v }))],
      draft.options.wetness, 'wetness') : nothing}
    ${run.smartScrub ? chips(t(lang, 'clean.smartScrub'), 'rpc-clean-scrub',
      [{ v: null, text: t(lang, 'clean.asSet') }, { v: 'true' as const, text: t(lang, 'settings.on') }],
      draft.options.smartScrub ? 'true' : null, 'smartScrub') : nothing}`;
}

function favoritesTab(p: CleanDialogProps): TemplateResult {
  const { lang, favorites, canRepeat, ops } = p;
  if (favorites.length === 0 && !canRepeat) return html`<p class="rpc-clean-empty">${t(lang, 'clean.noFavorites')}</p>`;
  const keyOf = (f: FavoriteItem) => f.favoriteId !== undefined ? 'favorite' : `press:${f.entityId}`;
  // Each of these starts at once: a second one waits for the answer.
  const starting = ops.pending('repeat-last') || favorites.some(f => ops.pending(keyOf(f)));
  return html`
    <ul class="rpc-clean-list">
      ${canRepeat ? html`<li><button class="rpc-clean-seg" data-action="repeat-last" ?disabled=${starting} aria-busy=${ops.busy('repeat-last') ? 'true' : 'false'}>
          ${icon('mdi:history', '↩')}<span class="rpc-clean-name">${t(lang, 'roomSelector.repeatLast')}</span></button></li>` : nothing}
      ${favorites.map(f => {
        const key = keyOf(f);
        return html`<li><button class="rpc-clean-seg" ?disabled=${starting} aria-busy=${ops.busy(key) ? 'true' : 'false'}
            data-fav-id=${f.favoriteId ?? nothing} data-fav-entity=${f.favoriteId === undefined ? f.entityId ?? '' : nothing}>
            ${icon('mdi:star-outline', '★')}<span class="rpc-clean-name">${f.name}</span></button></li>`;
      })}
    </ul>`;
}

function suggestionsTab(p: CleanDialogProps): TemplateResult {
  const { lang, overdue, hasSuggestions, confirmPending, ops } = p;
  const busy = (k: string) => ops.busy(`reset:${k}`);
  if (!hasSuggestions) return html`<p class="rpc-clean-empty">${t(lang, 'clean.noSuggestions')}</p>`;
  const confirming = confirmPending === 'auto-clean-dirty';
  return html`
    <div class="rpc-clean-suggestion">
      <div class="rpc-clean-suggestion-title">${t(lang, 'clean.overdueTitle')}</div>
      <div class="rpc-clean-suggestion-text">${overdue.length ? overdue.join(', ') : t(lang, 'health.allRoomsInRhythm')}</div>
      ${overdue.length ? html`
        <button class="rpc-btn${busy('overdue-clean') ? ' rpc-btn-loading' : ''}" data-reset="overdue-clean" data-service="clean_overdue_rooms"
          ?disabled=${ops.pending('reset:overdue-clean')} aria-busy=${busy('overdue-clean') ? 'true' : 'false'}>${startLabel(overdue, lang)}</button>
        <button class="rpc-btn rpc-btn-quiet" data-clean-take="overdue">${t(lang, 'clean.takeOver')}</button>` : nothing}
    </div>
    <div class="rpc-clean-suggestion">
      <div class="rpc-clean-suggestion-title">${t(lang, 'clean.dirtyTitle')}</div>
      <div class="rpc-clean-suggestion-text">${t(lang, 'clean.dirtyText')}</div>
      <button class="rpc-btn${busy('auto-clean-dirty') ? ' rpc-btn-loading' : ''}" data-reset="auto-clean-dirty" data-service="auto_clean_dirty_rooms"
        ?disabled=${ops.pending('reset:auto-clean-dirty')} aria-busy=${busy('auto-clean-dirty') ? 'true' : 'false'}>
        ${confirming ? t(lang, 'health.autoCleanDirtyConfirm') : t(lang, 'health.autoCleanDirtyBtn')}</button>
    </div>`;
}

/** Whether a failed operation was started from this tab (its reason is
 *  shown there; the header shows the rest). */
export function tabOwnsOp(tab: CleanDraft['tab'], key: string): boolean {
  if (tab === 'favorites') return key === 'favorite' || key === 'repeat-last' || key.startsWith('press:');
  if (tab === 'suggestions') return key === 'reset:overdue-clean' || key === 'reset:auto-clean-dirty';
  return key === CLEAN_RUN_OP;
}

export function renderCleanDialog(p: CleanDialogProps): TemplateResult {
  const { lang, draft, segs, ops } = p;
  const picked = pickedList(draft, segs.segments);
  const req = request(draft, segs.segments, p.entityId, segs.zonesWithRooms);
  const check = precheck(p);
  const busy = ops.busy(CLEAN_RUN_OP);
  const pending = ops.pending(CLEAN_RUN_OP);
  const err = ops.error();
  const tab = (id: CleanDraft['tab'], key: Parameters<typeof t>[1]) => html`
    <button class="rpc-clean-tab${draft.tab === id ? ' rpc-clean-tab--on' : ''}" data-clean-tab=${id}
      aria-pressed=${draft.tab === id ? 'true' : 'false'}>${t(lang, key)}</button>`;
  const plan = p.plan;
  const waitNeed = req?.service === 'clean_room' ? waitOffered(p) : null;
  const waitShown = waitNeed !== null || (req?.service === 'clean_room' && waitKept(p, !!draft.options.waitBattery));
  return html`
    <div class="rpc-clean-form">
      <div class="rpc-clean-head">
        <h2 class="rpc-clean-title" id="rpc-clean-title">${t(lang, 'clean.title', { robot: p.robotLabel })}</h2>
        <button class="rpc-clean-close" data-clean-close aria-label=${t(lang, 'clean.close')}>${icon('mdi:close', '✕')}</button>
      </div>
      <div class="rpc-clean-tabs" role="group" aria-label=${t(lang, 'clean.source')}>
        ${p.hideRooms && draft.tab !== 'rooms' ? nothing : tab('rooms', 'clean.tabRooms')}${tab('favorites', 'clean.tabFavorites')}${tab('suggestions', 'clean.tabSuggestions')}
      </div>
      <div class="rpc-clean-body">
        ${draft.tab === 'rooms' ? roomsTab(p, picked) : draft.tab === 'favorites' ? favoritesTab(p) : suggestionsTab(p)}
      </div>
      ${draft.tab !== 'rooms' && err && tabOwnsOp(draft.tab, err.key)
        ? html`<div class="rpc-send-error" role="alert">${err.message}</div>` : nothing}
      ${draft.tab === 'rooms' ? html`
        <div class="rpc-clean-foot">
          ${check.block ? html`<div class="rpc-clean-block" role="alert">${check.block}</div>` : nothing}
          ${check.warn.map(w => html`<div class="rpc-clean-warn">${icon('mdi:alert', '⚠')}${w}</div>`)}
          ${req && plan ? html`<div class="rpc-clean-plan" aria-live="polite">${plan.loading ? t(lang, 'clean.planLoading')
            : plan.totalSec !== null ? (plan.end
              ? t(lang, 'clean.planWithEnd', { duration: formatDuration(plan.totalSec, lang), end: formatEnd(plan.end, p.locale, p.timeZone) })
              : formatDuration(plan.totalSec, lang)) : nothing}
            ${!plan.loading && plan.withoutEstimate.length ? html`<span class="rpc-clean-plan-note">${t(lang, 'clean.planWithout', { rooms: plan.withoutEstimate.join(', ') })}</span>` : nothing}
          </div>` : nothing}
          ${waitShown ? html`
            ${waitNeed !== null ? html`<div class="rpc-clean-plan-note">${t(lang, 'clean.batteryNeed', { needed: waitNeed, battery: p.battery ?? '' })}</div>` : nothing}
            ${chips(t(lang, 'clean.startWhen'), 'rpc-clean-wait',
              [{ v: null, text: t(lang, 'clean.startNow') }, { v: 'true' as const, text: t(lang, 'clean.startCharged') }],
              draft.options.waitBattery ? 'true' : null, 'waitBattery')}` : nothing}
          ${err && err.key === CLEAN_RUN_OP ? html`<div class="rpc-send-error" role="alert">${err.message}</div>`
            : ops.slow(CLEAN_RUN_OP) ? html`<div class="rpc-send-waiting">${t(lang, 'card.stillWaiting')}</div>` : nothing}
          <div class="rpc-clean-actions">
            ${picked.length ? html`<button class="rpc-btn rpc-btn-quiet" data-clean-clear>${t(lang, 'clean.clear')}</button>` : nothing}
            <button class="rpc-btn rpc-btn-primary${busy ? ' rpc-btn-loading' : ''}" data-clean-start
              ?disabled=${!req || !!check.block || pending} aria-busy=${busy ? 'true' : 'false'}>
              ${icon('mdi:play', '▶')}<span>${startLabel(req?.names ?? [], lang)}</span>
            </button>
          </div>
        </div>` : nothing}
    </div>`;
}
