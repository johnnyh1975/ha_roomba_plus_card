// @vitest-environment happy-dom
/**
 * v3.1 (B6): every action the card sends to the integration, sent through
 * the card itself, checked against the integration's actions and fields
 * (tests/fixtures/integration-services.json, refreshed by
 * scripts/update_contract.py from each branch the CI checks).
 *
 * The static guard (scripts/contract_check.py) reads the source; this test
 * reads what actually leaves the card. When 3.1 changed the call shape the
 * static guard lost two actions for a moment — this one would not have.
 * Pattern after the fork "Better Xiaomi Vacuum Map Card"
 * (test/contract/service-contracts.ts).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeHass, st } from './helpers';
import { mountCard, flush, laterTap, entryWS } from './card-harness';
import type { HomeAssistant } from '../src/types';

const fixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'integration-services.json'), 'utf-8')) as
  { integration_version: string; services: Record<string, string[]> };

function srcFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? srcFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}
/** Every action the card offers as a reset/clean button (`data-service`). */
const buttonServices = [...new Set(srcFiles(join(__dirname, '..', 'src')).flatMap(f =>
  [...readFileSync(f, 'utf-8').matchAll(/data-service="(\w+)"|service:\s*'roomba_plus\.(\w+)'/g)].map(m => m[1] ?? m[2])))];

type Call = [string, string, Record<string, unknown>];

async function cardRecording(): Promise<{ el: Awaited<ReturnType<typeof mountCard>>; calls: Call[] }> {
  const calls: Call[] = [];
  const hass = makeHass({
    'vacuum.roomba': st('docked', { friendly_name: 'R' }),
    'select.roomba_cleaning_passes': st('two'),
    'select.roomba_smart_zone_select': st('Kitchen', { options: ['Kitchen', 'Hall'] }),
  });
  hass.callWS = entryWS() as HomeAssistant['callWS'];
  hass.callService = (async (d: string, s: string, data: Record<string, unknown>) => { calls.push([d, s, data]); }) as HomeAssistant['callService'];
  const el = await mountCard({ entity: 'vacuum.roomba', show_history: false }, hass);
  return { el, calls };
}

function checkAgainstIntegration(calls: Call[]): void {
  for (const [domain, service, data] of calls.filter(c => c[0] === 'roomba_plus')) {
    const fields = fixture.services[service];
    expect(fields, `roomba_plus.${service} exists in integration ${fixture.integration_version}`).toBeDefined();
    for (const key of Object.keys(data)) {
      expect([...fields, 'entity_id'], `roomba_plus.${service} takes "${key}"`).toContain(key);
    }
    expect(data.entity_id, `${domain}.${service} names its robot`).toBe('vacuum.roomba');
  }
}

