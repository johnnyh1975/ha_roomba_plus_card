/**
 * icons.ts — v3.1 (U37): Material Design Icons through Home Assistant's own
 * `<ha-icon>`, emoji only where that element does not exist (the card's
 * test harness, a page outside HA).
 *
 * Up to 3.0.3 every symbol was an emoji, drawn by the platform's emoji font
 * (⏸ came out as "▮" in a test browser) and unlike the rest of Home
 * Assistant. Icons are decoration: always `aria-hidden`, the text next to
 * them carries the meaning.
 */
import { html, nothing, TemplateResult } from 'lit-html';
import { esc } from './utils.js';
import { mdiToEmoji } from './const.js';

export function haIconAvailable(): boolean {
  return typeof customElements !== 'undefined' && !!customElements.get('ha-icon');
}

/** An icon for lit-html templates. */
export function icon(mdi: string, emoji: string, cls = 'rpc-icon'): TemplateResult {
  return haIconAvailable()
    ? html`<ha-icon class=${cls} icon=${mdi} aria-hidden="true"></ha-icon>`
    : html`<span class=${cls} aria-hidden="true">${emoji}</span>`;
}

/** The same for the zones still built as strings. */
export function iconHtml(mdi: string, emoji: string, cls = 'rpc-icon'): string {
  return haIconAvailable()
    ? `<ha-icon class="${esc(cls)}" icon="${esc(mdi)}" aria-hidden="true"></ha-icon>`
    : `<span class="${esc(cls)}" aria-hidden="true">${emoji}</span>`;
}

/** Battery icon in steps of ten, as HA draws it. */
export function batteryMdi(level: number, charging: boolean): string {
  const step = Math.round(Math.max(0, Math.min(100, level)) / 10) * 10;
  if (charging) return step >= 100 ? 'mdi:battery-charging-100' : step <= 0 ? 'mdi:battery-charging-outline' : `mdi:battery-charging-${step}`;
  if (step >= 100) return 'mdi:battery';
  if (step <= 0) return 'mdi:battery-outline';
  return `mdi:battery-${step}`;
}

/** A room's icon (an `mdi:` name from the integration) before its name:
 *  `ha-icon` in Home Assistant, the matching emoji elsewhere, followed by a
 *  space; '' without an icon. Hidden from screen readers — the name follows. */
export function roomIconHtml(mdi: unknown, fallbackEmoji = ''): string {
  if (typeof mdi === 'string' && /^mdi:[a-z0-9-]+$/.test(mdi) && haIconAvailable()) {
    return `<ha-icon class="rpc-room-icon" icon="${esc(mdi)}" aria-hidden="true"></ha-icon> `;
  }
  const emoji = mdiToEmoji(mdi, fallbackEmoji);
  return emoji ? `<span aria-hidden="true">${emoji}</span> ` : '';
}

/** The same for lit-html templates (v3.5). */
export function roomIcon(mdi: unknown): TemplateResult | typeof nothing {
  if (typeof mdi === 'string' && /^mdi:[a-z0-9-]+$/.test(mdi) && haIconAvailable()) {
    return html`<ha-icon class="rpc-room-icon" icon=${mdi} aria-hidden="true"></ha-icon>`;
  }
  const emoji = mdiToEmoji(mdi, '');
  return emoji ? html`<span aria-hidden="true">${emoji}</span>` : nothing;
}
