import { describe, it, expect } from 'vitest';

// ── timeSince ─────────────────────────────────────────────────────────────────
import { imageUrl, timeSince } from '../src/utils';
import type { HAState } from '../src/types';

describe('imageUrl() — a redrawn picture has another address (Roomba+ #321)', () => {
  const at = (state: string, entity_picture: unknown) => imageUrl({ state, attributes: { entity_picture } } as unknown as HAState);
  it('carries the time the picture was drawn', () => {
    expect(at('2026-12-27T16:00:00+00:00', '/api/image_proxy/image.a?token=x')).toBe('/api/image_proxy/image.a?token=x&state=2026-12-27T16%3A00%3A00%2B00%3A00');
    expect(at('2026-12-27T16:00:00+00:00', '/pic.png')).toBe('/pic.png?state=2026-12-27T16%3A00%3A00%2B00%3A00');
  });
  it('leaves an address alone without such a time, and one that holds the picture itself', () => {
    expect(at('unknown', '/a?token=x')).toBe('/a?token=x');
    expect(at('2026-12-27T16:00:00+00:00', 'data:image/svg+xml,x')).toBe('data:image/svg+xml,x');
    expect(at('unknown', undefined)).toBeNull();
    expect(imageUrl(undefined)).toBeNull();
  });
});

describe('timeSince()', () => {
  it('returns locale-aware "just now" for <1 min', () => {
    const iso = new Date(Date.now() - 30000).toISOString();
    expect(timeSince(iso, 'en')).toMatch(/now|minute/i);
  });

  it('returns minutes ago for recent time', () => {
    const iso = new Date(Date.now() - 5 * 60000).toISOString();
    expect(timeSince(iso, 'en')).toMatch(/5 minutes ago/);
  });

  it('returns hours ago for same-day time', () => {
    const iso = new Date(Date.now() - 2 * 3600000).toISOString();
    expect(timeSince(iso, 'en')).toMatch(/2 hours ago/);
  });

  it('returns days ago for older time', () => {
    const iso = new Date(Date.now() - 3 * 86400000).toISOString();
    expect(timeSince(iso, 'en')).toMatch(/3 days ago/);
  });

  it('respects locale — German', () => {
    const iso = new Date(Date.now() - 2 * 3600000).toISOString();
    expect(timeSince(iso, 'de')).toMatch(/vor 2 Stunden/);
  });

  it('falls back gracefully for unrecognised locale', () => {
    const iso = new Date(Date.now() - 10 * 60000).toISOString();
    // Should not throw — returns a string
    expect(typeof timeSince(iso, 'xx-INVALID')).toBe('string');
  });
});

// ── v2.5.0 P3 — formatting through HA ───────────────────────────────────────
import { humanizeSlug, formatState, areaSqftFromEntity, isMetricSystem } from '../src/utils';
import { makeHass, st } from './helpers';

describe('humanizeSlug()', () => {
  it('turns a slug into readable text', () => expect(humanizeSlug('bag_full')).toBe('Bag full'));
  it('leaves an empty string empty', () => expect(humanizeSlug('')).toBe(''));
});

describe('formatState()', () => {
  it('uses hass.formatEntityState when HA provides it', () => {
    const hass = makeHass({ 'sensor.x_readiness': st('lid_open') });
    hass.formatEntityState = () => 'Deckel offen';
    expect(formatState(hass, 'sensor.x_readiness')).toBe('Deckel offen');
  });
  it('passes an explicit state through to HA', () => {
    const hass = makeHass({ 'sensor.x_readiness': st('ready') });
    hass.formatEntityState = (_o, s) => `F(${s})`;
    expect(formatState(hass, 'sensor.x_readiness', 'bin_full')).toBe('F(bin_full)');
  });
  it('falls back to the humanised slug without a formatter, or when it throws', () => {
    const hass = makeHass({ 'sensor.x_phase': st('washing_pad') });
    expect(formatState(hass, 'sensor.x_phase')).toBe('Washing pad');
    hass.formatEntityState = () => { throw new Error('boom'); };
    expect(formatState(hass, 'sensor.x_phase')).toBe('Washing pad');
  });
  it('missing entity → humanised explicit state, or empty', () => {
    expect(formatState(makeHass(), 'sensor.none', 'bag_full')).toBe('Bag full');
    expect(formatState(makeHass(), 'sensor.none')).toBe('');
  });
});

describe('areaSqftFromEntity()', () => {
  it('converts m² (integration ≥ 4.x) to ft²', () =>
    expect(areaSqftFromEntity(st('10', { unit_of_measurement: 'm²' }))).toBeCloseTo(107.64, 1));
  it('keeps ft² as is', () =>
    expect(areaSqftFromEntity(st('100', { unit_of_measurement: 'ft²' }))).toBe(100));
  it('no unit → pre-4.x assumption (ft²)', () => expect(areaSqftFromEntity(st('42'))).toBe(42));
  it('non-numeric / missing → NaN', () => {
    expect(areaSqftFromEntity(st('unknown'))).toBeNaN();
    expect(areaSqftFromEntity(undefined)).toBeNaN();
  });
});

