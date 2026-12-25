// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { coverageCellColour, COVERAGE_LEGEND_HIGH, COVERAGE_LEGEND_LOW } from '../src/heatmap';
import * as T from '../src/heatmap';
import { toHtml } from './lit-string';
import type { DaySummary } from '../src/types';

/** The templates as markup. */
const renderHeatmap = (...a: Parameters<typeof T.renderHeatmap>): string => { const r = T.renderHeatmap(...a); return typeof r === 'symbol' ? '' : toHtml(r); };
const renderSkeletonHeatmap = (...a: Parameters<typeof T.renderSkeletonHeatmap>): string => { const r = T.renderSkeletonHeatmap(...a); return typeof r === 'symbol' ? '' : toHtml(r); };
const renderSparkline = (...a: Parameters<typeof T.renderSparkline>): string => { const r = T.renderSparkline(...a); return typeof r === 'symbol' ? '' : toHtml(r); };
const renderCalendarLegend = (...a: Parameters<typeof T.renderCalendarLegend>): string => { const r = T.renderCalendarLegend(...a); return typeof r === 'symbol' ? '' : toHtml(r); };

describe('renderSkeletonHeatmap()', () => {
  it('returns an SVG string', () =>
    expect(renderSkeletonHeatmap(4)).toContain('<svg'));

  it('contains skeleton pulse animation', () =>
    expect(renderSkeletonHeatmap(4)).toContain('rpc-skel'));

  it('renders day headers', () => {
    const html = renderSkeletonHeatmap(4);
    expect(html).toContain('Mo');
    expect(html).toContain('Su');
  });
});

describe('renderHeatmap()', () => {
  const emptySummaries: DaySummary[] = [];

  it('returns an SVG string for empty data', () =>
    expect(renderHeatmap(emptySummaries, 28, 'auto')).toContain('<svg'));

  it('renders day headers (Mo through Su)', () => {
    const html = renderHeatmap(emptySummaries, 28, 'auto');
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].forEach(day =>
      expect(html).toContain(day));
  });

  it('completed mission cell has green colour', () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const summaries: DaySummary[] = [
      { date: dateStr, total: 1, completed: 1, stuck: 0, area_sqft: 200, result: 'completed' },
    ];
    expect(renderHeatmap(summaries, 28, 'auto')).toContain('#2d9c4f');
  });

  it('stuck mission cell has red colour (v2.2.0 B2: failure tier)', () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const summaries: DaySummary[] = [
      { date: dateStr, total: 1, completed: 0, stuck: 1, area_sqft: null, result: 'stuck' },
    ];
    expect(renderHeatmap(summaries, 28, 'auto')).toContain('#dc2626');
  });

  it('error day cell has amber colour (v2.2.0 B2: caution tier, was red)', () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const summaries: DaySummary[] = [
      { date: dateStr, total: 2, completed: 0, stuck: 0, area_sqft: null, result: 'error' },
    ];
    const svg = renderHeatmap(summaries, 28, 'auto');
    expect(svg).toContain('#d97706');
    expect(svg).not.toContain('#dc2626');
  });

  it('cancelled day cell stays neutral grey — not caution amber', () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const summaries: DaySummary[] = [
      { date: dateStr, total: 1, completed: 0, stuck: 0, area_sqft: null, result: 'cancelled' },
    ];
    const svg = renderHeatmap(summaries, 28, 'auto');
    expect(svg).toContain('#9ca3af');
    expect(svg).not.toContain('#d97706');
  });

  it('multi-mission day shows dot indicators', () => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const summaries: DaySummary[] = [
      { date: dateStr, total: 3, completed: 3, stuck: 0, area_sqft: 600, result: 'completed' },
    ];
    // Multi-mission dot circles are rendered
    expect(renderHeatmap(summaries, 28, 'auto')).toContain('<circle');
  });

  it('isoDate uses local date not UTC (regression: timezone bug)', () => {
    // Inject a "today" whose UTC date would be yesterday if we used toISOString()
    // We do this by creating a date at 1am in UTC+14 (Kiribati)
    // Instead, verify the cell data-date matches what new Date() gives locally
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const expectedLocal = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const html = renderHeatmap([], 28, 'auto');
    expect(html).toContain(`data-date="${expectedLocal}"`);
  });
});

