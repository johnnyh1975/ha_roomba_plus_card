// @vitest-environment happy-dom
/** v2.5.0 — minimum versions checked at runtime (version-check.ts). */
import { describe, it, expect, beforeEach } from 'vitest';
import { toHtml } from './lit-string';
import {
  parseVersion, compareVersions, checkMinimums, renderVersionNotice,
  fetchIntegrationVersion, _resetIntegrationVersionCache,
  MIN_HA_VERSION, MIN_INTEGRATION_VERSION,
} from '../src/version-check';

describe('minimums', () => {
  it('are HA 2025.5 and integration 4.5 (v3.3: Care reads the maintenance model, decision D1)', () => {
    expect(MIN_HA_VERSION).toBe('2025.5.0');
    expect(MIN_INTEGRATION_VERSION).toBe('4.5.0');
  });
});

describe('parseVersion() / compareVersions()', () => {
  it('parses release, beta, dev and two-part versions', () => {
    expect(parseVersion('2025.5.0')).toMatchObject({ nums: [2025, 5, 0], pre: false });
    expect(parseVersion('4.3.0b6')).toMatchObject({ nums: [4, 3, 0], pre: true, preNum: 6 });
    expect(parseVersion('2025.10.0.dev20251001')).toMatchObject({ nums: [2025, 10, 0], pre: true });
    expect(parseVersion('4.2')).toMatchObject({ nums: [4, 2, 0], pre: false });
    expect(parseVersion('3.3.0-b2')).toMatchObject({ nums: [3, 3, 0], pre: true, preNum: 2 });
  });
  it('rejects garbage', () => {
    expect(parseVersion('unknown')).toBeNull();
    expect(parseVersion(undefined)).toBeNull();
    expect(compareVersions('x', '1.0.0')).toBeNull();
  });
  it('compares numerically, not as strings (2025.10 > 2025.5)', () =>
    expect(compareVersions('2025.10.0', '2025.5.0')).toBe(1));
  it('a pre-release sorts before its release, after the previous one', () => {
    expect(compareVersions('4.2.0b1', '4.2.0')).toBe(-1);
    expect(compareVersions('4.3.0b6', '4.2.0')).toBe(1);
    expect(compareVersions('4.2.18', '4.2.18')).toBe(0);
  });
});

describe('checkMinimums()', () => {
  it('nothing to report on supported versions (4.5.0 / 4.7.1 / 4.8.0b1, HA 2025.5+)', () => {
    expect(checkMinimums('2025.5.0', '4.5.0')).toEqual([]);
    expect(checkMinimums('2026.12.0', '4.7.1')).toEqual([]);
    expect(checkMinimums('2026.12.0', '4.8.0b1')).toEqual([]);
  });
  it('reports an old integration (4.4 has no maintenance model)', () =>
    expect(checkMinimums('2025.9.0', '4.4.9')).toEqual([
      { component: 'integration', have: '4.4.9', need: '4.5.0' },
    ]));
  it('reports an old Home Assistant', () =>
    expect(checkMinimums('2025.4.3', '4.5.0')).toEqual([
      { component: 'ha', have: '2025.4.3', need: '2025.5.0' },
    ]));
  it('stays quiet when a version is unknown (no false alarm)', () =>
    expect(checkMinimums(undefined, null)).toEqual([]));
});

describe('renderVersionNotice()', () => {
  it('empty when nothing is below minimum', () => expect(toHtml(renderVersionNotice([], 'en'))).toBe(''));
  it('names the needed and installed versions, localized', () => {
    const p = [{ component: 'integration' as const, have: '4.1.7', need: '4.2.0' }];
    expect(toHtml(renderVersionNotice(p, 'en'))).toContain('Roomba+ integration 4.2 or newer (installed: 4.1.7)');
    expect(toHtml(renderVersionNotice(p, 'de'))).toContain('Roomba+-Integration 4.2 oder neuer (installiert: 4.1.7)');
  });
  it('escapes the reported version', () => {
    const p = [{ component: 'ha' as const, have: '<b>x', need: '2025.5.0' }];
    expect(toHtml(renderVersionNotice(p, 'en'))).toContain('&lt;b&gt;x');
  });
});

describe('fetchIntegrationVersion()', () => {
  beforeEach(() => _resetIntegrationVersionCache());

  it('asks manifest/get for roomba_plus once and shares the answer', async () => {
    const calls: unknown[] = [];
    const hass = { callWS: async (m: Record<string, unknown>) => { calls.push(m); return { version: '4.2.18' }; } };
    expect(await fetchIntegrationVersion(hass)).toBe('4.2.18');
    expect(await fetchIntegrationVersion(hass)).toBe('4.2.18');
    expect(calls).toEqual([{ type: 'manifest/get', integration: 'roomba_plus' }]);
  });

  it('a failing request yields null (quiet)', async () => {
    const hass = { callWS: async () => { throw new Error('not found'); } };
    expect(await fetchIntegrationVersion(hass)).toBeNull();
  });
});

describe('v3.3: betas compare among themselves', () => {
  it('4.8.0b1 is before 4.8.0b2 — a feature from b2 stays off on b1', () => {
    expect(compareVersions('4.8.0b1', '4.8.0b2')).toBe(-1);
    expect(compareVersions('4.8.0b2', '4.8.0b2')).toBe(0);
    expect(compareVersions('4.8.0b10', '4.8.0b9')).toBe(1);
    expect(compareVersions('4.8.0', '4.8.0b2')).toBe(1);
  });
  it('dev < a < b < rc < release', () => {
    expect(compareVersions('4.8.0.dev1', '4.8.0a1')).toBe(-1);
    expect(compareVersions('4.8.0a3', '4.8.0b1')).toBe(-1);
    expect(compareVersions('4.8.0b5', '4.8.0rc1')).toBe(-1);
    expect(compareVersions('4.8.0rc2', '4.8.0')).toBe(-1);
  });
});
