// @vitest-environment happy-dom
/** v3.0 A4 — diagnostics.ts: role → entity → how it was found. */
import { describe, it, expect } from 'vitest';
import { diagnosticsData, diagnosticsMarkdown, renderDiagnostics as template } from '../src/diagnostics';
import { classicI7, primeCombo } from './fixtures/robots';
import { makeHass, st } from './helpers';
import { toHtml } from './lit-string';

const renderDiagnostics = (...a: Parameters<typeof template>): string => toHtml(template(...a));

describe('diagnosticsData', () => {
  it('Classic: registry source, Classic roles, found by key / suffix', () => {
    const d = diagnosticsData(classicI7(), 'i7', '4.2.19');
    expect(d.source).toBe('registry');
    expect(d.generation).toBe('classic');
    expect(d.rows.find(r => r.role === 'Readiness')).toMatchObject({ entityId: 'sensor.i7_readiness', via: 'key', need: null });
    expect(d.rows.find(r => r.role === 'Battery')?.via).toBe('suffix');
    expect(d.rows.some(r => r.role === 'Start check')).toBe(false);
    expect(d.derived).toContainEqual({ id: 'favourites', value: '1' });
  });
  it('Prime: Prime roles, aliases shown as such, missing shown as missing', () => {
    const d = diagnosticsData(primeCombo(), 'combo', null);
    expect(d.generation).toBe('prime');
    expect(d.rows.find(r => r.role === 'Firmware')?.via).toBe('alias');
    expect(d.rows.find(r => r.role === 'Dock status')).toMatchObject({ entityId: null, via: 'missing', need: 'station' });
    expect(d.rows.some(r => r.role === 'Last error')).toBe(false);
    expect(d.derived.find(x => x.id === 'parts')).toBeTruthy();
  });
  it('without a registry: states source', () => {
    const d = diagnosticsData(makeHass({ 'vacuum.r': st('docked'), 'sensor.r_phase': st('charge') }), 'r', null);
    expect(d.source).toBe('states');
    expect(d.rows.find(r => r.role === 'Phase')?.entityId).toBe('sensor.r_phase');
  });
});

describe('diagnosticsMarkdown', () => {
  const md = diagnosticsMarkdown(diagnosticsData(primeCombo(), 'combo', '4.3.0b7'));
  it('versions, robot line, table', () => {
    expect(md).toContain('roomba_plus 4.3.0b7');
    expect(md).toContain('`vacuum.combo` · prime · entities found via entity registry');
    expect(md).toContain('| Phase | `sensor.combo_prime_phase` | key |');
    expect(md).toContain('| Dock status | — | missing (only: Prime dock) |');
  });
  it('carries no states or attributes (privacy)', () => {
    expect(md).not.toContain('docked');
    expect(md).not.toContain('After dinner');
  });
});

describe('renderDiagnostics', () => {
  it('closed: only the toggle', () => {
    const h = renderDiagnostics(null, false, false, 'en');
    expect(h).toContain('data-diag-toggle');
    expect(h).not.toContain('data-diag-copy');
  });
  it('open: table and copy button, missing rows muted', () => {
    const h = renderDiagnostics(diagnosticsData(primeCombo(), 'combo', null), true, false, 'en');
    expect(h).toContain('data-diag-copy');
    expect(h).toContain('rpc-diag-missing');
    expect(h).toContain('Copy for issue');
  });
});