// ── v1.3 F6b: renderSparkline ─────────────────────────────────────────────────
import { normalisedWifiPct, wifiQualityFromHistogram, normalisedWifiFloor, mmToImagePct } from '../src/heatmap';

describe('renderSparkline()', () => {
  it('returns an SVG element with 7 bars for 7 readings', () => {
    const svg = renderSparkline([65, 70, 68, 55, 42, 60, 63], 42);
    expect(svg).toContain('<svg');
    const rectCount = (svg.match(/<rect/g) ?? []).length;
    expect(rectCount).toBe(7);
  });

  it('renders only actual bars for sparse data — no zero-padding', () => {
    // 1 reading → 1 bar, not 7 bars with 6 leading zeros
    const svg = renderSparkline([85], 85);
    const rectCount = (svg.match(/<rect/g) ?? []).length;
    expect(rectCount).toBe(1);
  });

  it('renders 3 bars for 3 readings', () => {
    const svg = renderSparkline([60, 75, 50], 50);
    const rectCount = (svg.match(/<rect/g) ?? []).length;
    expect(rectCount).toBe(3);
  });

  it('colours green when min >= 60', () => {
    const svg = renderSparkline([65, 70, 75, 80, 60, 72, 68], 60);
    expect(svg).toContain('var(--rpc-green)');
  });

  it('colours amber when min is 40–59', () => {
    const svg = renderSparkline([65, 70, 68, 55, 45, 60, 63], 45);
    expect(svg).toContain('var(--rpc-amber)');
  });

  it('colours red when min < 40', () => {
    const svg = renderSparkline([65, 70, 35, 55, 42, 60, 63], 35);
    expect(svg).toContain('var(--rpc-red)');
  });

  it('returns empty string for empty readings array', () => {
    expect(renderSparkline([], 0)).toBe('');
  });
});

describe('normalisedWifiPct()', () => {
  // v2.0.1 bug fix (found via screenshot review, confirmed against
  // integration source): the 5-element case is a COUNT histogram
  // (sensor.py: "wlBars is a 5-element histogram (index = signal bucket,
  // value = count)"), NOT already-computed percentages. The previous
  // version of this test asserted pass-through behaviour that only
  // "happened to work" because its fixture's counts summed to exactly
  // 100 — a coincidence that masked the bug rather than testing for it.
  it('5-element histogram: normalises counts to % of total reading count', () => {
    // counts [0,1,1,0,3] sum to 5, not 100 — this is the case that exposes
    // the bug: pass-through would wrongly return [0,1,1,0,3] (≈0%/1%/1%/0%/3%)
    expect(normalisedWifiPct([0, 1, 1, 0, 3])).toEqual([0, 20, 20, 0, 60]);
  });

  it('5-element histogram: a fixture that sums to 100 is numerically identical to pass-through (regression coincidence guard)', () => {
    // Retained to document the lucky-coincidence case from the original
    // (buggy) test — both formulas agree only because this fixture's
    // counts sum to exactly 100.
    expect(normalisedWifiPct([0, 35, 65, 0, 0])).toEqual([0, 35, 65, 0, 0]);
  });

  it('5-element histogram with all-zero input: returns all zeros, not NaN from a 0/0 division', () => {
    expect(normalisedWifiPct([0, 0, 0, 0, 0])).toEqual([0, 0, 0, 0, 0]);
  });

  it('legacy scalar time-series: multiplies by 25 when length != 5 and all values <= 4', () => {
    // 7-element reading array — older integration versions per
    // REST_API_CONTRACT.md's own 6-element example payload; genuinely a
    // different data shape from the 5-element count histogram, unchanged
    // by the v2.0.1 fix.
    expect(normalisedWifiPct([0, 1, 2, 3, 4, 3, 2])).toEqual([0, 25, 50, 75, 100, 75, 50]);
  });

  it('passes through unchanged when length != 5 and any value > 4 (already percentage)', () => {
    expect(normalisedWifiPct([60, 75, 80])).toEqual([60, 75, 80]);
  });

  it('returns empty array for empty input', () => {
    expect(normalisedWifiPct([])).toEqual([]);
  });
});

