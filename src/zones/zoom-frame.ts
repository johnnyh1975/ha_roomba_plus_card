/**
 * zoom-frame.ts — v3.6: what both maps (rooms map, coverage view) share
 * around the zoom: the frame's content element and the buttons.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { icon } from '../icons.js';
import { t } from '../i18n/index.js';
import { MAX_ZOOM, WHOLE_MAP, ZoomView, zoomStyle } from '../map-zoom.js';

/** The excerpt of a map, by the map's key; the card keeps it. */
export type ZoomOf = (map: string) => ZoomView;
export const noZoom: ZoomOf = () => WHOLE_MAP;

/** A key for the map drawn: its rooms, by number and name. A robot with two
 *  floors keeps an excerpt for each; nothing the integration publishes names
 *  the map on both generations. */
export function roomsMapKey(rooms: { id: string; name: string }[]): string {
  let h = 5381;
  for (const c of rooms.map(r => `${r.id}\n${r.name}`).sort().join('\t')) h = (h * 33 ^ c.codePointAt(0)!) >>> 0;
  return `rooms:${h.toString(36)}`;
}

/** The map's content. `live`: a gesture writes the style itself. */
export function zoomContent(view: ZoomView, content: unknown): TemplateResult {
  return html`<div class="rpc-map-content" style=${live(zoomStyle(view))}>${content}</div>`;
}

/** − and +, and back to the whole map before them, so that + stays where it
 *  is when that button comes and goes. aria-disabled, not disabled: a button
 *  that reaches its end keeps the keyboard focus. */
export function zoomButtons(map: string, view: ZoomView, lang: string): TemplateResult {
  const button = (what: 'reset' | 'out' | 'in', mdi: string, emoji: string, label: string, off: boolean) => html`<button
    class="rpc-map-zoom-btn" data-map-zoom=${what} data-zoom-map=${map} aria-label=${label} title=${label}
    aria-disabled=${off ? 'true' : nothing}>${icon(mdi, emoji)}</button>`;
  return html`<div class="rpc-map-zoom" role="group" aria-label=${t(lang, 'map.zoom')}>
    ${view.z > 1 ? button('reset', 'mdi:fit-to-page-outline', '⤢', t(lang, 'map.zoomReset'), false) : nothing}
    ${button('out', 'mdi:minus', '−', t(lang, 'map.zoomOut'), view.z <= 1)}
    ${button('in', 'mdi:plus', '+', t(lang, 'map.zoomIn'), view.z >= MAX_ZOOM)}
  </div>`;
}

/** On a touch screen only (styles): why one finger does not move the map. */
export function zoomHint(view: ZoomView, lang: string): TemplateResult | typeof nothing {
  return view.z > 1 ? html`<div class="rpc-coverage-updated rpc-map-zoom-hint">${t(lang, 'map.zoomHint')}</div>` : nothing;
}
