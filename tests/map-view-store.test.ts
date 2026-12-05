// @vitest-environment happy-dom
/**
 * v3.2 (X9): the map view store. The round trip and the bound follow the
 * fork's test/map-view-store.test.ts (MIT, see THIRD_PARTY_NOTICES); the
 * view itself is this card's (layers switched off).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { getMapView, setMapView, MAP_VIEW_STORE_KEY, MAP_VIEW_STORE_LIMIT } from '../src/map-view-store';

beforeEach(() => window.localStorage.clear());

describe('map view store', () => {
  it('round-trips a view through localStorage under the card\'s key', () => {
    setMapView('vacuum.j9', { hidden: ['coverage', 'robot'] });
    expect(getMapView('vacuum.j9')).toEqual({ hidden: ['coverage', 'robot'] });
    expect(JSON.parse(window.localStorage.getItem(MAP_VIEW_STORE_KEY) ?? '{}')).toHaveProperty(['vacuum.j9']);
  });

  it('nothing stored, or something else stored: no view; unknown layers dropped', () => {
    expect(getMapView('vacuum.none')).toBeUndefined();
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify({ a: { h: ['coverage', 'lasers'], ts: 1 }, b: 7 }));
    expect(getMapView('a')).toEqual({ hidden: ['coverage'] });
    expect(getMapView('b')).toBeUndefined();
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, 'not json');
    expect(getMapView('a')).toBeUndefined();
  });

  it('keeps at most the newest MAP_VIEW_STORE_LIMIT views', () => {
    const old = Object.fromEntries(Array.from({ length: MAP_VIEW_STORE_LIMIT }, (_, i) => [`v${i}`, { h: [], ts: i + 1 }]));
    window.localStorage.setItem(MAP_VIEW_STORE_KEY, JSON.stringify(old));
    setMapView('new', { hidden: [] });
    const kept = JSON.parse(window.localStorage.getItem(MAP_VIEW_STORE_KEY)!);
    expect(Object.keys(kept).length).toBe(MAP_VIEW_STORE_LIMIT);
    expect(kept).not.toHaveProperty('v0');      // the oldest went
    expect(kept).toHaveProperty('new');
  });
});
