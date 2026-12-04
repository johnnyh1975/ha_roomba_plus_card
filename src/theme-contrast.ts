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
import { parseCssColor, contrastRatio, relativeLuminance, deepenForWhite, readableOn, cssRgb, WCAG_AA_TEXT_CONTRAST, Rgb } from './room-pill-palette.js';

const HA_PRIMARY: Rgb = [0x03, 0xa9, 0xf4];
const WHITE: Rgb = [255, 255, 255];

export function primarySurface(primary: string | undefined, textPrimary: string | undefined): { bg: string; fg: string } {
  const bg = parseCssColor(primary) ?? HA_PRIMARY;
  const fg = parseCssColor(textPrimary) ?? WHITE;
  if (contrastRatio(fg, bg) >= WCAG_AA_TEXT_CONTRAST) return { bg: cssRgb(bg), fg: cssRgb(fg) };
  if (relativeLuminance(fg) > 0.5) return { bg: cssRgb(deepenForWhite(bg)), fg: cssRgb(WHITE) };
  return { bg: cssRgb(bg), fg: cssRgb(readableOn(bg, fg)) };
}

/** Sets `--rpc-primary-bg` / `--rpc-primary-fg` on the card from the theme
 *  it sits in; a theme switch is picked up at the next render. */
export function applyPrimarySurface(host: HTMLElement): void {
  if (typeof getComputedStyle !== 'function') return;
  const cs = getComputedStyle(host);
  const { bg, fg } = primarySurface(cs.getPropertyValue('--primary-color'), cs.getPropertyValue('--text-primary-color'));
  if (host.style.getPropertyValue('--rpc-primary-bg') !== bg) host.style.setProperty('--rpc-primary-bg', bg);
  if (host.style.getPropertyValue('--rpc-primary-fg') !== fg) host.style.setProperty('--rpc-primary-fg', fg);
}
