/**
 * v3.7: a Home Assistant that takes only what the real one takes.
 *
 * A mock that accepts any action, field and entity lets a typo or the
 * wrong robot pass. `strict(hass)` checks every action before the test's
 * own mock gets it: Roomba+'s against its real actions and fields
 * (fixtures/integration-services.json, refreshed by
 * scripts/update_contract.py), Home Assistant's own against the few the
 * card uses, and every entity id against `hass.states`. What is wrong is
 * thrown, as Home Assistant would, and kept in `refusals`, because the card
 * catches errors of its actions: card-harness.ts fails the test on them.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HomeAssistant } from '../src/types';

export const integration = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'integration-services.json'), 'utf-8')) as
  { integration_version: string; services: Record<string, string[]> };

/** Home Assistant's own actions the card uses, with their fields beside `entity_id`. */
const CORE: Record<string, string[]> = {
  'vacuum.start': [], 'vacuum.pause': [], 'vacuum.stop': [], 'vacuum.return_to_base': [], 'vacuum.locate': [],
  'vacuum.send_command': ['command', 'params'],
  'button.press': [], 'switch.turn_on': [], 'switch.turn_off': [],
  'select.select_option': ['option'], 'input_select.select_option': ['option'], 'input_text.set_value': ['value'],
};

/** What Home Assistant would refuse in this action, or null. */
export function refusal(hass: HomeAssistant, domain: string, service: string, data: Record<string, unknown> = {}): string | null {
  const name = `${domain}.${service}`;
  const fields = domain === 'roomba_plus' ? integration.services[service] : CORE[name];
  if (!fields) return `${name} is no action${domain === 'roomba_plus' ? ` of Roomba+ ${integration.integration_version}` : ' the card is known to use'}`;
  const extra = Object.keys(data).find(k => k !== 'entity_id' && !fields.includes(k));
  if (extra) return `${name} takes no "${extra}"`;
  const id = data.entity_id;
  if (typeof id !== 'string' || id === '') return `${name} names no entity`;
  const wanted = domain === 'roomba_plus' ? 'vacuum' : domain;
  if (!id.startsWith(`${wanted}.`)) return `${name} goes to ${id}, not to a ${wanted}`;
  const state = hass.states[id];
  if (!state) return `${name} goes to ${id}, which does not exist`;
  if (service === 'select_option' && !(state.attributes.options as unknown[] | undefined)?.includes(data.option)) {
    return `${id} has no option "${String(data.option)}"`;
  }
  return null;
}

export const refusals: string[] = [];
const GUARDED = Symbol('strict');
type Guarded = { [GUARDED]?: true };

/** Checks every action sent through `hass`, in place. */
export function strict(hass: HomeAssistant): HomeAssistant {
  const check = (domain: string, service: string, data?: Record<string, unknown>) => {
    const no = refusal(hass, domain, service, data);
    if (no) { refusals.push(no); throw new Error(no); }
  };
  const call = hass.callService as HomeAssistant['callService'] & Guarded;
  if (call && !call[GUARDED]) {
    const guarded = (async (...a: Parameters<HomeAssistant['callService']>) => { check(a[0], a[1], a[2]); return call(...a); }) as typeof call;
    guarded[GUARDED] = true;
    hass.callService = guarded;
  }
  const ws = hass.callWS as HomeAssistant['callWS'] & Guarded;
  if (ws && !ws[GUARDED]) {
    const guarded = (async (msg: Record<string, unknown>) => {
      if (msg.type === 'call_service') check(msg.domain as string, msg.service as string, msg.service_data as Record<string, unknown>);
      return ws(msg);
    }) as typeof ws;
    guarded[GUARDED] = true;
    hass.callWS = guarded;
  }
  return hass;
}