// ── v2.0.1: weighted-mean signal quality from the count histogram ───────────
describe('wifiQualityFromHistogram()', () => {
  it('matches the integration\'s own per-mission formula for a known distribution', () => {
    // weighted mean = (0*0 + 1*1 + 2*1 + 3*0 + 4*3) / 5 = (0+1+2+0+12)/5 = 3.0
    // quality% = 3.0 / 4 * 100 = 75.0
    expect(wifiQualityFromHistogram([0, 1, 1, 0, 3])).toBe(75);
  });

  it('all readings in the strongest bucket → 100%', () => {
    expect(wifiQualityFromHistogram([0, 0, 0, 0, 5])).toBe(100);
  });

  it('all readings in the weakest bucket → 0%', () => {
    expect(wifiQualityFromHistogram([5, 0, 0, 0, 0])).toBe(0);
  });

  it('returns null for an all-zero histogram (no readings) rather than NaN', () => {
    expect(wifiQualityFromHistogram([0, 0, 0, 0, 0])).toBeNull();
  });

  it('returns null for a non-5-element array (not a histogram)', () => {
    expect(wifiQualityFromHistogram([0, 1, 2, 3, 4, 3, 2])).toBeNull();
  });

  it('returns null for an empty array', () => {
    expect(wifiQualityFromHistogram([])).toBeNull();
  });
});

describe('mmToImagePct()', () => {
  it('maps centre of extent to 50%', () => {
    const result = mmToImagePct(0, 0, -1000, 1000, -1000, 1000);
    expect(result.left).toBe('50.0%');
    expect(result.top).toBe('50.0%');
  });

  it('maps xMm=xMin to left=0%', () => {
    const result = mmToImagePct(-1000, 0, -1000, 1000, -1000, 1000);
    expect(result.left).toBe('0.0%');
  });

  it('inverts y-axis: yMm=yMax maps to top=0% (top of image)', () => {
    // y increases upward in pose space but downward in CSS — yMax is top of image
    const result = mmToImagePct(0, 1000, -1000, 1000, -1000, 1000);
    expect(result.top).toBe('0.0%');
  });

  it('inverts y-axis: yMm=yMin maps to top=100% (bottom of image)', () => {
    const result = mmToImagePct(0, -1000, -1000, 1000, -1000, 1000);
    expect(result.top).toBe('100.0%');
  });
});

describe('normalisedWifiFloor()', () => {
  it('multiplies by 25 for wlBars value <= 4', () => {
    expect(normalisedWifiFloor(1)).toBe(25);
    expect(normalisedWifiFloor(2)).toBe(50);
    expect(normalisedWifiFloor(0)).toBe(0);
    expect(normalisedWifiFloor(4)).toBe(100);
  });

  it('passes through unchanged for value > 4 (already percentage)', () => {
    expect(normalisedWifiFloor(38)).toBe(38);
    expect(normalisedWifiFloor(75)).toBe(75);
  });
});

// ── Fixed-size SVG regression (B4 fix) ───────────────────────────────────────
describe('renderHeatmap() — fixed-size SVG (no CSS scaling)', () => {
  it('SVG has explicit width and height attributes, not just viewBox', () => {
    const html = renderHeatmap([], 28, 'auto');
    // Must have width="NNN" height="NNN" attributes for natural-size rendering
    expect(html).toMatch(/width="\d+"/);
    expect(html).toMatch(/height="\d+"/);
  });

  it('SVG width is ≤ 210px — enlarged in v1.5 (200px at 7 cols × 24px cell)', () => {
    // v1.5.0: CELL 16→24, width 142px→200px. Upper bound guards against regression.
    const html = renderHeatmap([], 28, 'auto');
    const match = html.match(/width="(\d+)"/);
    expect(match).not.toBeNull();
    const w = parseInt(match![1], 10);
    expect(w).toBeLessThanOrEqual(210);
  });

  it('day labels use font-size ≤ 9 — not oversized on mobile', () => {
    const html = renderHeatmap([], 28, 'auto');
    const match = html.match(/font-size="(\d+)"/);
    expect(match).not.toBeNull();
    const fs = parseInt(match![1], 10);
    expect(fs).toBeLessThanOrEqual(9);
  });

  it('week-start date labels rendered in label column for col=0 cells', () => {
    // A date in any month — first cell of a row (col=0) should have a day-number text label
    const html = renderHeatmap([], 28, 'auto');
    // text-anchor="end" appears on week-start labels (right-aligned in LABEL_COL)
    expect(html).toContain('text-anchor="end"');
  });
});

