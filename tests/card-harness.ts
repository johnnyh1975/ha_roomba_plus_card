/**
 * v3.0.3 (F1): harness for the custom element itself.
 *
 * Up to 3.0.2 `src/roomba-plus-card.ts` had no test at all — excluded from
 * coverage as "covered indirectly", which it was not — and nearly every
 * confirmed field bug of the 4 December review lived there (C1–C7). Tests
 * that use this run in happy-dom (`// @vitest-environment happy-dom` at the
 * top of the test file); everything else stays in node.
 *
 * The card's private state is read through `any` on purpose: these tests pin
 * behaviour across async flows (loads, timers, service calls) where the DOM
 * alone does not show which robot a value belongs to.
 */
import { afterEach, expect } from 'vitest';
import type { HomeAssistant, CardConfig } from '../src/types';
import { refusals, strict } from './strict-hass';

// v3.7: an action Home Assistant would refuse fails the test, also where
// the card catches the error.
afterEach(() => { expect(refusals.splice(0), 'actions Home Assistant would refuse').toEqual([]); });

let loaded = false;
export async function loadCard(): Promise<void> {
  if (loaded) return;
  await import('../src/roomba-plus-card');
  loaded = true;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export type CardEl = HTMLElement & { setConfig(c: CardConfig): void; hass: HomeAssistant } & Record<string, any>;

export async function mountCard(config: Partial<CardConfig>, hass: HomeAssistant): Promise<CardEl> {
  await loadCard();
  const el = document.createElement('roomba-plus-card') as CardEl;
  document.body.appendChild(el);
  el.setConfig({ type: 'custom:roomba-plus-card', ...config } as CardConfig);
  el.hass = strict(hass);
  await flush();
  return el;
}

/** Half a second on for every open question, so that the next tap is a
 *  second one and not a double click (two-tap.ts). */
export function laterTap(el: CardEl): void {
  for (const tap of [el.skipTap, el.maintTap, el.confirmTap, el.plans.deleteTap]) tap.at -= 600;
}

/** Let pending promise callbacks run (several rounds: chained awaits). */
export async function flush(rounds = 10): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export interface Deferred<T> { promise: Promise<T>; resolve(v: T): void; reject(e: unknown): void }
export function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** A fetch answer as `hass.fetchWithAuth` returns it. */
export function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

/** `callWS` that resolves each robot's config entry as `entry_<object id>`. */
export function entryWS(extra: Record<string, unknown> = {}) {
  return async (msg: { type: string; entity_id?: string }) => {
    if (msg.type === 'config/entity_registry/get') {
      return { config_entry_id: `entry_${(msg.entity_id ?? '').replace('vacuum.', '')}` };
    }
    if (msg.type === 'manifest/get') return extra['manifest/get'] ?? { version: '4.6.13' };
    return extra[msg.type] ?? {};
  };
}

/** The entry id a REST url is for (`/api/roomba_plus/<entry>/…`). */
export function entryOf(url: string): string {
  return url.split('/')[3] ?? '';
}
