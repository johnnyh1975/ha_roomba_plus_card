// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as mdi from '@mdi/js';
import { batteryMdi, roomIcon, icon, haIconAvailable } from '../src/icons';
import { toHtml } from './lit-string';

describe('icons (U37)', () => {
  it('battery in steps of ten, charging and empty/full ends', () => {
    expect(batteryMdi(61, false)).toBe('mdi:battery-60');
    expect(batteryMdi(100, false)).toBe('mdi:battery');
    expect(batteryMdi(2, false)).toBe('mdi:battery-outline');
    expect(batteryMdi(44, true)).toBe('mdi:battery-charging-40');
    expect(batteryMdi(100, true)).toBe('mdi:battery-charging-100');
    expect(batteryMdi(0, true)).toBe('mdi:battery-charging-outline');
  });

  it('outside Home Assistant: emoji, hidden from screen readers', () => {
    expect(haIconAvailable()).toBe(false);
    const span = toHtml(icon('mdi:play', '▶'));
    expect(span).toMatch(/<span[^>]*aria-hidden="true"[^>]*>▶<\/span>/);
    expect(span).toContain('class="rpc-icon"');
    expect(toHtml(roomIcon('mdi:fridge'))).toBe('<span aria-hidden="true">🧊</span>');
    expect(toHtml(roomIcon(undefined))).toBe('');
  });

  describe('inside Home Assistant (ha-icon defined)', () => {
    afterEach(() => { /* custom elements cannot be undefined; the define below stays for this file */ });
    it('ha-icon with the MDI name; a bad name falls back to emoji', () => {
      if (!customElements.get('ha-icon')) customElements.define('ha-icon', class extends HTMLElement {});
      const el = toHtml(icon('mdi:play', '▶'));
      expect(el).toMatch(/<ha-icon[^>]*icon="mdi:play"/);
      expect(el).toContain('aria-hidden="true"');
      expect(toHtml(roomIcon('mdi:fridge'))).toMatch(/<ha-icon[^>]*icon="mdi:fridge"/);
      expect(toHtml(roomIcon('javascript:alert(1)'))).not.toContain('ha-icon');
    });
  });
});

// Home Assistant draws nothing for an icon it does not have.
it('every icon the card names exists in Material Design Icons', () => {
  const src = join(__dirname, '..', 'src');
  const names = new Set(readdirSync(src, { recursive: true }).map(String).filter(f => f.endsWith('.ts'))
    .flatMap(f => readFileSync(join(src, f), 'utf-8').match(/mdi:[a-z][a-z0-9-]*[a-z0-9](?![a-z0-9-])/g) ?? []));
  const key = (n: string) => 'mdi' + n.slice(4).replace(/(^|-)([a-z0-9])/g, (_, _dash, c: string) => c.toUpperCase());
  expect(names.size).toBeGreaterThan(20);
  expect([...names].filter(n => !(key(n) in mdi))).toEqual([]);
});
