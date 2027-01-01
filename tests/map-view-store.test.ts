// @vitest-environment happy-dom
/**
 * v3.2 (X9): the map view store. The round trip and the bound follow the
 * fork's test/map-view-store.test.ts (MIT, see THIRD_PARTY_NOTICES); the
 * view itself is this card's (layers switched off, the excerpt of each map).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { getMapView, setHiddenLayers, setMapZoom, MAP_VIEW_STORE_KEY, MAP_VIEW_STORE_LIMIT, ZOOMS_PER_ROBOT } from '../src/map-view-store';

beforeEach(() => window.localStorage.clear());

describe('map view store', () => {
  it('round-trips a view through localStorage under the card\'s key', () => {
    setHiddenLayers('vacuum.j9', ['coverage', 'robot']);
    expect(getMapView('vacuum.j9')).toEqual({ hidden: ['coverage', 'robot'], zoom: {} });
    expect(JSON.parse(window.localStorage.getItem(MAP_VIEW_STORE_KEY) ?? '{}')).toHaveProperty(['vacuum.j9']);
  });

  it('nothing stored, or something else stored: no view; unknown layers dropped', () => {
    expect(getMapView('vacuum.none')).toBeUndefined();
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify({ a: { h: ['coverage', 'lasers'], ts: 1 }, b: 7 }));
    expect(getMapView('a')).toEqual({ hidden: ['coverage'], zoom: {} });
    expect(getMapView('b')).toBeUndefined();
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, 'not json');
    expect(getMapView('a')).toBeUndefined();
  });

  it('keeps at most the newest MAP_VIEW_STORE_LIMIT views', () => {
    const old = Object.fromEntries(Array.from({ length: MAP_VIEW_STORE_LIMIT }, (_, i) => [`v${i}`, { h: [], ts: i + 1 }]));
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify(old));
    setHiddenLayers('new', []);
    const kept = JSON.parse(window.localStorage.getItem(MAP_VIEW_STORE_KEY)!);
    expect(Object.keys(kept).length).toBe(MAP_VIEW_STORE_LIMIT);
    expect(kept).not.toHaveProperty('v0');      // the oldest went
    expect(kept).toHaveProperty('new');
  });

  // v3.6 (L12)
  it('keeps an excerpt per map; layers and excerpts leave each other alone', () => {
    setHiddenLayers('vacuum.j9', ['stuck']);
    setMapZoom('vacuum.j9', 'ground', { z: 2, x: 0.3, y: 0.6 });
    setMapZoom('vacuum.j9', 'upper', { z: 3, x: 0.5, y: 0.5 });
    setHiddenLayers('vacuum.j9', ['robot']);
    expect(getMapView('vacuum.j9')).toEqual({ hidden: ['robot'], zoom: { ground: { z: 2, x: 0.3, y: 0.6 }, upper: { z: 3, x: 0.5, y: 0.5 } } });
    setMapZoom('vacuum.j9', 'ground', { z: 1, x: 0.5, y: 0.5 });     // whole again: forgotten
    expect(Object.keys(getMapView('vacuum.j9')!.zoom)).toEqual(['upper']);
  });

  it('drops excerpts that are none, and the oldest above the limit', () => {
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify({ a: { h: [], v: [['x', 'big', 0, 0], 7, ['y', 99, 5, -5]], ts: 1 } }));
    expect(getMapView('a')!.zoom).toEqual({ y: { z: 4, x: 0.875, y: 0.125 } });
    for (let i = 0; i <= ZOOMS_PER_ROBOT; i++) setMapZoom('b', `m${i}`, { z: 2, x: 0.5, y: 0.5 });
    expect(Object.keys(getMapView('b')!.zoom)).toEqual(Array.from({ length: ZOOMS_PER_ROBOT }, (_, i) => `m${i + 1}`));
  });
});
