// @vitest-environment happy-dom
/**
 * theme-contrast.ts — v3.2.1: secondary text that reads. (primarySurface and
 * pillColours are tested with the palette they use, room-pill-palette.test.ts.)
 */
import { describe, it, expect } from 'vitest';
import { readableSecondaryText, applyPrimarySurface } from '../src/theme-contrast';
import { contrastRatio, parseCssColor } from '../src/room-pill-palette';

const ratio = (fg: string, bg: string) => contrastRatio(parseCssColor(fg)!, parseCssColor(bg)!);

describe('readableSecondaryText', () => {
  it("a user's theme (#bdbfc3 on white, 1.8:1) becomes readable, toward its own text colour", () => {
    const got = readableSecondaryText('#ffffff', '#bdbfc3', '#565a5f');
    expect(got).not.toBeNull();
    expect(ratio(got!, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // only as far as needed: still lighter than the main text
    expect(ratio(got!, '#ffffff')).toBeLessThan(ratio('#565a5f', '#ffffff'));
  });
  it("Home Assistant's default themes keep their colour", () => {
    expect(readableSecondaryText('#ffffff', '#727272', '#212121')).toBeNull();
    expect(readableSecondaryText('#1c1c1c', '#9b9b9b', '#e1e1e1')).toBeNull();
  });
  it('a dark theme with a too dark secondary is lightened toward its text', () => {
    const got = readableSecondaryText('#1c1c1c', '#4a4a4a', '#e1e1e1');
    expect(ratio(got!, '#1c1c1c')).toBeGreaterThanOrEqual(4.5);
  });
  it('colours it cannot read change nothing', () => {
    expect(readableSecondaryText('var(--x)', '#bdbfc3', '#212121')).toBeNull();
    expect(readableSecondaryText('#fff', '', '#212121')).toBeNull();
  });
});

describe('applyPrimarySurface — the secondary text on the content, not the host', () => {
  it('sets it where the theme does not read and removes it where it does', () => {
    const host = document.createElement('div');
    const content = document.createElement('div');
    host.appendChild(content);
    document.body.appendChild(host);
    host.style.setProperty('--card-background-color', '#ffffff');
    host.style.setProperty('--primary-text-color', '#565a5f');
    host.style.setProperty('--secondary-text-color', '#bdbfc3');
    applyPrimarySurface(host, content);
    const set = content.style.getPropertyValue('--secondary-text-color');
    expect(ratio(set, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(host.style.getPropertyValue('--secondary-text-color')).toBe('#bdbfc3');
    host.style.setProperty('--secondary-text-color', '#727272');
    applyPrimarySurface(host, content);
    expect(content.style.getPropertyValue('--secondary-text-color')).toBe('');
  });
});

describe('applyPrimarySurface — text in the primary colour (3.3, T1)', () => {
  it('a beige primary on white (about 3:1) is darkened toward the text for text; a primary that reads is left to the card\'s mix', () => {
    const host = document.createElement('div');
    const content = document.createElement('div');
    host.appendChild(content);
    document.body.appendChild(host);
    host.style.setProperty('--card-background-color', '#ffffff');
    host.style.setProperty('--primary-text-color', '#565a5f');
    host.style.setProperty('--secondary-text-color', '#727272');
    host.style.setProperty('--primary-color', '#d4bf8f');
    applyPrimarySurface(host, content);
    const accent = content.style.getPropertyValue('--rpc-blue-text');
    expect(ratio(accent, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    host.style.setProperty('--primary-color', '#1565c0');
    applyPrimarySurface(host, content);
    expect(content.style.getPropertyValue('--rpc-blue-text')).toBe('');
  });
});

// ── v3.3: the Bubble look's "on" colour; translucent theme colours ───────
import { accentSurface, opaqueOver } from '../src/theme-contrast';
describe('accentSurface (Bubble look, a chip that is on)', () => {
  it('keeps a light accent and picks Bubble\'s dark text, as Bubble does — not a darkened surface', () => {
    // Casa5HeyneV2 dark: accent #d9be8b, text-primary white (1.8:1).
    expect(accentSurface(['', 'rgb(217, 190, 139)'], 'rgb(255, 255, 255)', 'rgb(37, 43, 56)'))
      .toEqual({ bg: 'rgb(217, 190, 139)', fg: 'rgba(0, 0, 0, 0.65)' });
  });
  it('keeps the theme\'s text where it reads', () => {
    expect(accentSurface(['rgb(120, 60, 20)'], 'rgb(255, 255, 255)', 'rgb(255, 255, 255)'))
      .toEqual({ bg: 'rgb(120, 60, 20)', fg: 'rgb(255, 255, 255)' });
  });
  it('skips a colour it cannot read and takes the next, instead of Home Assistant blue', () => {
    expect(accentSurface(['hsl(40 50% 70%)', 'color-mix(in srgb, red 50%, blue)', '#123456'], '#ffffff', '#ffffff')?.bg).toBe('rgb(18, 52, 86)');
    expect(accentSurface(['oklch(0.7 0.1 80)', ''], '#ffffff', '#ffffff')).toBeNull();
  });
  it('a translucent accent is the colour it shows on the card', () => {
    expect(accentSurface(['rgba(217, 190, 139, 0.25)'], '#000000', 'rgb(255, 255, 255)')?.bg).toBe('rgb(246, 239, 226)');
  });
});

describe('readableSecondaryText with a translucent colour', () => {
  it('judges rgba(37,43,56,0.3) as it shows on white (about 1.8:1) and makes it readable', () => {
    const out = readableSecondaryText('rgb(255, 255, 255)', 'rgba(37, 43, 56, 0.3)', 'rgb(37, 43, 56)');
    expect(out).not.toBeNull();
  });
  it('opaqueOver blends alpha, leaves opaque colours alone', () => {
    expect(opaqueOver('rgba(0, 0, 0, 0.5)', [255, 255, 255])).toEqual([128, 128, 128]);
    expect(opaqueOver('rgb(0 0 0 / 50%)', [255, 255, 255])).toEqual([128, 128, 128]);
    expect(opaqueOver('#00000080', [255, 255, 255])).toEqual([127, 127, 127]);
    expect(opaqueOver('rgb(1, 2, 3)', [255, 255, 255])).toEqual([1, 2, 3]);
  });
});
