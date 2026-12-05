// @vitest-environment happy-dom
/** v3.2 (U16): select entities as real menus. */
import { describe, it, expect } from 'vitest';
import { entitySelectHtml } from '../src/entity-select';
import { makeHass, st } from './helpers';

describe('entitySelectHtml', () => {
  it('every option, the current one selected, named by its label', () => {
    const hass = makeHass({ 'select.r_carpet_boost_select': st('Eco', { options: ['Auto', 'Eco', 'Performance'] }) });
    const h = entitySelectHtml(hass, 'select.r_carpet_boost_select', ['Auto', 'Eco', 'Performance'], { labelledBy: 'lbl' });
    expect(h).toContain('aria-labelledby="lbl"');
    expect(h).toContain('data-current="Eco"');
    expect(h).toMatch(/<option value="Eco" selected>/);
    expect((h.match(/<option/g) ?? []).length).toBe(3);
  });

  it('options in the user\'s language through formatEntityState', () => {
    const hass = makeHass({ 'select.r_prime_map': st('follow', { options: ['follow', 'Ground'] }) });
    hass.formatEntityState = (_s, v) => (v === 'follow' ? 'Dem Roboter folgen' : String(v));
    expect(entitySelectHtml(hass, 'select.r_prime_map', ['follow', 'Ground'])).toContain('>Dem Roboter folgen<');
  });

  it('a current value outside the list stays shown; unavailable is disabled', () => {
    const hass = makeHass({ 'select.x': st('Old', {}) });
    expect(entitySelectHtml(hass, 'select.x', ['A', 'B'])).toMatch(/<option value="Old" selected>/);
    hass.states['select.x'] = st('unavailable');
    expect(entitySelectHtml(hass, 'select.x', ['A'])).toContain(' disabled');
  });

  it('escapes names', () => {
    const hass = makeHass({ 'select.x': st('a', {}) });
    expect(entitySelectHtml(hass, 'select.x', ['<b>'])).not.toContain('<b>');
  });
});
