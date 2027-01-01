/**
 * B3 (v2.1.0) — pure click-target resolver for delegated event handling.
 *
 * The card delegates all clicks to one listener on the persistent ShadowRoot.
 * That listener walks up from the clicked element to find the first matching
 * data-target, in PRIORITY ORDER, and returns an opaque action key plus the
 * matched element. Keeping this resolution pure makes the dispatch table
 * unit-testable without a DOM/custom-element harness (the card class itself
 * has no render tests).
 *
 * The priority list mirrors the original per-element handler order. Targets
 * live in disjoint subtrees except where noted in B3_DELEGATION_PLAN.md;
 * first-match-wins via closest() is correct for all real nestings.
 */

/** Action keys, one per interactive target type. */
export type ClickActionKey =
  | 'action'
  | 'attention'
  | 'room'
  | 'bar'
  | 'tab'
  | 'household-back' | 'pick-robot' | 'history-retry' | 'skip-room'
  | 'retry-rooms' | 'plan-same-day' | 'quiet-edit' | 'quiet-save' | 'quiet-cancel'
  | 'room-overlay'
  | 'close'
  | 'health-details-toggle'  | 'maint' | 'maint-done' | 'maint-later' | 'maint-snooze'
  | 'nav-details-toggle'
  | 'close-maint'
  | 'reset'
  | 'hold-action'
  | 'heatmap-cell'
  | 'close-day'
  | 'settings-toggle'
  | 'switch-entity'
  | 'lifetime-toggle'
  | 'history-tab'
  | 'fav-entity'
  | 'fav-id'
  | 'press-entity'
  | 'map-layer' | 'map-zoom' | 'map-tip'
  | 'diag-toggle'
  | 'diag-copy'
  | 'plan-retry'
  | 'plan-edit' | 'plan-new' | 'plan-day' | 'plan-enabled' | 'plan-save' | 'plan-cancel' | 'plan-delete'
  | 'plan-room' | 'plan-freq' | 'plan-wet'
  | 'explain'
  | 'replay'
  | 'map'
  // v3.2 — clean dialog and the bar under the map
  | 'clean-open' | 'clean-close' | 'clean-seg' | 'clean-tab' | 'clean-switch'
  | 'clean-move' | 'clean-focus' | 'clean-clear' | 'clean-opt' | 'clean-take' | 'clean-start';

/**
 * Priority-ordered selector → key table. The FIRST selector that the clicked
 * element (or an ancestor) matches wins. Order matches the legacy handler
 * registration order so behaviour is preserved.
 */