describe('isMetricSystem()', () => {
  const withLength = (length: string) => { const h = makeHass(); h.config = { unit_system: { length } }; return h; };
  it('HA metric reports "km"', () => expect(isMetricSystem(withLength('km'))).toBe(true));
  it('HA US customary reports "mi"', () => expect(isMetricSystem(withLength('mi'))).toBe(false));
  it('"m" is accepted as metric too', () => expect(isMetricSystem(withLength('m'))).toBe(true));
});

// ── v3.0.1 roomLabelText ─────────────────────────────────────────────────
import { roomLabelText } from '../src/utils';
describe('roomLabelText', () => {
  it('full (default), metric', () => expect(roomLabelText('Kitchen', 18.24, {}, true)).toBe('Kitchen / 18.2 m²'));
  it('full, imperial HA → ft² (follows area_unit: auto)', () => expect(roomLabelText('Kitchen', 18.24, {}, false)).toBe('Kitchen / 196 ft²'));
  it('area_unit overrides the HA unit system', () => {
    expect(roomLabelText('K', 10, { area_unit: 'm2' }, false)).toBe('K / 10.0 m²');
    expect(roomLabelText('K', 10, { area_unit: 'sqft' }, true)).toBe('K / 108 ft²');
  });
  it('name only, or no area known → just the name', () => {
    expect(roomLabelText('Kitchen', 18, { map_room_labels: 'name' }, true)).toBe('Kitchen');
    expect(roomLabelText('Kitchen', undefined, {}, true)).toBe('Kitchen');
    expect(roomLabelText('Kitchen', NaN, {}, true)).toBe('Kitchen');
  });
});

// ── v3.0.3 (C2): calendar day in Home Assistant's time zone ───────────────
import { localDateKey } from '../src/utils';
describe('localDateKey (C2)', () => {
  it('an evening in New York is that day, not the next UTC day', () =>
    expect(localDateKey('2026-12-04T01:00:00+00:00', 'America/New_York')).toBe('2026-12-03'));
  it('just after midnight in Berlin is the new day', () =>
    expect(localDateKey('2026-12-03T23:30:00+00:00', 'Europe/Berlin')).toBe('2026-12-04'));
  it('an unknown zone falls back to the browser, unparseable input to its date part', () => {
    expect(localDateKey('2026-12-03T12:00:00Z', 'Not/AZone')).toMatch(/^2026-12-0[34]$/);
    expect(localDateKey('2026-12-03garbage')).toBe('2026-12-03');
  });
});

import { weekdayTime } from '../src/utils';
describe('weekdayTime() — v3.2.1', () => {
  const when = new Date('2026-12-07T08:00:00Z');   // a Monday
  it('day and time in the given zone, the clock of the language', () => {
    expect(weekdayTime(when, 'en', 'Europe/Berlin')).toBe('Mon 09:00 AM');
    expect(weekdayTime(when, 'de', 'Europe/Berlin')).toMatch(/^Mo\.? 09:00$/);
  });
  it('~ before the time of an estimate', () =>
    expect(weekdayTime(when, 'de', 'Europe/Berlin', true)).toMatch(/^Mo\.? ~09:00$/));
  it('an unknown zone falls back to the browser\'s', () =>
    expect(weekdayTime(when, 'en', 'Nowhere/Nothing')).toMatch(/^Mon \d\d:\d\d (AM|PM)$/));
});

import { pastText, timeText, capital } from '../src/utils';
describe('pastText() (3.5)', () => {
  const now = Date.parse('2026-12-25T10:00:00Z');       // Friday, 11:00 in Berlin
  const at = (iso: string, locale = 'en', tz = 'Europe/Berlin') => pastText(new Date(iso), locale, tz, now);
  it('today, yesterday, a weekday within the week, else the date', () => {
    expect(at('2026-12-25T07:30:00Z')).toBe('Today, 8:30 AM');
    expect(at('2026-12-24T07:30:00Z', 'de')).toBe('Gestern, 08:30');
    expect(at('2026-12-19T07:30:00Z', 'de')).toBe('Samstag, 08:30');
    expect(at('2026-12-18T07:30:00Z')).toBe('Dec 18, 8:30 AM');     // a week ago: "Friday" would read as today
  });
  it('the day is Home Assistant\'s, not UTC\'s', () => {
    expect(at('2026-12-24T23:30:00Z')).toBe('Today, 12:30 AM');
    expect(at('2026-12-24T23:30:00Z', 'en', 'UTC')).toBe('Yesterday, 11:30 PM');
  });
  it('an unknown time zone does not throw', () => {
    expect(() => at('2026-12-24T07:30:00Z', 'en', 'Not/AZone')).not.toThrow();
    expect(timeText(new Date('2026-12-24T07:05:00Z'), 'de', 'UTC')).toBe('07:05');
  });
  it('capital() follows the language', () => { expect(capital('istanbul', 'tr')).toBe('İstanbul'); });
});
