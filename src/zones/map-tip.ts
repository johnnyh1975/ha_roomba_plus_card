/**
 * map-tip.ts — v3.7: what a mark on a map means, for a finger and the
 * keyboard too. A mark is a button; its text shows in a line under the map.
 * One mark is open at a time (the card keeps its id); the text comes from
 * what is drawn now, so a mark that is gone says nothing any more.
 */
import { html, nothing, TemplateResult } from 'lit-html';

type Part = TemplateResult | typeof nothing | string;

/** The square that stands for a possible piece of furniture. */
export const FURNITURE = html`<span class="rpc-furniture-shadow" aria-hidden="true"></span>`;

export class MapTips {
  private openText: string | null = null;
  private any = false;
  constructor(private readonly map: string, private readonly open: string | null | undefined) {}

  /** One mark. `id` tells it apart on this map. */
  mark(id: string, text: string, cls: string, style: string, content: Part): TemplateResult {
    const key = `${this.map}:${id}`, open = this.open === key;
    this.any = true;
    if (open) this.openText = text;
    return html`<button class="${cls} rpc-map-mark${open ? ' rpc-map-mark--open' : ''}" style=${style} data-map-tip=${key}
      aria-label=${text} title=${text} aria-pressed=${open ? 'true' : 'false'}>${content}</button>`;
  }

  /** The line under the map: `more` (about the rooms picked), then the mark tapped. */
  line(more: readonly string[] = []): TemplateResult | typeof nothing {
    if (!this.any && !more.length) return nothing;
    return html`<div class="rpc-map-tip" role="status">${[...more, ...(this.openText ? [this.openText] : [])].map(x => html`<div>${x}</div>`)}</div>`;
  }
}
