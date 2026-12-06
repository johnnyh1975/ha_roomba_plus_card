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
import type { HomeAssistant } from './types.js';
import { esc, formatState } from './utils.js';

export function entitySelectHtml(
  hass: HomeAssistant,
  entityId: string,
  options: string[],
  opts: { labelledBy?: string; label?: string; className?: string; optionLabel?: (option: string) => string | null } = {},
): string {
  const s = hass.states[entityId];
  const current = s?.state ?? '';
  const name = opts.labelledBy ? ` aria-labelledby="${esc(opts.labelledBy)}"` : opts.label ? ` aria-label="${esc(opts.label)}"` : '';
  // A current value outside the list (unknown, a stale option) stays shown.
  const list = options.includes(current) || !current ? options : [current, ...options];
  return `<select class="rpc-select${opts.className ? ` ${opts.className}` : ''}" data-select-entity="${esc(entityId)}" data-current="${esc(current)}"${name}${s?.state === 'unavailable' ? ' disabled' : ''}>`
    + list.map(o => `<option value="${esc(o)}"${o === current ? ' selected' : ''}>${esc(opts.optionLabel?.(o) ?? formatState(hass, entityId, o))}</option>`).join('')
    + '</select>';
}
