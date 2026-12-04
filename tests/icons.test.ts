// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { batteryMdi, roomIconHtml, iconHtml, icon, haIconAvailable } from '../src/icons';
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
    expect(iconHtml('mdi:play', '▶')).toBe('<span class="rpc-icon" aria-hidden="true">▶</span>');
    expect(roomIconHtml('mdi:fridge')).toBe('<span aria-hidden="true">🧊</span> ');
    expect(roomIconHtml(undefined)).toBe('');
  });

  describe('inside Home Assistant (ha-icon defined)', () => {
    afterEach(() => { /* custom elements cannot be undefined; the define below stays for this file */ });
    it('ha-icon with the MDI name; a bad name falls back to emoji', () => {
      if (!customElements.get('ha-icon')) customElements.define('ha-icon', class extends HTMLElement {});
      const el = toHtml(icon('mdi:play', '▶'));
      expect(el).toMatch(/<ha-icon[^>]*icon="mdi:play"/);
      expect(el).toContain('aria-hidden="true"');
      expect(iconHtml('mdi:play', '▶')).toContain('icon="mdi:play"');
      expect(roomIconHtml('mdi:fridge')).toContain('<ha-icon class="rpc-room-icon" icon="mdi:fridge"');
      expect(roomIconHtml('javascript:alert(1)')).not.toContain('ha-icon');
    });
  });
});