export const CLICK_PRIORITY: ReadonlyArray<readonly [string, ClickActionKey]> = [
  ['[data-action]', 'action'],
  ['[data-attention]', 'attention'], // v3.1 — header "⚠ n" opens Care
  ['[data-room]', 'room'],
  // v3.2 — clean dialog, the bar under the map, the Care tab's way in
  ['[data-clean-open]', 'clean-open'],
  ['[data-clean-close]', 'clean-close'],
  ['[data-clean-seg]', 'clean-seg'],
  ['[data-clean-tab]', 'clean-tab'],
  ['[data-clean-switch]', 'clean-switch'],
  ['[data-clean-move]', 'clean-move'],
  ['[data-clean-focus]', 'clean-focus'],
  ['[data-clean-clear]', 'clean-clear'],
  ['[data-clean-opt]', 'clean-opt'],
  ['[data-clean-take]', 'clean-take'],
  ['[data-clean-start]', 'clean-start'],
  ['[data-bar]', 'bar'],
  ['[data-tab]', 'tab'],
  ['[data-household-back]', 'household-back'],
  ['[data-household-robot]', 'pick-robot'],  // v3.5 — a robot's row opens it
  ['[data-robot-pick]', 'pick-robot'],       // v3.5 — the bar of robots
  ['[data-history-retry]', 'history-retry'],
  ['[data-skip-room]', 'skip-room'],         // v3.5 — second tap sends
  ['[data-retry-rooms]', 'retry-rooms'],     // v3.5 — the rooms a run left out
  ['[data-plan-same-day]', 'plan-same-day'], // v3.5 — keep both / replace
  ['[data-quiet-edit]', 'quiet-edit'],       // v3.5 — quiet hours
  ['[data-quiet-save]', 'quiet-save'],
  ['[data-quiet-cancel]', 'quiet-cancel'],
  ['[data-room-poly]', 'room-overlay'],
  ['[data-room-label]', 'room-overlay'],
  ['[data-close]', 'close'],
  ['[data-health-details-toggle]', 'health-details-toggle'],
  ['[data-nav-details-toggle]', 'nav-details-toggle'],
  ['[data-maint-done]', 'maint-done'], // v3.3 — Replaced / Cleaned (second tap sends)
  ['[data-maint-later]', 'maint-later'],   // v3.3 — Later: opens 1 day / 1 week
  ['[data-maint-snooze]', 'maint-snooze'],
  ['[data-maint]', 'maint'],
  ['[data-close-maint]', 'close-maint'],
  ['[data-reset]', 'reset'],
  ['[data-hold-action]', 'hold-action'],
  ['[data-date]', 'heatmap-cell'],
  ['[data-close-day]', 'close-day'],
  ['[data-settings-toggle]', 'settings-toggle'],
  ['[data-switch-entity]', 'switch-entity'],
  ['[data-lifetime-toggle]', 'lifetime-toggle'],
  ['[data-history-tab]', 'history-tab'],
  ['[data-fav-entity]', 'fav-entity'],
  ['[data-fav-id]', 'fav-id'],     // v3.0 B4 — roomba_plus.run_favorite
  ['[data-press-entity]', 'press-entity'], // v3.0 — Prime dock buttons (button.press)
  ['[data-map-layer]', 'map-layer'],       // v3.0 C — Map tab layer chips
  ['[data-map-tip]', 'map-tip'],           // v3.7 — a mark on a map: what it means
  ['[data-map-zoom]', 'map-zoom'],         // v3.6 — the zoom buttons under a map
  ['[data-diag-toggle]', 'diag-toggle'],   // v3.0 A4 — card diagnostics
  ['[data-diag-copy]', 'diag-copy'],
  ['[data-plan-retry]', 'plan-retry'], // v3.4 — Plan tab: load again
  ['[data-plan-edit]', 'plan-edit'],   // v3.4 b3 — a row opens its editor
  ['[data-plan-new]', 'plan-new'],
  ['[data-plan-day]', 'plan-day'],
  ['[data-plan-room]', 'plan-room'], // v3.4 b4 — a Prime plan's rooms, how often, wetness
  ['[data-plan-freq]', 'plan-freq'],
  ['[data-plan-wet]', 'plan-wet'],
  ['[data-plan-enabled]', 'plan-enabled'],
  ['[data-plan-save]', 'plan-save'],
  ['[data-plan-cancel]', 'plan-cancel'],
  ['[data-plan-delete]', 'plan-delete'],
  ['[data-explain]', 'explain'],   // v2.2.0 F1 — before nothing: mission rows have no other data-attr ancestors
  ['[data-replay]', 'replay'],     // v2.2.0 F4
  ['[data-map]', 'map'],           // v2.3.0 MISSION-MAP
];

export interface ResolvedClick {
  key: ClickActionKey;
  el: Element;
}

/**
 * Walk the priority list; return the first {key, el} whose selector the target
 * or an ancestor matches. `el` is the matched ancestor (the element carrying
 * the data attribute), not necessarily the click target.
 *
 * `start.closest` is the only DOM dependency; pass any Element. Returns null
 * when the click hit no interactive target (empty card chrome).
 */
export function resolveClick(start: Element | null): ResolvedClick | null {
  if (!start) return null;
  for (const [selector, key] of CLICK_PRIORITY) {
    const el = start.closest(selector);
    if (el) return { key, el };
  }
  return null;
}

/** Keydown-activatable roving-focus rows (Enter/Space → same as click). */
export const KEYDOWN_PRIORITY: ReadonlyArray<readonly [string, ClickActionKey]> = [
  ['[data-bar]', 'bar'],
  ['[data-maint-done]', 'maint-done'], // v3.3 — Replaced / Cleaned (second tap sends)
  ['[data-maint]', 'maint'],
  // v3.1 (U31): calendar days (SVG cells, roving tabindex) and room labels
  // on the map open by keyboard too.
  ['[data-date]', 'heatmap-cell'],
  ['[data-room-label]', 'room-overlay'],
];

export function resolveKeydownTarget(start: Element | null): ResolvedClick | null {
  if (!start) return null;
  for (const [selector, key] of KEYDOWN_PRIORITY) {
    const el = start.closest(selector);
    if (el) return { key, el };
  }
  return null;
}
