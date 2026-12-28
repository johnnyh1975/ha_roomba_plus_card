/** v3.6 (L12): the excerpt of a map — what gestures and buttons make of it.
 *  The gestures themselves are tested in a browser (tests/e2e). */
import { describe, it, expect } from 'vitest';
import { clampView, mapPointAt, panBy, settle, viewWith, zoomBy, zoomStyle, MAX_ZOOM, WHOLE_MAP } from '../src/map-zoom';

describe('map zoom', () => {
  it('what is under the fingers stays there', () => {
    const before = { z: 2, x: 0.5, y: 0.5 };
    const p = mapPointAt(before, 0.6, 0.4);
    const after = zoomBy(before, 1.5, 0.6, 0.4);
    expect(after.z).toBeCloseTo(3);
    expect(mapPointAt(after, 0.6, 0.4).x).toBeCloseTo(p.x);
    expect(mapPointAt(after, 0.6, 0.4).y).toBeCloseTo(p.y);
    // …also when the fingers move on
    const moved = viewWith(p, 0.5, 0.55, 3);
    expect(mapPointAt(moved, 0.5, 0.55).x).toBeCloseTo(p.x);
  });

  it('never leaves the map: no space beside it, between whole and MAX_ZOOM', () => {
    for (const v of [zoomBy(WHOLE_MAP, 100, 0, 1), panBy({ z: 2, x: 0.5, y: 0.5 }, 9, -9), zoomBy({ z: 4, x: 0.9, y: 0.1 }, 0.4), zoomBy({ z: 3, x: 0.2, y: 0.8 }, 0.01)]) {
      expect(v.z).toBeGreaterThanOrEqual(1);
      expect(v.z).toBeLessThanOrEqual(MAX_ZOOM);
      for (const c of [v.x, v.y]) {
        expect(c - 0.5 / v.z).toBeGreaterThanOrEqual(-1e-9);
        expect(c + 0.5 / v.z).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
    expect(settle({ z: 1.01, x: 0.5, y: 0.5 })).toEqual(WHOLE_MAP);
    expect(settle({ z: 1.5, x: 0.4, y: 0.4 })).toEqual({ z: 1.5, x: 0.4, y: 0.4 });
    expect(clampView({ z: NaN, x: 0, y: 0 })).toEqual(WHOLE_MAP);
  });

  it('steps under 2 % add up: a slow trackpad pinch', () => {
    let v = { ...WHOLE_MAP };
    for (let i = 0; i < 60; i++) v = zoomBy(v, Math.exp(0.01));
    expect(v.z).toBeCloseTo(Math.exp(0.6), 2);
  });

  it('the style puts the excerpt into the frame', () => {
    expect(zoomStyle(WHOLE_MAP)).toBe('left:0.000%;top:0.000%;width:100.000%;height:100.000%;--rpc-zoom:1.000');
    // the lower right quarter
    expect(zoomStyle({ z: 2, x: 0.75, y: 0.75 })).toBe('left:-100.000%;top:-100.000%;width:200.000%;height:200.000%;--rpc-zoom:2.000');
  });
});
