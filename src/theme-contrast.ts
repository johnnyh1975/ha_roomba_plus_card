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

/**
 * v3.2.1: secondary text that reads. The card writes much of its content in
 * the theme's `--secondary-text-color` — the lines under the header, labels,
 * legends. Some themes make it so light that it no longer reads: a user's
 * theme had #bdbfc3 on white, 1.8:1. Where it is below 4.5:1 on the card's
 * background, it is mixed toward the theme's main text colour just enough;
 * a theme that reads keeps its colour (null). Unparseable colours: null.
 */
export function readableSecondaryText(cardBg: string | undefined, secondary: string | undefined, text: string | undefined): string | null {
  const bg = parseCssColor(cardBg);
  // v3.3: a translucent text colour (a theme's rgba(37,43,56,0.3)) is judged
  // as it shows on the card, not as if it were opaque.
  const fg = bg ? opaqueOver(secondary, bg) : undefined;
  const main = bg ? opaqueOver(text, bg) : undefined;
  if (!bg || !fg || !main) return null;
  if (contrastRatio(fg, bg) >= WCAG_AA_TEXT_CONTRAST) return null;
  for (let k = 1; k <= 20; k++) {
    const t = k / 20;
    const mixed = fg.map((c, i) => Math.round(c + (main[i] - c) * t)) as Rgb;
    if (contrastRatio(mixed, bg) >= WCAG_AA_TEXT_CONTRAST) return cssRgb(mixed);
  }
  return cssRgb(main);
}

/** The alpha of a colour as a computed value writes it (`rgba(…, a)`,
 *  `rgb(… / a)`, `#rrggbbaa`); 1 when opaque or not given. */
function alphaOf(value: string | undefined): number {
  const text = (value ?? '').trim().toLowerCase();
  const hex = /^#[0-9a-f]{6}([0-9a-f]{2})$/.exec(text);
  if (hex) return parseInt(hex[1], 16) / 255;
  const m = /^rgba?\(.*[,/]\s*([\d.]+)(%?)\s*\)$/.exec(text);
  if (m && (text.match(/[\d.]+%?/g) ?? []).length === 4) {
    const a = Number(m[1]) / (m[2] ? 100 : 1);
    return Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
  }
  return 1;
}

/** A colour as it shows over `over` (its alpha blended in), or undefined
 *  when it cannot be read. */
export function opaqueOver(value: string | undefined, over: Rgb): Rgb | undefined {
  const c = parseCssColor(value);
  if (!c) return undefined;
  const a = alphaOf(value);
  return a >= 1 ? c : c.map((v, i) => Math.round(v * a + over[i] * (1 - a))) as Rgb;
}

/** Bubble Card's dark text on a light sub-button (sub-button/styles.css
 *  `.bright-background`). */
const BUBBLE_DARK_TEXT = 'rgba(0, 0, 0, 0.65)';

/**
 * v3.3 (look): what a chip that is on looks like in the Bubble look — the
 * first colour of `candidates` that can be read (Bubble's sub-button "on"
 * colour, its accent, the primary colour), kept as it is, and a text that
 * reads on it: the theme's text-primary colour if it does, else Bubble's own
 * choice, dark (0.65 black) or white. Unlike primary buttons the surface is
 * not darkened: Bubble keeps its accent and changes the text. null when no
 * candidate can be read — the CSS then falls back to the primary colour.
 */
export function accentSurface(candidates: (string | undefined)[], textPrimary: string | undefined, cardBg: string | undefined): { bg: string; fg: string } | null {
  const under = parseCssColor(cardBg) ?? WHITE;
  const bg = candidates.map(c => opaqueOver(c, under)).find((c): c is Rgb => !!c);
  if (!bg) return null;
  const options: [string, Rgb | undefined][] = [
    [textPrimary ?? '', opaqueOver(textPrimary, bg)],
    [BUBBLE_DARK_TEXT, opaqueOver(BUBBLE_DARK_TEXT, bg)],
    [cssRgb(WHITE), WHITE],
  ];
  const ok = options.find(([, rgb]) => rgb && contrastRatio(rgb, bg) >= WCAG_AA_TEXT_CONTRAST);
  return { bg: cssRgb(bg), fg: ok ? (ok[0].startsWith('rgba') ? ok[0] : cssRgb(ok[1]!)) : cssRgb(readableOn(bg, undefined)) };
}

/** Sets `--rpc-primary-bg` / `--rpc-primary-fg` and the pill colours on the
 *  card from the theme it sits in; a theme switch is picked up at the next
 *  render. v3.2.1: a secondary text colour that would not read is replaced
 *  on `content` (the element holding the card and its dialog) — not on the
 *  host, so the theme's own value is read again at every render. */
export function applyPrimarySurface(host: HTMLElement, content?: HTMLElement): void {
  if (typeof getComputedStyle !== 'function') return;
  const cs = getComputedStyle(host);
  if (content) {
    const secondary = readableSecondaryText(
      cs.getPropertyValue('--ha-card-background') || cs.getPropertyValue('--card-background-color'),
      cs.getPropertyValue('--secondary-text-color'), cs.getPropertyValue('--primary-text-color'));
    if (secondary === null) content.style.removeProperty('--secondary-text-color');
    else if (content.style.getPropertyValue('--secondary-text-color') !== secondary) content.style.setProperty('--secondary-text-color', secondary);
    // v3.3 (T1): text in the theme's primary colour (links, the outlined
    // "Choose …", the care buttons) under the same rule — a beige primary on
    // white read at about 3:1. Where the primary itself reads, the card's own
    // mix (--rpc-blue-text in styles.ts) stays.
    const accent = readableSecondaryText(
      cs.getPropertyValue('--ha-card-background') || cs.getPropertyValue('--card-background-color'),
      cs.getPropertyValue('--primary-color'), cs.getPropertyValue('--primary-text-color'));
    if (accent === null) content.style.removeProperty('--rpc-blue-text');
    else if (content.style.getPropertyValue('--rpc-blue-text') !== accent) content.style.setProperty('--rpc-blue-text', accent);
  }
  const { bg, fg } = primarySurface(cs.getPropertyValue('--primary-color'), cs.getPropertyValue('--text-primary-color'));
  // v3.3 (look): a chip that is on takes Bubble Card's "on" colour in the
  // Bubble look (its sub-buttons: light background, else accent), with text
  // that reads on it; elsewhere the primary colour.
  const accent = accentSurface(
    ['--bubble-sub-button-light-background-color', '--bubble-accent-color', '--primary-color'].map(n => cs.getPropertyValue(n)),
    cs.getPropertyValue('--text-primary-color'),
    cs.getPropertyValue('--ha-card-background') || cs.getPropertyValue('--card-background-color'));
  if (!accent) { host.style.removeProperty('--rpc-accent-bg'); host.style.removeProperty('--rpc-accent-fg'); }
  const vars: Record<string, string> = {
    '--rpc-primary-bg': bg, '--rpc-primary-fg': fg,
    ...(accent ? { '--rpc-accent-bg': accent.bg, '--rpc-accent-fg': accent.fg } : {}),
    ...pillColours(cs.getPropertyValue('--card-background-color') || cs.getPropertyValue('--ha-card-background'),
      cs.getPropertyValue('--primary-text-color'), cs.getPropertyValue('--primary-color')),
  };
  for (const [k, v] of Object.entries(vars)) if (host.style.getPropertyValue(k) !== v) host.style.setProperty(k, v);
}