// ── Field report (980, integration 4.3.0b8): missing ≠ broken ───────────
import { DIAG_ROLES } from '../src/diagnostics';
import { t } from '../src/i18n';
describe('diagnostics — why a role is missing', () => {
  // A 980: no Smart Map, no aligner, no Clean Base; cloud configured.
  const hass = makeHass({ 'vacuum.og': st('docked'), 'sensor.og_phase': st('charging'),
    'binary_sensor.og_cloud_connected': st('on'), 'image.og_coverage_map': st('idle') });
  const d = diagnosticsData(hass, 'og', '4.3.0b8');
  const row = (role: string) => d.rows.find(r => r.role === role)!;
  it('gated roles say for which robots the integration creates them', () => {
    expect(row('Mission progress').need).toBe('smartCloud');
    expect(row('Rooms map').need).toBe('roomsMap');
    expect(row('Rooms overdue').need).toBe('smartCloud');
    expect(row('Empty bin').need).toBe('autoEmpty');
  });
  it('a role every robot has carries no reason when missing (it is a real gap)', () =>
    expect(row('Readiness')).toMatchObject({ entityId: null, need: null }));
  it('found roles carry no reason', () => expect(row('Cloud connected').need).toBeNull());
  it('UI in German: role names, reasons and summary translated, Markdown stays English', () => {
    const html = renderDiagnostics(d, true, false, 'de');
    expect(html).toContain('Missionsfortschritt');
    expect(html).toContain('nur bei Smart-Map-Roboter mit iRobot-Konto');
    expect(html).toContain('Kartentab: Abdeckungskarte');
    expect(html).not.toContain('Mission progress');
    const md = diagnosticsMarkdown(d);
    expect(md).toContain('| Mission progress | — | missing (only: Smart Map robot with iRobot account) |');
    expect(md).toContain('- Map tab: coverage map');
  });
  it('every role, summary item, reason and map source has a text in all 8 languages', () => {
    const keys = [
      ...DIAG_ROLES.map(r => `diag.role_${r.id}`),
      ...['roomsCleanable', 'cloudSelects', 'favourites', 'mapTab', 'parts'].map(x => `diag.derived_${x}`),
      ...['smartCloud', 'roomsMap', 'autoEmpty', 'cloud', 'station'].map(x => `diag.need_${x}`),
      ...['roomsMap', 'coverageMap', 'none'].map(x => `diag.mapTab_${x}`),
    ];
    for (const lang of ['en', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt']) for (const k of keys) {
      expect(t(lang, k as never), `${lang} ${k}`).not.toBe(k);
    }
  });
});

describe('diagnostics — where the rooms map comes from (3.3, K1)', () => {
  const CAL = [{ vacuum: { x: 0, y: 0 }, map: { x: 0, y: 0 } }, { vacuum: { x: 1000, y: 0 }, map: { x: 100, y: 0 } }, { vacuum: { x: 1000, y: 1000 }, map: { x: 100, y: 100 } }];
  const rooms = { r1: { name: 'Kitchen', outline: [[0, 0], [800, 0], [800, 800], [0, 800]] } };
  it('names the source the integration gives (a 900\'s learned rooms: local)', () => {
    const hass = classicI7([['image.i7_rooms_map', 'rooms_map', 'idle', { entity_picture: '/x', calibration_points: CAL, rooms, alignment_pending: false, layout_source: 'local' }]]);
    const d = diagnosticsData(hass, 'i7', '4.8.0');
    expect(d.derived.find(x => x.id === 'mapTab')).toEqual({ id: 'mapTab', value: 'roomsMap', extra: 'local' });
  });
  it('nothing extra where the integration does not say (before 4.8)', () => {
    const hass = classicI7([['image.i7_rooms_map', 'rooms_map', 'idle', { entity_picture: '/x', calibration_points: CAL, rooms, alignment_pending: false }]]);
    expect(diagnosticsData(hass, 'i7', '4.7.1').derived.find(x => x.id === 'mapTab')?.extra).toBeUndefined();
  });
});

// ── v3.3 (M7): the REST API version ─────────────────────────────────────
describe('diagnostics — REST API version (M7)', () => {
  it('shows the version the integration answered with, ? before any answer', () => {
    expect(renderDiagnostics(diagnosticsData(primeCombo(), 'combo', '4.8.0b1', 2), true, false, 'en')).toContain('REST API 2');
    expect(renderDiagnostics(diagnosticsData(primeCombo(), 'combo', '4.8.0b1'), true, false, 'en')).toContain('REST API ?');
    expect(renderDiagnostics(diagnosticsData(primeCombo(), 'combo', '4.8.0b1', 2), true, false, 'en')).not.toContain('rpc-diag-warn');
  });
  it('warns when the integration answers with a newer API than the card reads', () => {
    const d = diagnosticsData(primeCombo(), 'combo', '5.0.0', 3);
    expect(renderDiagnostics(d, true, false, 'en')).toContain('this card reads up to 2');
    expect(diagnosticsMarkdown(d)).toContain('REST API 3 (card knows 2)');
  });
});
