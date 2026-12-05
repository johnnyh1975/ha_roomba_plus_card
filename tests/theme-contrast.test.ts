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
