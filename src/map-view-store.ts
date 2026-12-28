/*! map-view-store.ts — from "Better Xiaomi Vacuum Map Card"
 * https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card
 * src/model/map-view-store.ts at commit 567298f22832ef2ecdfeeaff7811fc53642c1e04
 * Copyright (c) 2021 Piotr Machowski — MIT License (see THIRD_PARTY_NOTICES).
 * Ported in Roomba+ Card 3.2 (X9). Kept: the store — one localStorage entry
 * of views by key, bounded (oldest dropped), every read and write guarded so
 * a private window or full storage only loses the memory. Changed: a view is
 * what this card's map has — the layers switched off and, since 3.6, the
 * excerpt of each of the robot's maps (map-zoom.ts); no rotation. Each part
 * is written on its own and leaves the other as it is.
 */
import type { MapLayer } from './zones/map-zone.js';
import { clampView, ZoomView } from './map-zoom.js';

export const MAP_VIEW_STORE_KEY = 'roomba-plus-card.map-view';
export const MAP_VIEW_STORE_LIMIT = 50;
/** Maps kept per robot: its floors, and the coverage view. */
export const ZOOMS_PER_ROBOT = 8;

const LAYERS: ReadonlySet<string> = new Set(['coverage', 'stuck', 'details', 'robot']);

export interface MapView {
  hidden: MapLayer[];
  /** Per map (its key), oldest first; a map shown whole is not in it. */
  zoom: Record<string, ZoomView>;
}

interface StoredMapView {
  h: string[];
  /** v3.6: [map key, zoom, x, y]. */
  v?: [string, number, number, number][];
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
  const zoom: Record<string, ZoomView> = {};
  for (const e of Array.isArray(entry.v) ? entry.v : []) {
    if (!Array.isArray(e) || typeof e[0] !== 'string') continue;
    const view = clampView({ z: e[1], x: e[2], y: e[3] });
    if (view.z > 1) zoom[e[0]] = view;
  }
  return { hidden: entry.h.filter((l): l is MapLayer => typeof l === 'string' && LAYERS.has(l)), zoom };
}

function update(key: string, change: (v: MapView) => MapView): void {
  const { hidden, zoom } = change(getMapView(key) ?? { hidden: [], zoom: {} });
  const storage = read();
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  const v = Object.entries(zoom).slice(-ZOOMS_PER_ROBOT)
    .map(([map, z]): [string, number, number, number] => [map, round(z.z), round(z.x), round(z.y)]);
  storage[key] = { h: [...hidden], ...(v.length ? { v } : {}), ts: Date.now() };
  write(storage);
}

export function setHiddenLayers(key: string, hidden: MapLayer[]): void {
  update(key, v => ({ ...v, hidden }));
}

/** The excerpt of one of the robot's maps; the whole map forgets it. */
export function setMapZoom(key: string, map: string, view: ZoomView): void {
  update(key, v => {
    const { [map]: _, ...others } = v.zoom;
    return { ...v, zoom: view.z > 1 ? { ...others, [map]: view } : others };
  });
}
