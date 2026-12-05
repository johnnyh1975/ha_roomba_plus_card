import { describe, it, expect, vi } from 'vitest';
import { callService, describeServiceError } from '../src/service';
import { makeHass } from './helpers';
import type { HomeAssistant } from '../src/types';

describe('callService', () => {
  it('turns the frontend toast off (notifyOnError false)', async () => {
    const hass = makeHass({});
    const spy = vi.fn(async () => undefined);
    hass.callService = spy as HomeAssistant['callService'];
    await callService(hass, 'vacuum', 'start', { entity_id: 'vacuum.a' });
    expect(spy).toHaveBeenCalledWith('vacuum', 'start', { entity_id: 'vacuum.a' }, undefined, false);
  });
});

describe('describeServiceError', () => {
  const refusal = {
    message: 'Unknown room(s): Attic',
    translation_domain: 'roomba_plus',
    translation_key: 'rooms_not_found',
    translation_placeholders: { rooms: 'Attic' },
  };

  it('uses the integration translation loaded from the exceptions category', async () => {
    const hass = makeHass({});
    const load = vi.fn(async () => (key: string, v?: Record<string, unknown>) =>
      key === 'component.roomba_plus.exceptions.rooms_not_found.message' ? `Raum nicht gefunden: ${v?.rooms}` : '');
    hass.loadBackendTranslation = load;
    expect(await describeServiceError(hass, refusal)).toBe('Raum nicht gefunden: Attic');
    expect(load).toHaveBeenCalledWith('exceptions', 'roomba_plus');
  });

  it('falls back to the message when the key is not translated', async () => {
    const hass = makeHass({});
    hass.loadBackendTranslation = async () => (key: string) => key;   // HA returns the key
    expect(await describeServiceError(hass, refusal)).toBe('Unknown room(s): Attic');
  });

  it('falls back to the message when loading fails', async () => {
    const hass = makeHass({});
    hass.loadBackendTranslation = async () => { throw new Error('ws'); };
    expect(await describeServiceError(hass, refusal)).toBe('Unknown room(s): Attic');
  });

  it('uses localize when loadBackendTranslation is missing', async () => {
    const hass = makeHass({});
    hass.localize = () => 'Raum fehlt';
    expect(await describeServiceError(hass, refusal)).toBe('Raum fehlt');
  });

  it('an error without words says the command may not have arrived', async () => {
    const hass = makeHass({});
    expect(await describeServiceError(hass, {})).toMatch(/without a reason/);
  });
});

import { callServiceWithResponse } from '../src/service';
describe('callServiceWithResponse (B4)', () => {
  it('asks over the websocket with return_response and gives the answer', async () => {
    const hass = makeHass({});
    const ws = vi.fn(async () => ({ context: {}, response: { total_sec: 1500 } }));
    hass.callWS = ws as HomeAssistant['callWS'];
    expect(await callServiceWithResponse(hass, 'roomba_plus', 'plan_clean', { entity_id: 'vacuum.a' })).toEqual({ total_sec: 1500 });
    expect(ws).toHaveBeenCalledWith({ type: 'call_service', domain: 'roomba_plus', service: 'plan_clean', service_data: { entity_id: 'vacuum.a' }, return_response: true });
  });
  it('an answer without a response is an error', async () => {
    const hass = makeHass({});
    hass.callWS = (async () => ({ context: {} })) as HomeAssistant['callWS'];
    await expect(callServiceWithResponse(hass, 'roomba_plus', 'plan_clean', {})).rejects.toThrow();
  });
});
