// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { renderSettingsPanel as template } from '../../src/zones/room-selector-zone';
import { makeHass, baseConfig, st } from '../helpers';
import { toHtml } from '../lit-string';

const renderSettingsPanel = (...a: Parameters<typeof template>): string => toHtml(template(...a));

// ── F3b: show_settings gate + renderSettingsPanel export ─────────────────────

describe('renderSettingsPanel()', () => {
  const n = 'roomba';
  const cfg = baseConfig;

  it('returns empty string when show_settings:false', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    expect(renderSettingsPanel(hass, { ...cfg, show_settings: false }, n, false)).toBe('');
  });

  it('returns empty string when no settings entities present', () => {
    expect(renderSettingsPanel(makeHass(), cfg, n, false)).toBe('');
  });

  it('renders toggle row when edge_clean entity present', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Edge clean');
    expect(html).toContain('data-switch-entity');
  });

  it('renders carpet boost as a menu when entity present (v3.2, U16)', () => {
    const hass = makeHass({
      [`select.${n}_carpet_boost_select`]: st('Auto', { options: ['Auto', 'Eco', 'Performance'] }),
    });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Carpet boost');
    const sel = html.match(/<select[^>]*data-select-entity="select.roomba_carpet_boost_select"[^>]*>[^]*?<\/select>/)?.[0] ?? '';
    expect(sel).toContain('aria-labelledby="rpc-setting-carpet"');
    expect((sel.match(/<option/g) ?? []).length).toBe(3);
    expect(sel).toMatch(/<option value="Auto" selected="">/);
  });

  // v2.5.0 GENTLE-MODE
  it('renders toggle row when gentle_mode entity present', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Gentle mode');
    expect(html).toContain(`data-switch-entity="switch.${n}_gentle_mode"`);
    expect(html).toContain('aria-checked="true"');
  });

  it('gentle_mode toggle reflects off state', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('off') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    const row = html.match(/<button[^>]*data-switch-entity="switch\.roomba_gentle_mode"[^>]*>/)?.[0] ?? '';
    expect(row).toContain('aria-checked="false"');
    expect(row).not.toContain('rpc-setting-on');
  });

  it('panel still renders (via gentle_mode alone) even when edge_clean/always_finish/carpet_boost are all absent', () => {
    const hass = makeHass({ [`switch.${n}_gentle_mode`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).not.toBe('');
    expect(html).toContain('Gentle mode');
  });

  it('panel collapsed when settingsPanelOpen is false', () => {
    const hass = makeHass({ [`switch.${n}_edge_clean`]: st('on') });
    const html = renderSettingsPanel(hass, cfg, n, false);
    expect(html).toContain('data-settings-toggle');
    expect(html).not.toContain('rpc-settings-panel');
  });

  // v3.2: the standing passes setting lives here now (the per-run choice is
  // in the clean dialog).
  it('renders the passes setting as a menu', () => {
    const hass = makeHass({
      [`select.${n}_cleaning_passes`]: st('Auto', { options: ['Auto', 'One pass', 'Two passes'] }),
    });
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('Passes');
    expect(html).toContain(`data-select-entity="select.${n}_cleaning_passes"`);
    expect(html).toContain('data-current="Auto"');
  });

  // v3.3 (K2): the options are English display texts Home Assistant cannot
  // translate; the card does, and still sends the integration's value.
  it('the passes options in the card\'s language, the values the integration\'s', () => {
    const hass = makeHass({
      [`select.${n}_cleaning_passes`]: st('Auto', { options: ['Auto', 'One pass', 'Two passes'] }),
    });
    hass.language = 'de';
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('<option value="Auto" selected="">Automatisch</option>');
    expect(html).toContain('<option value="Two passes">Zwei Durchgänge</option>');
  });

  // Integration 4.8.0b4 (I26): the options are keys; the card names them as
  // before and sends the key, never the old text Home Assistant would refuse.
  it('the keys from integration 4.8.0b4 read as before and are sent as keys', () => {
    const hass = makeHass({
      [`select.${n}_cleaning_passes`]: st('one_pass', { options: ['auto', 'one_pass', 'two_passes'] }),
    });
    hass.language = 'de';
    const html = renderSettingsPanel(hass, cfg, n, true);
    expect(html).toContain('<option value="auto">Automatisch</option>');
    expect(html).toContain('<option value="one_pass" selected="">Ein Durchgang</option>');
    expect(html).toContain('<option value="two_passes">Zwei Durchgänge</option>');
    expect(html).not.toContain('value="One pass"');
  });
});