describe('renderSkeletonHeatmap() — fixed-size SVG', () => {
  it('SVG has explicit width and height attributes', () => {
    const html = renderSkeletonHeatmap(4);
    expect(html).toMatch(/width="\d+"/);
    expect(html).toMatch(/height="\d+"/);
  });
});

// ── F16: Dirt density opacity modulation ─────────────────────────────────────
describe('renderHeatmap() — F16 dirt density opacity', () => {
  const day = (date: string, opts: Partial<import('../src/types').DaySummary> = {}) => ({
    date, total: 1, completed: 1, stuck: 0, area_sqft: 100, result: 'completed' as const, ...opts,
  });

  // Bug fix: previously hardcoded to '2026-06-01'. renderHeatmap(..., 7, ...)
  // builds its window relative to the REAL wall-clock `new Date()`, so a
  // fixed literal date silently falls outside the 7-day window as calendar
  // time passes the suite no longer being run on/near 2026-06-01 — the cell
  // is never generated and match() returns null, which looks like a product
  // bug but is actually just test staleness. Using "2 days ago" keeps the
  // fixture inside the window indefinitely.
  const recentDate = (() => {
    const d = new Date(Date.now() - 2 * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  it('cell renders without opacity attribute when showDirtDensity false (default)', () => {
    const html = renderHeatmap([day(recentDate, { relative_to_baseline: 2.0 })], 7, 'auto');
    // No opacity attribute should appear when flag is off
    expect(html).not.toContain('opacity=');
  });

  it('cell has opacity < 1.0 when relative_to_baseline < 1.0 (cleaner than usual)', () => {
    const html = renderHeatmap([day(recentDate, { relative_to_baseline: 0.5 })], 7, 'auto', 'en-US', true);
    expect(html).toContain('opacity="');
    // 0.5 + 0.5/4 = 0.625 → clamped to 0.63
    const match = html.match(/opacity="([\d.]+)"/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1])).toBeLessThan(1.0);
  });

  it('cell opacity at max 1.0 when relative_to_baseline is high', () => {
    const html = renderHeatmap([day(recentDate, { relative_to_baseline: 4.0 })], 7, 'auto', 'en-US', true);
    const match = html.match(/opacity="([\d.]+)"/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1])).toBe(1.0);
  });

  it('cell opacity clamped to minimum 0.5 when relative_to_baseline is 0', () => {
    const html = renderHeatmap([day(recentDate, { relative_to_baseline: 0 })], 7, 'auto', 'en-US', true);
    const match = html.match(/opacity="([\d.]+)"/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1])).toBe(0.5);
  });

  it('opacity attribute absent when relative_to_baseline is null', () => {
    const html = renderHeatmap([day(recentDate, { relative_to_baseline: null })], 7, 'auto', 'en-US', true);
    expect(html).not.toContain('opacity=');
  });
});

// ── v2.5.0 F11 — exact coverage-map frame ────────────────────────────────────
import { coverageExtentFromAttrs, coverageToImagePct, coverageToImagePctNum, coverageContentBox, coverageFrameStyles } from '../src/heatmap';

