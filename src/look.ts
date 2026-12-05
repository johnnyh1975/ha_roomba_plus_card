/**
 * look.ts — v3.3: the card's look follows Bubble Card or Mushroom.
 *
 * Next to Bubble Card or Mushroom cards the card looked like another family:
 * outlined controls in the accent colour where Bubble fills them grey and
 * Mushroom gives chips a thin neutral rim, icons without their circle.
 * Taking over the corner radii (3.3.0-b1) was not enough.
 *
 * `look` picks the family: `ha` (Home Assistant's own cards), `bubble`,
 * `mushroom`, or `auto` — the default — which goes by the theme: a theme that
 * sets Bubble Card's variables gets the Bubble look, one that sets only
 * Mushroom's the Mushroom look. A theme made for both (Bubble first, Mushroom
 * attached, as most merged themes are) gets Bubble. Installing Bubble Card or
 * Mushroom sets no variables, so with Home Assistant's default theme `auto`
 * stays `ha` and `look: bubble` / `look: mushroom` chooses it.
 *
 * The card sets `data-look` on itself; styles.ts draws each look from the
 * library's own variables, with the card's `--roomba-plus-*` first.
 */
export type Look = 'ha' | 'bubble' | 'mushroom';
export type LookSetting = 'auto' | Look;

/** Variables a Bubble Card theme sets (css-theme-ref, Bubble Card 3.4 source). */
export const BUBBLE_VARS = [
  '--bubble-main-background-color', '--bubble-border-radius', '--bubble-accent-color',
  '--bubble-icon-background-color', '--bubble-button-border-radius', '--bubble-secondary-background-color',
] as const;

/** Variables a Mushroom theme sets (Mushroom 5.4 utils/theme.ts). */
export const MUSHROOM_VARS = [
  '--mush-chip-background', '--mush-chip-border-radius', '--mush-control-border-radius',
  '--mush-icon-border-radius', '--mush-icon-size', '--mush-spacing',
  '--mush-card-primary-font-size', '--mush-rgb-state-entity',
] as const;

type StyleReader = Pick<CSSStyleDeclaration, 'getPropertyValue'>;

/** The look a theme asks for, by the variables it sets. */
export function themeLook(style: StyleReader | null | undefined): Look {
  if (!style) return 'ha';
  const set = (name: string) => style.getPropertyValue(name).trim() !== '';
  if (BUBBLE_VARS.some(set)) return 'bubble';
  if (MUSHROOM_VARS.some(set)) return 'mushroom';
  return 'ha';
}

/** The look to draw: the card's `look` option, or the theme's for `auto`
 *  and anything the card does not know. */
export function resolveLook(setting: unknown, style: StyleReader | null | undefined): Look {
  return setting === 'ha' || setting === 'bubble' || setting === 'mushroom' ? setting : themeLook(style);
}
