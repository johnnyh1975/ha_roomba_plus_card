/*! map-view-store.ts — from "Better Xiaomi Vacuum Map Card"
 * https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card
 * src/model/map-view-store.ts at commit 567298f22832ef2ecdfeeaff7811fc53642c1e04
 * Copyright (c) 2021 Piotr Machowski — MIT License (see THIRD_PARTY_NOTICES).
 * Ported in Roomba+ Card 3.2 (X9). Kept: the store — one localStorage entry
 * of views by key, bounded (oldest dropped), every read and write guarded so
 * a private window or full storage only loses the memory. Changed: a view is
 * what this card's map has — the layers switched off; zoom, pan and rotation
 * are left out until the map can zoom.
 */
import type { MapLayer } from './zones/map-zone.js';

export const MAP_VIEW_STORE_KEY = 'roomba-plus-card.map-view';
export const MAP_VIEW_STORE_LIMIT = 50;

const LAYERS: ReadonlySet<string> = new Set(['coverage', 'stuck', 'details', 'robot']);

export interface MapView {
  hidden: MapLayer[];
}

interface StoredMapView {
  h: string[];
  ts: number;
}

type MapViewStorage = Record<string, StoredMapView>;

function read(): MapViewStorage {
  try {
    const raw = window.localStorage.getItem(MAP_VIEW_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as MapViewStorage) : {};
  } catch {
    return {};
  }
}

function write(storage: MapViewStorage): void {
  try {
    const keys = Object.keys(storage);
    if (keys.length > MAP_VIEW_STORE_LIMIT) {
      keys.map(key => [key, storage[key]] as [string, StoredMapView])
        .sort(([, a], [, b]) => (a.ts ?? 0) - (b.ts ?? 0))
        .slice(0, keys.length - MAP_VIEW_STORE_LIMIT)
        .forEach(([key]) => delete storage[key]);
    }
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify(storage));
  } catch {
    // storage unavailable or full — remembering the view is best effort
  }
}

/** The view kept for a robot (its vacuum entity), if any. */
export function getMapView(key: string): MapView | undefined {
  const entry = read()[key];
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.h)) return undefined;
  return { hidden: entry.h.filter((l): l is MapLayer => typeof l === 'string' && LAYERS.has(l)) };
}

export function setMapView(key: string, view: MapView): void {
  const storage = read();
  storage[key] = { h: [...view.hidden], ts: Date.now() };
  write(storage);
}
