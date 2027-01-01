/**
 * focus-key.ts — which control has the focus, so that it is found again
 * after a render.
 */
/** Attributes that name a control across re-renders (U30). */
const FOCUS_KEYS = [
  'data-tab', 'data-date', 'data-room-label', 'data-room', 'data-bar', 'data-maint', 'data-maint-done', 'data-maint-later', 'data-maint-snooze', 'data-reset',
  'data-action', 'data-switch-entity', 'data-select-entity', 'data-history-tab',
  'data-map-layer', 'data-map-zoom', 'data-map-tip', 'data-maint-item', 'data-fav-id', 'data-fav-entity', 'data-press-entity', 'data-explain', 'data-replay',
  'data-map', 'data-settings-toggle', 'data-health-details-toggle', 'data-nav-details-toggle',
  'data-lifetime-toggle', 'data-diag-toggle', 'data-diag-copy', 'data-plan-retry',
  'data-plan-edit', 'data-plan-new', 'data-plan-day', 'data-plan-enabled', 'data-plan-save', 'data-plan-delete', 'data-plan-time',
  'data-plan-room', 'data-plan-freq', 'data-plan-wet', 'data-plan-name', 'data-attention', 'data-household-back',
  'data-robot-select', 'data-robot-pick', 'data-household-robot', 'data-history-retry', 'data-skip-room', 'data-retry-rooms', 'data-plan-same-day', 'data-quiet-edit', 'data-quiet-save', 'data-quiet-cancel', 'data-close', 'data-close-day', 'data-close-maint', 'data-hold-action',
  'data-clean-seg', 'data-clean-tab', 'data-clean-focus', 'data-clean-move', 'data-clean-opt', 'data-clean-open',
];

/** A selector that finds the focused control again after a re-render. */
export function focusKey(el: Element | null): string | null {
  if (!el) return null;
  for (const a of FOCUS_KEYS) {
    if (!el.hasAttribute(a)) continue;
    const v = el.getAttribute(a) ?? '';
    return v === '' ? `[${a}]` : `[${a}="${v.replace(/["\\]/g, '\\$&')}"]`;
  }
  return null;
}