describe('coverageToImagePctNum() — mirrors GridStore.render_heatmap', () => {
  // A wide, short floor: 6000 × 2000 mm of cell centres, 150 mm cells.
  // Renderer: square canvas of side 6150 mm (max span + cell), grid anchored
  // top-left, so the content box is 6150 × 2150 mm and the rest transparent.
  const ext = coverageExtentFromAttrs({
    x_min_mm: 75, x_max_mm: 6075, y_min_mm: 75, y_max_mm: 2075, cell_size_mm: 150,
  })!;

  it('reads extent and cell size from the entity attributes', () =>
    expect(ext).toEqual({ xMin: 75, xMax: 6075, yMin: 75, yMax: 2075, cellMm: 150 }));

  it('content box = span + one cell per axis; square side = the larger', () =>
    expect(coverageContentBox(ext)).toEqual({ wMm: 6150, hMm: 2150, totalMm: 6150 }));

  it('the top-left cell centre sits half a cell in from the content corner', () => {
    const p = coverageToImagePctNum(ext, 75, 2075);
    expect(p.x).toBeCloseTo(75 / 6150 * 100, 6);
    expect(p.y).toBeCloseTo(75 / 2150 * 100, 6);
  });

  it('the bottom-right cell centre sits half a cell in from the opposite corner', () => {
    const p = coverageToImagePctNum(ext, 6075, 75);
    expect(p.x).toBeCloseTo(6075 / 6150 * 100, 6);
    expect(p.y).toBeCloseTo(2075 / 2150 * 100, 6);
  });

  it('negative control: without cell size the old per-axis stretch is used', () => {
    const old = coverageToImagePctNum({ ...ext, cellMm: null }, 6075, 75);
    expect(old.y).toBeCloseTo(100, 6);
    expect(old.x).toBeCloseTo(100, 6);
  });

  it('y is flipped (north up), like the renderer', () => {
    const top = coverageToImagePctNum(ext, 1000, 2000);
    const bottom = coverageToImagePctNum(ext, 1000, 100);
    expect(top.y).toBeLessThan(bottom.y);
  });

  it('a single-cell grid does not divide by zero', () => {
    const one = coverageExtentFromAttrs({ x_min_mm: 75, x_max_mm: 75, y_min_mm: 75, y_max_mm: 75, cell_size_mm: 150 })!;
    const p = coverageToImagePctNum(one, 75, 75);
    expect(p.x).toBeCloseTo(25, 6);   // (0 + 75) / (150 + 150)
    expect(p.y).toBeCloseTo(25, 6);
  });

  it('CSS variant formats as percentages', () =>
    expect(coverageToImagePct(ext, 75, 2075)).toEqual({ left: '1.2%', top: '3.5%' }));

  it('incomplete extent → null (no overlay rather than a wrong one)', () => {
    expect(coverageExtentFromAttrs({ x_min_mm: 0, x_max_mm: 1 })).toBeNull();
    expect(coverageExtentFromAttrs(undefined)).toBeNull();
    expect(coverageExtentFromAttrs({ x_min_mm: 0, x_max_mm: 1, y_min_mm: 0, y_max_mm: 1, cell_size_mm: 0 })!.cellMm).toBeNull();
  });
});

describe('coverageFrameStyles() — #20 crop + viewport cap', () => {
  it('wide floor: wrapper takes the content aspect, picture scaled so content fills it', () => {
    const ext = coverageExtentFromAttrs({ x_min_mm: 75, x_max_mm: 6075, y_min_mm: 75, y_max_mm: 2075, cell_size_mm: 150 })!;
    const f = coverageFrameStyles(ext);
    expect(f.wrap).toContain('aspect-ratio:2.8605');
    expect(f.wrap).toContain('calc(70vh * 2.8605)');
    expect(f.img).toBe('width:100.000%;height:auto');   // square side == content width
  });

  it('tall floor: picture wider than the wrapper, right part cropped', () => {
    const ext = coverageExtentFromAttrs({ x_min_mm: 75, x_max_mm: 1575, y_min_mm: 75, y_max_mm: 6075, cell_size_mm: 150 })!;
    const f = coverageFrameStyles(ext);
    expect(f.wrap).toContain('aspect-ratio:0.2683');
    expect(f.img).toBe(`width:${(6150 / 1650 * 100).toFixed(3)}%;height:auto`);
  });

  it('no extent / no cell size → the full square, capped at 70vh', () => {
    expect(coverageFrameStyles(null).wrap).toBe('aspect-ratio:1 / 1;width:min(100%, 70vh)');
  });
});

// ── v3.0.1 #30 (@djdelorie): first day of the week from the HA profile ──────
import { firstWeekdayIndex } from '../src/heatmap';
import { afterEach } from 'vitest';

/** Map each rendered cell to its column x and check that every column holds
 *  one weekday only; returns the weekday (JS index) per column, left→right. */
function columnWeekdays(svg: string): number[] {
  const byX = new Map<number, Set<number>>();
  for (const m of svg.matchAll(/data-date="(\d{4})-(\d{2})-(\d{2})"[^>]*>\s*<rect [^>]*?\bx="(-?[\d.]+)"/g)) {
    const wd = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
    const x = Number(m[4]);
    if (!byX.has(x)) byX.set(x, new Set());
    byX.get(x)!.add(wd);
  }
  const xs = [...byX.keys()].sort((a, b) => a - b);
  return xs.map(x => {
    const set = byX.get(x)!;
    expect(set.size).toBe(1);
    return [...set][0];
  });
}
function headerLabels(svg: string): string[] {
  return [...svg.matchAll(/<text [^>]*y="13"[^>]*>([^<]+)<\/text>/g)].map(m => m[1]);
}

