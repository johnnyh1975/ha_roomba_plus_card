/** v3.3: look.ts — whose look the card takes. */
import { describe, it, expect } from 'vitest';
import { themeLook, resolveLook } from '../src/look';

const style = (vars: Record<string, string>) => ({ getPropertyValue: (n: string) => vars[n] ?? '' });

describe('themeLook', () => {
  it('a theme with Bubble Card variables gets the Bubble look', () => {
    expect(themeLook(style({ '--bubble-icon-background-color': ' rgba(0,0,0,.08)' }))).toBe('bubble');
  });
  it('a theme with only Mushroom variables gets the Mushroom look', () => {
    expect(themeLook(style({ '--mush-chip-background': '#fff' }))).toBe('mushroom');
  });
  it('a theme made for both gets Bubble', () => {
    expect(themeLook(style({ '--mush-chip-background': '#fff', '--bubble-border-radius': '16px' }))).toBe('bubble');
  });
  it('a theme without either, or no style, stays Home Assistant', () => {
    expect(themeLook(style({ '--primary-color': '#03a9f4', '--bubble-border-radius': '  ' }))).toBe('ha');
    expect(themeLook(null)).toBe('ha');
  });
});

describe('resolveLook', () => {
  const bubbleTheme = style({ '--bubble-accent-color': '#d9bf8c' });
  it('the option wins over the theme', () => {
    expect(resolveLook('mushroom', bubbleTheme)).toBe('mushroom');
    expect(resolveLook('ha', bubbleTheme)).toBe('ha');
  });
  it('auto, no option and unknown values go by the theme', () => {
    expect(resolveLook('auto', bubbleTheme)).toBe('bubble');
    expect(resolveLook(undefined, bubbleTheme)).toBe('bubble');
    expect(resolveLook('fancy', bubbleTheme)).toBe('bubble');
  });
});
