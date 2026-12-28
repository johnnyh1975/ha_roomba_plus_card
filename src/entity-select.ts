/**
 * entity-select.ts — v3.2 (U16): a select entity as a real `<select>`.
 *
 * Up to 3.1 the floor on the map, carpet boost and the passes setting were
 * buttons with "▼" that stepped to the next option on every tap — they
 * looked like menus and were not: with three floors it took two taps, and a
 * tap meant to open a list changed the setting. A native `<select>` is a
 * menu on every platform (the phone's own picker in the apps), reachable by
 * keyboard and named by its label.
 *
 * The card's change handler sends `select.select_option`; on a refusal it
 * puts the select back on the robot's value (`data-current`).
 */
import { html, nothing, TemplateResult } from 'lit-html';
import type { HomeAssistant } from './types.js';
import { formatState } from './utils.js';

export function entitySelect(
  hass: HomeAssistant,
  entityId: string,
  options: string[],
  opts: { labelledBy?: string; label?: string; className?: string; optionLabel?: (option: string) => string | null } = {},
): TemplateResult {
  const s = hass.states[entityId];
  const current = s?.state ?? '';
  // A current value outside the list (unknown, a stale option) stays shown.
  const list = options.includes(current) || !current ? options : [current, ...options];
  // `.selected` beside the attribute: an option someone picked no longer
  // follows it, and the entity coming back to that option would not show.
  return html`<select class="rpc-select${opts.className ? ` ${opts.className}` : ''}" data-select-entity=${entityId} data-current=${current}
    aria-labelledby=${opts.labelledBy ?? nothing} aria-label=${opts.labelledBy ? nothing : opts.label ?? nothing} ?disabled=${s?.state === 'unavailable'}>${
    list.map(o => html`<option value=${o} ?selected=${o === current} .selected=${o === current}>${opts.optionLabel?.(o) ?? formatState(hass, entityId, o)}</option>`)}</select>`;
}