describe('firstWeekdayIndex() — #30', () => {
  const origLocale = Intl.Locale;
  afterEach(() => { (Intl as unknown as { Locale: unknown }).Locale = origLocale; });

  it('explicit profile day wins over the language', () => {
    expect(firstWeekdayIndex({ language: 'de', locale: { language: 'de', first_weekday: 'sunday' } })).toBe(0);
    expect(firstWeekdayIndex({ language: 'en-US', locale: { language: 'en-US', first_weekday: 'monday' } })).toBe(1);
    expect(firstWeekdayIndex({ language: 'en', locale: { first_weekday: 'saturday' } })).toBe(6);
  });

  it("'language' follows the locale convention (US → Sunday, DE → Monday)", () => {
    expect(firstWeekdayIndex({ language: 'en-US', locale: { language: 'en-US', first_weekday: 'language' } })).toBe(0);
    expect(firstWeekdayIndex({ language: 'de', locale: { language: 'de', first_weekday: 'language' } })).toBe(1);
  });

  it('browser without week info: en-US → Sunday, everything else → Monday', () => {
    (Intl as unknown as { Locale: unknown }).Locale = class { constructor(_: string) { /* no weekInfo */ } };
    expect(firstWeekdayIndex({ language: 'en-US', locale: { language: 'en-US', first_weekday: 'language' } })).toBe(0);
    expect(firstWeekdayIndex({ language: 'fr', locale: { language: 'fr', first_weekday: 'language' } })).toBe(1);
  });

  it('getWeekInfo() (newer browsers) is used when present', () => {
    (Intl as unknown as { Locale: unknown }).Locale = class {
      constructor(_: string) { /* */ }
      getWeekInfo() { return { firstDay: 6 }; }   // Saturday
    };
    expect(firstWeekdayIndex({ language: 'ar-EG', locale: { language: 'ar-EG', first_weekday: 'language' } })).toBe(6);
  });

  it('no locale block (old frontend / test harness) still yields a valid day', () => {
    const d = firstWeekdayIndex({ language: 'de' });
    expect(d).toBe(1);
    expect(firstWeekdayIndex(undefined)).toBeGreaterThanOrEqual(0);
  });
});

