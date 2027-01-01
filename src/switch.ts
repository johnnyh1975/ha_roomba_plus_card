/**
 * switch.ts — v3.7: how every switch of the card looks: a drawn switch whose
 * knob moves, and the word. Goes into a `role="switch"` button; the button
 * says on or off to a screen reader, so the drawing is hidden from it.
 */
import { html, TemplateResult } from 'lit-html';
import { t } from './i18n/index.js';

export const switchFace = (on: boolean, lang: string): TemplateResult => html`<span
  class="rpc-switch${on ? ' rpc-switch--on' : ''}" aria-hidden="true"></span>${t(lang, on ? 'settings.on' : 'settings.off')}`;

/** In place of a switch whose state nobody knows: neither "On" nor "Off". */
export const switchAway = (lang: string): TemplateResult => html`<span class="rpc-switch-away">${t(lang, 'header.stateUnavailable')}</span>`;
