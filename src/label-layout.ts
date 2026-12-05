/**
 * label-layout.ts — v3.2 (U15): room names on the map that fit.
 *
 * Up to 3.1 every room got its full label ("Bathroom / 6.0 m²") at its
 * centroid, whatever the room's size and the card's width: on a 320 px card
 * labels ran into each other and off the right edge, and a tap meant for
 * one room hit another's label. Now each label gets the richest form that
 * fits:
 *
 *   full  name and area           ┐ only if it is no wider than its room
 *   name  name alone              ┘ and overlaps no label placed before it
 *   mark  the room's icon or a dot, the name as tooltip and accessible name
 *
 * Picked rooms go first (their number must show), then larger rooms. A label
 * near the edge is moved inwards instead of being cut off. Widths are
 * estimated from the text (no layout pass): close enough to keep labels
 * apart, and the same on every render. Without a known frame width the card
 * keeps the 3.1 behaviour (every label as configured).
 */

export type LabelLevel = 'full' | 'name' | 'mark';

export interface LabelInput {
  name: string;
  /** Anchor in % of the frame. */
  x: number;
  y: number;
  /** The room's bounding box in % of the frame. */
  roomW: number;
  roomH: number;
  /** Text of the full label (with area) and of the name alone. */
  full: string;
  short: string;
  hasIcon: boolean;
  /** Place in the run, if picked: its badge widens the label. */
  picked: boolean;
}

export interface LabelPlacement {
  level: LabelLevel;
  /** Anchor x in %, moved inwards where the label would leave the frame. */
  x: number;
}

const ICON_PX = 22;
const BADGE_PX = 26;
const PAD_PX = 16;
const MARK_PX = 24;

/** Estimated width of a label in px: an average glyph ≈ 0.6 em, a little
 *  wider when picked (bold). Errs wide — a label that is shortened when it
 *  would have fitted costs less than one that runs off the map. */
export function labelWidthPx(text: string, hasIcon: boolean, picked: boolean, fontPx: number): number {
  return Math.ceil(text.length * fontPx * (picked ? 0.64 : 0.6)) + (hasIcon ? ICON_PX : 0) + (picked ? BADGE_PX : 0) + PAD_PX;
}

interface Rect { x0: number; y0: number; x1: number; y1: number }
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Where each label goes and in which form. `frameW`/`frameH` in px;
 * `startLevel` follows `map_room_labels` (`name`: never the area).
 */
export function layoutLabels(
  items: LabelInput[], frameW: number, frameH: number,
  opts: { fontPx?: number; startLevel?: 'full' | 'name' } = {},
): Map<string, LabelPlacement> {
  const fontPx = opts.fontPx ?? 12;
  const start = opts.startLevel ?? 'full';
  const out = new Map<string, LabelPlacement>();
  if (!(frameW > 0) || !(frameH > 0)) {
    for (const it of items) out.set(it.name, { level: start, x: it.x });
    return out;
  }
  const h = fontPx * 1.4 + 4;
  const order = [...items].sort((a, b) =>
    Number(b.picked) - Number(a.picked) || (b.roomW * b.roomH) - (a.roomW * a.roomH));
  const placed: Rect[] = [];
  for (const it of order) {
    const cxPx = it.x / 100 * frameW, cyPx = it.y / 100 * frameH;
    const roomWpx = it.roomW / 100 * frameW;
    const candidates: { level: LabelLevel; w: number }[] = [];
    if (start === 'full' && it.full !== it.short) candidates.push({ level: 'full', w: labelWidthPx(it.full, it.hasIcon, it.picked, fontPx) });
    candidates.push({ level: 'name', w: labelWidthPx(it.short, it.hasIcon, it.picked, fontPx) });
    let chosen: { level: LabelLevel; rect: Rect; x: number } | null = null;
    for (const c of candidates) {
      if (c.w > roomWpx * 1.1) continue;
      const x = clampCentre(cxPx, c.w, frameW);
      const rect = { x0: x - c.w / 2, y0: cyPx - h / 2, x1: x + c.w / 2, y1: cyPx + h / 2 };
      if (placed.some(p => overlaps(p, rect))) continue;
      chosen = { level: c.level, rect, x };
      break;
    }
    if (!chosen) {
      const w = it.picked ? MARK_PX + BADGE_PX - 6 : MARK_PX;
      const x = clampCentre(cxPx, w, frameW);
      chosen = { level: 'mark', rect: { x0: x - w / 2, y0: cyPx - h / 2, x1: x + w / 2, y1: cyPx + h / 2 }, x };
    }
    placed.push(chosen.rect);
    out.set(it.name, { level: chosen.level, x: chosen.x / frameW * 100 });
  }
  return out;
}

function clampCentre(cx: number, w: number, frameW: number): number {
  if (w >= frameW) return frameW / 2;
  return Math.min(Math.max(cx, w / 2 + 2), frameW - w / 2 - 2);
}