describe('renderHeatmap() — first day of the week (#30)', () => {
  it('default stays Monday-first (unchanged layout)', () => {
    const svg = renderHeatmap([], 28, 'auto');
    expect(headerLabels(svg)).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
    const cols = columnWeekdays(svg);
    expect(cols[0]).toBe(1);
  });

  it('Sunday-first: headers and cells both start on Sunday', () => {
    const svg = renderHeatmap([], 28, 'auto', 'en-US', false, 'en', 0);
    expect(headerLabels(svg)).toEqual(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']);
    const cols = columnWeekdays(svg);
    expect(cols).toEqual([0, 1, 2, 3, 4, 5, 6].slice(0, cols.length));
  });

  it('Saturday-first in German: labels rotate with the cells', () => {
    const svg = renderHeatmap([], 35, 'auto', 'de', false, 'de', 6);
    expect(headerLabels(svg)).toEqual(['Sa', 'So', 'Mo', 'Di', 'Mi', 'Do', 'Fr']);
    expect(columnWeekdays(svg)[0]).toBe(6);
  });

  it('every requested day is still shown, today included', () => {
    const svg = renderHeatmap([], 28, 'auto', 'en-US', false, 'en', 0);
    const dates = [...svg.matchAll(/data-date="([\d-]+)"/g)].map(m => m[1]);
    const t = new Date();
    const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    expect(dates).toContain(today);
    expect(dates.length).toBeGreaterThanOrEqual(28);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it('loading skeleton uses the same first day', () => {
    expect(headerLabels(renderSkeletonHeatmap(4, 'en', 0))[0]).toBe('Su');
    expect(headerLabels(renderSkeletonHeatmap(4, 'en'))[0]).toBe('Mo');
  });
});

// ── v3.0.2 #38: the coverage picture mirrored and turned (integration ≥ 4.3.2)
import { coverageUnit, coverageContentUnitBox } from '../src/heatmap';

describe('coverage picture frame — mirror and quarter turns (#38)', () => {
  const CELL = 200;
  const centres: [number, number][] = [[100, 100], [5900, 100], [100, 2100], [3100, 1100], [5900, 2100]];
  const mk = (mirror: boolean, turns: number) => {
    const xs = centres.map(c => c[0]), ys = centres.map(c => c[1]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    const side = Math.max(bx1 - bx0, by1 - by0) + CELL;
    const xLo = mirror ? bx1 - side : bx0, xHi = mirror ? bx1 : bx0 + side;
    const size = 400, scale = size / side, cellPx = CELL * scale;
    const drawnAt = (x: number, y: number) => {
      let px = mirror ? (xHi - x) * scale : (x - xLo) * scale;
      let py = (by1 - y) * scale;
      for (let i = 0; i < turns; i++) [px, py] = [size - py - cellPx, px];
      return { p: (px + cellPx / 2) / size, q: (py + cellPx / 2) / size };
    };
    const ext = coverageExtentFromAttrs({
      cell_size_mm: CELL, x_min_mm: bx0, x_max_mm: bx1, y_min_mm: by0, y_max_mm: by1,
      render_extent_mm: { x_min: xLo, x_max: xHi, y_min: by1 - side, y_max: by1, size_px: size, mirror_x: mirror, quarter_turns: turns },
    })!;
    return { ext, drawnAt };
  };
  for (const mirror of [false, true]) for (const turns of [0, 1, 2, 3]) {
    it(`mirror=${mirror}, ${turns * 90}°: each cell centre where the integration draws it`, () => {
      const { ext, drawnAt } = mk(mirror, turns);
      for (const [x, y] of centres) {
        const got = coverageUnit(ext, x, y), want = drawnAt(x, y);
        expect(got.p).toBeCloseTo(want.p, 9); expect(got.q).toBeCloseTo(want.q, 9);
      }
    });
    it(`mirror=${mirror}, ${turns * 90}°: pins in % of the cropped content stay inside it`, () => {
      const { ext } = mk(mirror, turns);
      for (const [x, y] of centres) {
        const p = coverageToImagePctNum(ext, x, y);
        expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(100);
        expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(100);
      }
      const b = coverageContentUnitBox(ext)!;
      // 6.0 m × 2.2 m of cells: wide unturned, tall after a quarter turn.
      const aspect = (b.u1 - b.u0) / (b.v1 - b.v0);
      if (turns % 2 === 0) expect(aspect).toBeCloseTo(6000 / 2200, 6); else expect(aspect).toBeCloseTo(2200 / 6000, 6);
    });
  }
  it('without render_extent_mm the 2.5–3.0.1 frame is kept, byte for byte', () => {
    const ext = coverageExtentFromAttrs({ cell_size_mm: 200, x_min_mm: 100, x_max_mm: 5900, y_min_mm: 100, y_max_mm: 2100 })!;
    expect(ext.frame).toBeUndefined();
    const f = coverageFrameStyles(ext);
    expect(f.img).toBe('width:100.000%;height:auto');
    const p = coverageToImagePctNum(ext, 100, 2100);
    expect(p.x).toBeCloseTo(100 / 6000 * 100, 9); expect(p.y).toBeCloseTo(100 / 2200 * 100, 9);
  });
  it('mirrored 90°: the picture is shifted so the content fills the frame', () => {
    const { ext } = mk(true, 1);
    const f = coverageFrameStyles(ext);
    expect(f.img).toContain('position:absolute');
    expect(f.wrap).toContain('aspect-ratio:0.3667');
  });
});

describe('renderHeatmap — v3.1 access (U31, U36, C19)', () => {
  const today = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const yest = new Date(today); yest.setDate(today.getDate() - 1);
  const data = [
    { date: iso(yest), total: 2, completed: 1, stuck: 1, area_sqft: null, result: 'stuck' },
    { date: iso(today), total: 1, completed: 1, stuck: 0, area_sqft: null, result: 'completed' },
  ] as never;
  const svg = renderHeatmap(data, 28, 'auto', 'de-DE', false, 'de', 1);

  it('cells sit in rows (WAI-ARIA grid), one day in the Tab order: today', () => {
    expect(svg).toContain('role="row"');
    expect(svg.match(/tabindex="0"/g)?.length).toBe(1);
    expect(svg).toMatch(new RegExp(`data-date="${iso(today)}"[^>]*tabindex="0"`));
  });
  it('labels in the user\'s language, the result in words', () => {
    expect(svg).toContain('2 Missionen, steckte fest');
    expect(svg).toContain('keine Mission');
    expect(svg).not.toContain('no missions');
  });
  it('a stuck day carries a mark, not only its colour; a completed one none', () => {
    const stuckCell = svg.match(new RegExp(`data-date="${iso(yest)}"[\\s\\S]*?</g>`))?.[0] ?? '';
    expect(stuckCell).toContain('✕');
    const okCell = svg.match(new RegExp(`data-date="${iso(today)}"[\\s\\S]*?</g>`))?.[0] ?? '';
    expect(okCell).not.toContain('✕');
  });
});

import { missionResultText } from '../src/heatmap';
describe('missionResultText (C19 — no raw slugs)', () => {
  it('names each result group in the language; an unknown slug is humanised', () => {
    expect(missionResultText('stuck_and_resumed', 'de')).toBe('abgeschlossen');
    expect(missionResultText('blocked_timeout', 'en')).toBe('did not start: blocked for too long');
    expect(missionResultText('cancelled_by_user', 'fr')).toBe('annulée');
    expect(missionResultText('error_battery', 'it')).toBe('errore');
    expect(missionResultText('teleported', 'en')).not.toContain('_');
  });
});

describe('coverageCellColour() — v3.2.1, the integration\'s heatmap colours', () => {
  it('follows grid_store.py render_heatmap: (30·(1−w), 100·(1−w), 255·w)', () => {
    expect(coverageCellColour(1)).toBe('rgb(0, 0, 255)');
    expect(coverageCellColour(0)).toBe('rgb(30, 100, 0)');
    expect(coverageCellColour(0.5)).toBe('rgb(15, 50, 128)');
  });
  it('clamps the weight', () => {
    expect(coverageCellColour(2)).toBe(coverageCellColour(1));
    expect(coverageCellColour(-1)).toBe(coverageCellColour(0));
  });
  it('the legend dots: a cell visited nearly always, one rarely', () => {
    expect(COVERAGE_LEGEND_HIGH).toBe('rgb(0, 0, 255)');
    expect(COVERAGE_LEGEND_LOW).toBe(coverageCellColour(0.15));
  });
});

// ── v3.5 (V4): a calendar one can read ───────────────────────────────────
describe('calendar: months, today, legend (3.5)', () => {
  const days = (over: Record<string, string>): DaySummary[] => Object.entries(over)
    .map(([date, result]) => ({ date, total: 1, completed: 1, stuck: 0, area_sqft: null, result }) as DaySummary);
  const texts = (html: string, cls: string) => {
    const d = document.createElement('div'); d.innerHTML = html;
    return [...d.querySelectorAll(cls)].map(e => e.textContent);
  };

  it('names the month in the first week and where it changes, not on every row', () => {
    // 28 days to Friday 8 January 2027, weeks from Monday: 7 Dec … 4 Jan.
    // Not the day the tests were written: a calendar that ignores the day it
    // is given would pass then.
    const html = renderHeatmap([], 28, 'auto', 'en-US', false, 'en', 1, '2027-01-08');
    expect(texts(html, '.rpc-cal-month')).toEqual(['Dec', 'Jan']);
    expect(texts(html, 'g[role="row"] .rpc-cal-label:not(.rpc-cal-month)')).toEqual(['7', '14', '21', '28', '4']);
  });

  it('outlines today, in Home Assistant\'s day, and tells a screen reader', () => {
    const html = renderHeatmap([], 28, 'auto', 'en-US', false, 'en', 1, '2027-01-08');
    const d = document.createElement('div'); d.innerHTML = html;
    const current = [...d.querySelectorAll('[aria-current="date"]')];
    expect(current.map(c => c.getAttribute('data-date'))).toEqual(['2027-01-08']);
    expect(d.querySelectorAll('.rpc-cal-today')).toHaveLength(1);
    expect(current[0].querySelector('.rpc-cal-today')).not.toBeNull();
    expect(d.querySelector('[data-date="2027-01-09"]')).toBeNull();
  });

  it('the legend names only the colours the calendar shows', () => {
    const data = days({ '2027-01-03': 'completed', '2027-01-04': 'stuck', '2026-10-01': 'error' });
    const html = renderCalendarLegend(data, 28, 'en', '2027-01-08');
    expect(texts(html, 'li')).toEqual(['Completed', '✕Stuck']);        // the error is older than the calendar
    expect(renderCalendarLegend([], 28, 'en', '2027-01-08')).toBe('');
  });
});
