/**
 * theme-contrast.ts — v3.1 (U34, B8): readable text on the theme's primary
 * colour.
 *
 * Primary buttons and selected chips draw `--text-primary-color` on
 * `--primary-color`. In Home Assistant's default theme that is white on
 * #03a9f4: 2.6:1, below the 4.5:1 text needs. Up to 3.0.3 the card even
 * hard-coded #fff there. The theme's pair is kept where it reads; where it
 * does not, a light text keeps its colour and the surface is darkened in its
 * own hue just enough (`deepenForWhite`), a dark text gets black or white,
 * whichever reads. The arithmetic is the fork's `room-pill-palette.ts`.
 */
import { parseCssColor, contrastRatio, relativeLuminance, deepenForWhite, readableOn, cssRgb, resolveRoomPillPalette, WCAG_AA_TEXT_CONTRAST, Rgb } from './room-pill-palette.js';

const HA_PRIMARY: Rgb = [0x03, 0xa9, 0xf4];
const WHITE: Rgb = [255, 255, 255];

export function primarySurface(primary: string | undefined, textPrimary: string | undefined): { bg: string; fg: string } {
  const bg = parseCssColor(primary) ?? HA_PRIMARY;
  const fg = parseCssColor(textPrimary) ?? WHITE;
  if (contrastRatio(fg, bg) >= WCAG_AA_TEXT_CONTRAST) return { bg: cssRgb(bg), fg: cssRgb(fg) };
  if (relativeLuminance(fg) > 0.5) return { bg: cssRgb(deepenForWhite(bg)), fg: cssRgb(WHITE) };
  return { bg: cssRgb(bg), fg: cssRgb(readableOn(bg, fg)) };
}

/**
 * v3.2 (X2): the colours of a picked room's pill — its name on the card's
 * background, and the number on a badge in the theme's primary colour —
 * resolved with the fork's `resolveRoomPillPalette` so both read at 4.5:1.
 * `badgeRing` is a box-shadow that sets the badge off a pill body it would
 * otherwise blend into (below 3:1), or `none`.
 */
export function pillColours(cardBg: string | undefined, text: string | undefined, primary: string | undefined): Record<string, string> {
  const p = resolveRoomPillPalette({ background: cardBg ?? '', text: text ?? '', badge: primary ?? '' });
  return {
    '--rpc-pill-bg': cssRgb(p.background),
    '--rpc-pill-text': cssRgb(p.text),
    '--rpc-pill-badge': cssRgb(p.badge),
    '--rpc-pill-badge-text': cssRgb(p.badgeText),
    '--rpc-pill-badge-ring': p.badgeRing ? `0 0 0 1px ${cssRgb(p.text)}` : 'none',
  };
}

/** Sets `--rpc-primary-bg` / `--rpc-primary-fg` and the pill colours on the
 *  card from the theme it sits in; a theme switch is picked up at the next
 *  render. */
export function applyPrimarySurface(host: HTMLElement): void {
  if (typeof getComputedStyle !== 'function') return;
  const cs = getComputedStyle(host);
  const { bg, fg } = primarySurface(cs.getPropertyValue('--primary-color'), cs.getPropertyValue('--text-primary-color'));
  const vars: Record<string, string> = {
    '--rpc-primary-bg': bg, '--rpc-primary-fg': fg,
    ...pillColours(cs.getPropertyValue('--card-background-color') || cs.getPropertyValue('--ha-card-background'),
      cs.getPropertyValue('--primary-text-color'), cs.getPropertyValue('--primary-color')),
  };
  for (const [k, v] of Object.entries(vars)) if (host.style.getPropertyValue(k) !== v) host.style.setProperty(k, v);
}
