/**
 * v3.7: a real home as the card sees it.
 *
 * fixtures/homes/ holds what Roomba+ made of recordings of real robots
 * (scripts/update_homes.py). Nothing in them was written to suit the card.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { jsonResponse } from './card-harness';
import type { HomeAssistant, HAState } from '../src/types';

const DIR = join(__dirname, 'fixtures', 'homes');
interface Answer { status: number; body: unknown }

export interface RecordedHome {
  recording: string;
  integration_version: string;
  /** Seconds since 1970, when the states were read. */
  now: number;
  /** What the robot says it is; `operating_modes`: bits 2 vacuum, 4 mop, 32 both in one go. */
  robot: { generation: 'classic' | 'prime'; sku: string; operating_modes: number | null };
  states: Record<string, HAState>;
  entities: Record<string, { translation_key: string | null; platform: string }>;
  rest: Record<'summary' | 'records' | 'hazards' | 'household' | 'schedules', Answer>
    & Record<'explain' | 'map' | 'path', Record<string, Answer>>;
  plan_clean: Record<string, unknown> | null;
}

export const homeNames = readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '')).sort();

export function recordedHome(name: string): RecordedHome {
  return JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf-8')) as RecordedHome;
}

export function vacuumOf(home: RecordedHome): string {
  return Object.keys(home.states).find(id => id.startsWith('vacuum.'))!;
}

export interface Sent { domain: string; service: string; data: Record<string, unknown> }

/** The home as `hass`. Actions land in `sent`; `unanswered` lists what the card asked and no recording answers. */
export function homeHass(home: RecordedHome): { hass: HomeAssistant; sent: Sent[]; unanswered: string[] } {
  const sent: Sent[] = [], unanswered: string[] = [];
  const reply = (a: Answer | undefined, url: string) => {
    if (!a) { unanswered.push(url); return jsonResponse(null, 404); }
    return jsonResponse(a.body, a.status);
  };
  const states = Object.fromEntries(Object.entries(home.states).map(([id, s]) => [id, { ...s, entity_id: id }]));
  const hass = {
    states,
    entities: Object.fromEntries(Object.entries(home.entities).map(([id, e]) => [id, {
      entity_id: id, device_id: 'robot', platform: e.platform, ...(e.translation_key ? { translation_key: e.translation_key } : {}),
    }])),
    devices: {},
    language: 'en',
    config: { unit_system: { length: 'km' }, version: '2026.12.0', time_zone: 'UTC' },
    services: { roomba_plus: { plan_clean: {} } },
    callService: async (domain: string, service: string, data: Record<string, unknown>) => { sent.push({ domain, service, data }); },
    callWS: async (msg: Record<string, unknown>) => {
      if (msg.type === 'config/entity_registry/get') return { config_entry_id: 'recorded_entry' };
      if (msg.type === 'manifest/get') return { version: home.integration_version };
      if (msg.type === 'call_service') {
        sent.push({ domain: msg.domain as string, service: msg.service as string, data: msg.service_data as Record<string, unknown> });
        if (msg.service === 'plan_clean' && home.plan_clean) return { response: home.plan_clean };
      }
      unanswered.push(JSON.stringify(msg));
      throw new Error('not recorded');
    },
    fetchWithAuth: async (url: string) => {
      const r = home.rest;
      const history = /\/mission_history\?format=(summary|records|hazards)/.exec(url);
      if (history) return reply(r[history[1] as 'summary'], url);
      if (url.startsWith('/api/roomba_plus/household')) return reply(r.household, url);
      if (url.endsWith('/schedules')) return reply(r.schedules, url);
      const one = /\/missions?\/([^/]+)\/(explain|path|map)(?:\.json)?$/.exec(url);
      return reply(one ? r[one[2] as 'map'][decodeURIComponent(one[1])] : undefined, url);
    },
  } as unknown as HomeAssistant;
  return { hass, sent, unanswered };
}