describe('service payloads match the integration (B6)', () => {
  it('the fixture is from a current integration', () => {
    expect(Object.keys(fixture.services).length).toBeGreaterThan(20);
  });

  it('clean_room: rooms in tap order, ordered, with this run\'s options (v3.2)', async () => {
    const { el, calls } = await cardRecording();
    for (const [k, v] of [['clean-seg', 'name:Hall'], ['clean-seg', 'name:Kitchen']] as const) {
      const b = document.createElement('button');
      b.setAttribute('data-clean-seg', v);
      el.dispatchClick(k, b);
    }
    const opt = document.createElement('button');
    opt.setAttribute('data-clean-opt', 'twoPass');
    opt.setAttribute('data-clean-val', 'true');
    el.dispatchClick('clean-opt', opt);
    await el.clean.start();
    const call = calls.find(c => c[1] === 'clean_room');
    expect(call?.[2]).toEqual({ entity_id: 'vacuum.roomba', room_name: ['Hall', 'Kitchen'], ordered: true, two_pass: true });
    checkAgainstIntegration(calls);
  });

  it('clean_zone: a Prime zone run (v3.2, #256)', async () => {
    const calls: Call[] = [];
    const hass = makeHass({
      'vacuum.roomba': st('docked', { friendly_name: 'R' }),
      'binary_sensor.roomba_prime_start_blocked': st('off'),   // marks a Prime robot
      'select.roomba_prime_zone_select': st('Kitchen', { options: ['Kitchen', 'Carpet'], segment_type: { Kitchen: 'room', Carpet: 'zone' } }),
    });
    hass.callWS = entryWS() as HomeAssistant['callWS'];
    hass.callService = (async (d: string, sv: string, data: Record<string, unknown>) => { calls.push([d, sv, data]); }) as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.roomba', show_history: false }, hass);
    const b = document.createElement('button');
    b.setAttribute('data-clean-seg', 'name:Carpet');
    el.dispatchClick('clean-seg', b);
    await el.clean.start();
    expect(calls.find(c => c[1] === 'clean_zone')?.[2]).toEqual({ entity_id: 'vacuum.roomba', zone_name: ['Carpet'] });
    checkAgainstIntegration(calls);
  });

  it('v3.3 — integration 4.8: a Prime run of a room and a zone goes through clean_room, in tap order (I19)', async () => {
    const { _resetIntegrationVersionCache } = await import('../src/version-check');
    _resetIntegrationVersionCache();
    const calls: Call[] = [];
    const hass = makeHass({
      'vacuum.roomba': st('docked', { friendly_name: 'R' }),
      'binary_sensor.roomba_prime_start_blocked': st('off'),   // marks a Prime robot
      'select.roomba_prime_zone_select': st('Kitchen', { options: ['Kitchen', 'Carpet'], segment_type: { Kitchen: 'room', Carpet: 'zone' }, zone_room: { Carpet: 'Kitchen' } }),
    });
    hass.callWS = entryWS({ 'manifest/get': { version: '4.8.0b1' } }) as HomeAssistant['callWS'];
    hass.callService = (async (d: string, sv: string, data: Record<string, unknown>) => { calls.push([d, sv, data]); }) as HomeAssistant['callService'];
    const el = await mountCard({ entity: 'vacuum.roomba', show_history: false }, hass);
    await flush(10);
    for (const key of ['name:Carpet', 'name:Kitchen']) {
      const b = document.createElement('button');
      b.setAttribute('data-clean-seg', key);
      el.dispatchClick('clean-seg', b);
    }
    await el.clean.start();
    expect(calls.find(c => c[1] === 'clean_room')?.[2]).toEqual({ entity_id: 'vacuum.roomba', room_name: ['Carpet', 'Kitchen'], ordered: true });
    expect(calls.some(c => c[1] === 'clean_zone')).toBe(false);
    checkAgainstIntegration(calls);
    _resetIntegrationVersionCache();
  });

  it('run_favorite', async () => {
    const { el, calls } = await cardRecording();
    const btn = document.createElement('button');
    btn.setAttribute('data-fav-id', '42');
    el.dispatchClick('fav-id', btn);
    await flush();
    expect(calls.find(c => c[1] === 'run_favorite')?.[2]).toEqual({ entity_id: 'vacuum.roomba', favorite_id: '42' });
    checkAgainstIntegration(calls);
  });

  it('every button action the card offers', async () => {
    // v3.3: the reset_* rows went with the maintenance model, the battery's
    // one-tap "Mark as replaced" too (review F14: Parts → Battery → Replaced
    // asks first); what is left are the suggestions.
    expect(buttonServices.length).toBeGreaterThanOrEqual(2);
    const { el, calls } = await cardRecording();
    for (const service of buttonServices) {
      const btn = document.createElement('button');
      btn.setAttribute('data-reset', service);
      btn.setAttribute('data-service', service);
      el.dispatchClick('reset', btn);
      await flush();
    }
    const sent = calls.filter(c => c[0] === 'roomba_plus').map(c => c[1]);
    expect(new Set(sent)).toEqual(new Set(buttonServices));
    checkAgainstIntegration(calls);
  });

  it('maintenance_done and maintenance_snooze (v3.3): item, action, days', async () => {
    const { el, calls } = await cardRecording();
    const done = document.createElement('button');
    done.setAttribute('data-maint-done', 'replace.filter');
    done.setAttribute('data-maint-action', 'replace');
    el.dispatchClick('maint-done', done);       // arms
    await flush();
    expect(calls.filter(c => c[1] === 'maintenance_done')).toEqual([]);
    el.dispatchClick('maint-done', done);       // a double click is one tap
    await flush();
    expect(calls.filter(c => c[1] === 'maintenance_done')).toEqual([]);
    laterTap(el);
    el.dispatchClick('maint-done', done);       // sends
    await flush();
    expect(calls.find(c => c[1] === 'maintenance_done')?.[2]).toEqual({ entity_id: 'vacuum.roomba', item: 'replace.filter', action: 'replace' });
    const later = document.createElement('button');
    later.setAttribute('data-maint-snooze', 'clean.wheel');
    later.setAttribute('data-days', '7');
    el.dispatchClick('maint-snooze', later);
    await flush();
    expect(calls.find(c => c[1] === 'maintenance_snooze')?.[2]).toEqual({ entity_id: 'vacuum.roomba', item: 'clean.wheel', days: 7 });
    checkAgainstIntegration(calls);
  });

  it('negative control: a field the integration does not know is caught', () => {
    expect(() => checkAgainstIntegration([['roomba_plus', 'clean_room', { entity_id: 'vacuum.roomba', rooms: [] }]])).toThrow();
    expect(() => checkAgainstIntegration([['roomba_plus', 'no_such_action', { entity_id: 'vacuum.roomba' }]])).toThrow();
  });
});
