import { html, svg, nothing, TemplateResult, SVGTemplateResult } from 'lit-html';
import { DaySummary } from './types.js';
import { t, WEEKDAY_LABELS_SHORT } from './i18n/index.js';
import { capital, humanizeSlug } from './utils.js';

// ── Heatmap cell colours (semantic — intentionally not theme-variable mapped)
// These are data-meaning colours, not brand colours. They must be consistent
// regardless of the active HA theme so users can parse the calendar at a glance.
// v2.2.0 B2: colours follow the three-tier mission classification introduced
// in v2.0.2 (✓ success / ⚠ caution / ✗ failure). Before this fix the two
// were INVERTED relative to the tiers: a day whose worst mission was `stuck`
// (a hard failure — robot never recovered) rendered amber, while a day whose
// worst mission was `error` (caution tier — mission ended, e.g. a brush jam
// the user cleared) rendered red. Field report: a day containing only two
// ⚠-tier missions showed a red cell.
//
// Note this is a REMAP of the server-side DaySummary.result (5-value enum),
// not a client-side tier computation — format=summary carries no per-mission
// results, so the cell can only be as precise as the integration's dominant
// value. Two integration-side coarseness issues found during this release
// were fixed in integration 3.2.1 (dominance now ranks stuck > error, and
// error_*/cancelled_by_user variants are bucketed instead of falling
// through to 'none'); this remap is deliberately version-agnostic — it maps
// result VALUES, not orderings, so it renders both 3.2.0 and 3.2.1 shapes
// correctly. `cancelled` deliberately stays neutral grey rather than caution
// amber: a day whose ONLY missions were user-cancelled (the sole way
// `cancelled` becomes dominant) is not a warning condition at day granularity.
/** v3.1 (U36): a mark on the cells whose colour alone carried a warning. */
const RESULT_MARK: Record<string, string> = { stuck: '✕', error: '!' };

/** A mission or day result in words (v3.1, C19: no raw slugs on screen). */
export function missionResultText(result: string, lang: string): string {
  if (result === 'completed' || result === 'stuck_and_resumed') return t(lang, 'aria.resultCompleted');
  if (result === 'blocked_timeout') return t(lang, 'history.neverStarted');
  if (result === 'stuck' || result === 'stuck_and_abandoned') return t(lang, 'aria.resultStuck');
  if (result === 'cancelled' || result === 'cancelled_by_user') return t(lang, 'aria.resultCancelled');
  if (result === 'error' || result.startsWith('error_')) return t(lang, 'aria.resultError');
  return humanizeSlug(result);
}
const resultName = missionResultText;

const COLOURS: Record<string, string> = {
  completed: '#2d9c4f',   // ✓ success tier
  stuck:     '#dc2626',   // ✗ failure tier (was amber — inverted)
  error:     '#d97706',   // ⚠ caution tier (was red — inverted)
  cancelled: '#9ca3af',
  none:      'var(--rpc-cell-empty, var(--rpc-grey-light, #e5e7eb))',
};

// ── Compact cell constants — fixed pixel geometry, no CSS scaling ────────────
// The SVG has explicit width/height attributes so it renders at exactly this
// size and never stretches to fill the card width. Width at 7 cols:
//   label_col + 7 × cellSize + 6 × cellGap = 28 + 7×24 + 6×2 = 28+168+12 = 208px
// v1.5.0: CELL 16→24, LABEL_COL 18→20, HEADER_H 16→18 for improved readability
// and touch target size (28×28px vs previous 18×18px). Week-start dates added
// to label column to justify the 20px reservation.
const CELL      = 24;   // px — visible cell square (was 16)
const CELL_GAP  = 2;    // px — gap between cells
const LABEL_COL = 28;   // px — left column: week-start day and month (v3.5; was 20)
const HEADER_H  = 18;   // px — height of the day-header row (was 16)
const STEP      = CELL + CELL_GAP;

function svgW(cols = 7): number { return LABEL_COL + cols * STEP - CELL_GAP; }
function svgH(numWeeks: number): number { return HEADER_H + numWeeks * STEP - CELL_GAP + 4; }

function formatDate(date: Date, locale: string): string {
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

/** Local-time ISO date (YYYY-MM-DD). Never use toISOString() — that's UTC and breaks for UTC+ users. */
function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Noon of a calendar day (today without one): days are counted from here,
 *  and noon exists on every day a clock change shortens. */
function dayDate(key?: string): Date {
  const m = key ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date();
}

/**
 * v3.0.1 (#30): first day of the week as a JS day index (0 = Sunday …
 * 6 = Saturday), from the user's HA profile setting. Mirrors the HA
 * frontend: an explicit day name wins; 'language' (or no setting) asks the
 * browser for the locale's convention (Intl.Locale getWeekInfo()/weekInfo,
 * firstDay 1 = Monday … 7 = Sunday). Browsers without week info fall back
 * to Sunday for en-US and Monday otherwise — the same fallback HA uses, so
 * the heatmap matches HA's own date pickers.
 */
const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function firstWeekdayIndex(hass: { language?: string; locale?: { language?: string; first_weekday?: string } } | undefined): number {
  const setting = hass?.locale?.first_weekday;
  const named = setting ? WEEKDAY_NAMES.indexOf(setting) : -1;
  if (named >= 0) return named;
  const language = hass?.locale?.language || hass?.language || 'en';
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const loc: any = new (Intl as any).Locale(language);
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo;
    const fd = info?.firstDay;
    if (typeof fd === 'number' && fd >= 1 && fd <= 7) return fd % 7;
  } catch { /* invalid tag or no Intl.Locale — fall through */ }
  return language === 'en-US' || language === 'en' ? 0 : 1;
}

/** Day labels for the seven columns, starting at `firstDay` (JS index).
 *  WEEKDAY_LABELS_SHORT is Monday-first. */
function columnLabels(lang: string, firstDay: number): string[] {
  const monFirst = WEEKDAY_LABELS_SHORT[lang] ?? WEEKDAY_LABELS_SHORT.en;
  return Array.from({ length: 7 }, (_, d) => monFirst[((firstDay + d) % 7 + 6) % 7]);
}

export function renderHeatmap(
  summaries: DaySummary[],
  days: number,
  _areaUnit: 'auto' | 'sqft' | 'm2',
  locale = 'en-US',
  showDirtDensity = false,   // F16: modulate cell opacity by relative_to_baseline
  lang = 'en',
  firstDay = 1,              // v3.0.1 #30: JS day index of the first column (1 = Monday)
  todayKey?: string,         // v3.5: today in Home Assistant's time zone (YYYY-MM-DD)
): TemplateResult {
  // Build date map
  const byDate = new Map<string, DaySummary>();
  for (const s of summaries) byDate.set(s.date, s);

  // Build grid: oldest top-left, today bottom-right, aligned to firstDay
  const today = dayDate(todayKey);
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - (days - 1));
  const dow = (startDate.getDay() - firstDay + 7) % 7; // column of startDate
  startDate.setDate(startDate.getDate() - dow);

  const numWeeks = Math.ceil((days + dow) / 7);

  const cells: { date: Date; summary: DaySummary | null; col: number; row: number }[] = [];
  for (let week = 0; week < numWeeks; week++) {
    for (let d = 0; d < 7; d++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + week * 7 + d);
      if (date > today) continue;
      cells.push({ date, summary: byDate.get(isoDate(date)) ?? null, col: d, row: week });
    }
  }

  const W = svgW();
  const H = svgH(numWeeks);
  const dayLabels = columnLabels(lang, firstDay);
  const todayIso = isoDate(today);

  // Cells — v3.1 (U31, U36, C19): a grid of rows (WAI-ARIA grid), one day
  // in the Tab order (the newest; the card's keydown handler moves with the
  // arrow keys), labels in the user's language, and the result as a symbol
  // as well as a colour.
  const focusDate = cells.length ? isoDate(cells[cells.length - 1].date) : '';
  const month = (d: Date) => d.toLocaleDateString(locale, { month: 'short' });

  const cellSvg = (cell: typeof cells[number]): SVGTemplateResult => {
    const x = LABEL_COL + cell.col * STEP;
    const y = HEADER_H + cell.row * STEP;
    const result = String(cell.summary?.result ?? 'none');
    const total  = cell.summary?.total ?? 0;
    const iso    = isoDate(cell.date);
    const date   = formatDate(cell.date, locale);
    const label  = total === 0
      ? t(lang, 'aria.dayNoMissions', { date })
      : t(lang, 'aria.dayMissions', { date, count: total, result: resultName(result, lang) });
    // F16 — dirt density opacity modulation (0.5–1.0, never invisible).
    const ratio   = showDirtDensity ? cell.summary?.relative_to_baseline : null;
    const opacity = ratio != null ? Math.min(1.0, Math.max(0.5, 0.5 + ratio / 4)).toFixed(2) : nothing;
    // U36: stuck and error carry a mark — red and green alone are one
    // colour for about 8 % of men.
    const mark = RESULT_MARK[result];
    const dots = total > 1 ? Array.from({ length: Math.min(total, 3) }, (_, i) => i) : [];
    // The first rect is an invisible touch target, 2px larger on each side.
    return svg`<g role="gridcell" aria-label=${label} aria-current=${iso === todayIso ? 'date' : nothing} data-date=${iso} data-result=${result} data-total=${total} tabindex=${iso === focusDate ? '0' : '-1'} style="cursor:pointer">
      <rect x=${x - 2} y=${y - 2} width=${CELL + 4} height=${CELL + 4} fill="transparent" rx="4"/>
      <rect x=${x} y=${y} width=${CELL} height=${CELL} fill=${COLOURS[result] ?? COLOURS.none} rx="3" opacity=${opacity}/>
      ${iso === todayIso ? svg`<rect class="rpc-cal-today" x=${x + 1} y=${y + 1} width=${CELL - 2} height=${CELL - 2} rx="2.5" fill="none"/>` : nothing}
      ${mark ? svg`<text x=${x + CELL / 2} y=${y + CELL / 2 + 4} text-anchor="middle" font-size="11" font-weight="700" fill="#fff" aria-hidden="true">${mark}</text>` : nothing}
      ${dots.map(i => svg`<circle cx=${x + CELL - 4 - i * 5} cy=${y + CELL - 3} r="2" fill="rgba(255,255,255,0.75)"/>`)}
    </g>`;
  };

  // v3.5 (V4): the week's first day, with its month in the first week and
  // where the month changes — a bare day number said nothing about which.
  const weekLabel = (week: number): SVGTemplateResult | typeof nothing => {
    const first = cells.find(c => c.row === week && c.col === 0);
    if (!first) return nothing;
    const before = cells.find(c => c.row === week - 1 && c.col === 0);
    const named = !before || before.date.getMonth() !== first.date.getMonth();
    const y = HEADER_H + week * STEP;
    const day = svg`<text class="rpc-cal-label" x=${LABEL_COL - 4} y=${y + (named ? CELL - 3 : CELL / 2 + 3)} text-anchor="end" font-size="9" aria-hidden="true">${first.date.getDate()}</text>`;
    return named
      ? svg`<text class="rpc-cal-label rpc-cal-month" x=${LABEL_COL - 4} y=${y + 10} text-anchor="end" font-size="9" aria-hidden="true">${month(first.date)}</text>${day}`
      : day;
  };

  return html`<svg width=${W} height=${H} viewBox="0 0 ${W} ${H}" role="grid" aria-label=${t(lang, 'aria.heatmapLabel')}>
    ${dayLabels.map((l, d) => svg`<text class="rpc-cal-label" x=${LABEL_COL + d * STEP + CELL / 2} y="13" text-anchor="middle" font-size="9">${l}</text>`)}
    ${Array.from({ length: numWeeks }, (_, week) => svg`<g role="row">${weekLabel(week)}${cells.filter(c => c.row === week).map(cellSvg)}</g>`)}
  </svg>`;
}

/** v3.5 (V4): what the colours mean — only those the calendar shows. */
export function renderCalendarLegend(summaries: DaySummary[], days: number, lang = 'en', todayKey?: string): TemplateResult | typeof nothing {
  const from = dayDate(todayKey);
  from.setDate(from.getDate() - (days - 1));
  const first = isoDate(from);
  const seen = new Set(summaries.filter(s => s.total > 0 && s.date >= first).map(s => String(s.result)));
  const shown = ['completed', 'error', 'stuck', 'cancelled'].filter(r => seen.has(r));
  if (!shown.length) return nothing;
  return html`<ul class="rpc-cal-legend">${shown.map(r => html`<li><span class="rpc-cal-swatch" style="background:${COLOURS[r]}" aria-hidden="true">${RESULT_MARK[r] ?? ''}</span>${capital(resultName(r, lang), lang)}</li>`)}</ul>`;
}

/**
 * F6b — Render a 7-bar WiFi signal sparkline as inline SVG.
 * @param readings  Array of wlBars values (0–4 scale from robot, or raw % values).
 *                  Renders up to 7 bars; if >7 values supplied, samples evenly.
 * @param minVal    Minimum value across the reading set (pre-computed for colour).
 * @returns         Inline SVG string, colour-coded by floor signal.
 */
/**
 * Normalise a wlBars reading array to percentage scale (0–100).
 *
 * The iRobot cloud API returns wlBars as a 5-element bucket histogram —
 * confirmed from Amendment 8d (CR3 debug, June 2026). Each index represents
 * a signal-strength bucket; values are percentages summing to ~100.
 * e.g. [0, 35, 65, 0, 0] = all readings in buckets 1 and 2.
 *
 * Format detection:
 *   length === 5  → histogram (pass through — values already 0–100%)
 *   length !== 5  → legacy scalar time-series (0–4 bar readings → ×25 to %)
 *
 * The legacy path is retained for backward compatibility with any pre-v2.2
 * integration records that stored raw 0–4 scalar values.
 */
/**
 * v2.0.1 bug fix (found via screenshot review — "0% min" wifi sparkline
 * label, traced to the source rather than guessed at).
 *
 * CONFIRMED against integration source (sensor.py): `wlBars` — the field
 * the REST API's `wifi_signal` is sourced from — is a 5-element histogram
 * where **the value at each index is a COUNT of readings in that signal
 * bucket**, not a percentage ("index = signal bucket, value = count").
 * The previous implementation here treated a 5-element array as "already
 * bucket percentages, pass through unchanged" — a count like `[0,1,1,0,3]`
 * was displayed as if it meant "0%, 1%, 1%, 0%, 3%", which is meaningless,
 * and explains why a mission's minimum reading was almost always 0% (most
 * missions simply have zero readings in at least one of the five buckets —
 * a count of 0 there is not a "0% signal" event).
 *
 * This also means the data is a static distribution snapshot for the whole
 * mission, not a time-ordered sequence — there is no real "minimum signal
 * reading during the mission" to report. The correct metric is the
 * **weighted-mean signal quality %** over the signal bars (index 0 = the
 * strongest, 4 bars), computed with the same formula
 * the integration's own `wifi_health` sensor uses per mission
 * (`_raw_wifi_quality_pct` in sensor.py): weighted mean bucket index,
 * scaled from a 0.0–4.0 range to 0–100%.
 *
 * The REST API contract's own example payload shows a 6-element array
 * (`[3, 3, 4, 3, 2, 3]`), suggesting older integration versions may have
 * sent a genuine variable-length time series of 0–4 scalar readings rather
 * than the fixed 5-element count histogram. That legacy shape is preserved
 * below — only the 5-element histogram case was wrong.
 */
export function wifiQualityFromHistogram(bars: number[]): number | null {
  if (!bars || bars.length !== 5) return null;
  const total = bars.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  // Index 0 = 4 bars, index 4 = none.
  const weightedMean = bars.reduce((sum, count, i) => sum + (4 - i) * count, 0) / total;
  return Math.round((weightedMean / 4) * 100 * 10) / 10; // 1 decimal, matches integration rounding
}

/**
 * Normalised bar heights (0–100 scale) for the sparkline visual.
 *
 * 5-element case: returns each bucket's count as a percentage of the
 * mission's total reading count — an honest "share of time in each signal
 * level" distribution shape, left (weakest) to right (strongest); the
 * integration sends the strongest first (docs/API.md, `wifi_signal`). This is
 * NOT a time-ordered sequence; the bars represent signal-strength buckets,
 * not chronological samples.
 *
 * Other lengths: legacy variable-length time series of 0–4 scalar
 * readings (see REST_API_CONTRACT.md's own example) — scaled ×25 as
 * before. This branch is unchanged from the original implementation.
 */
export function normalisedWifiPct(values: number[]): number[] {
  if (!values || values.length === 0) return [];
  if (values.length === 5) {
    const total = values.reduce((a, b) => a + b, 0);
    if (total === 0) return [0, 0, 0, 0, 0];
    return values.map(v => Math.round((v / total) * 100)).reverse();
  }
  // Legacy time-series of 0–4 bar scalars: scale to percentage.
  const needsScale = values.every(v => v <= 4);
  return needsScale ? values.map(v => v * 25) : values;
}

/**
 * Convert dock-relative mm coordinates to image-relative percentage positions.
 * Used to place hazard pins on the coverage map image.
 *
 * @param xMm   Dock-relative x in mm (pose space)
 * @param yMm   Dock-relative y in mm (pose space)
 * @param xMin  Image spatial extent x_min_mm (from image entity attribute)
 * @param xMax  Image spatial extent x_max_mm
 * @param yMin  Image spatial extent y_min_mm
 * @param yMax  Image spatial extent y_max_mm
 * @returns     { left, top } CSS percentage strings for absolute positioning
 *
 * Note: y-axis is inverted — y increases downward in CSS but upward in pose space.
 */
export function mmToImagePct(
  xMm: number, yMm: number,
  xMin: number, xMax: number, yMin: number, yMax: number,
): { left: string; top: string } {
  const left = ((xMm - xMin) / (xMax - xMin) * 100).toFixed(1) + '%';
  const top  = ((yMax - yMm) / (yMax - yMin) * 100).toFixed(1) + '%'; // y-axis inverted
  return { left, top };
}

/**
 * v2.0 C7-ROOM-BOUNDS: numeric variant of mmToImagePct for SVG polygon
 * point lists (`points="x1,y1 x2,y2 ..."` needs raw numbers, not CSS
 * percentage strings). Same transform, same mm-space convention — the
 * `rooms` attribute on image.*_map gives outline coordinates in
 * pose-space mm (confirmed against integration source; NOT image pixels
 * as an earlier plan draft assumed), so this reuses the identical
 * spatial-extent-based transform already used for hazard pins.
 */
export function mmToImagePctNum(
  xMm: number, yMm: number,
  xMin: number, xMax: number, yMin: number, yMax: number,
): { x: number; y: number } {
  const x = (xMm - xMin) / (xMax - xMin) * 100;
  const y = (yMax - yMm) / (yMax - yMin) * 100; // y-axis inverted
  return { x, y };
}

/**
 * v2.5.0 F11 — the coverage map's exact pixel frame.
 *
 * image.*_coverage_map is drawn by the integration's GridStore.render_heatmap
 * onto a SQUARE canvas (verified against 4.2.18 / 4.3.0b6):
 *
 *   span_x = max(x_max - x_min, cell)      span_y = max(y_max - y_min, cell)
 *   scale  = size / (max(span_x, span_y) + cell)
 *   px     = (x_cell_centre - x_min) * scale          ← cell's LEFT edge
 *   py     = (y_max - y_cell_centre) * scale          ← cell's TOP edge (y-flip)
 *
 * The x/y_min/max_mm attributes are cell CENTRES, unpadded. mmToImagePct()
 * above stretched each axis independently over 0–100 %, which is only right
 * for a square floor plan — on any other shape everything drawn on top
 * (hazard pins, room outlines) drifted along the shorter axis, and sat half
 * a cell off on both. This reproduces the renderer instead: one shared
 * scale, the +cell padding, and the half-cell offset of a point inside its
 * cell. `cell_size_mm` is published on the same entity.
 *
 * Every overlay drawn on the coverage picture uses this transform. Room
 * outlines, keep-out zones, door markers and furniture candidates from
 * image.*_map are in the same pose-space millimetres as the grid cells
 * (both come from the robot's own pose stream), so they share the frame.
 * They were previously placed with image.*_map's calibration_points — the
 * pixel frame of a DIFFERENT, 600 px picture — which is why they never
 * lined up with the heatmap underneath.
 */
/**
 * v3.2.1: the colour of a coverage cell with visit weight `w` (0–1), as the
 * integration paints it (grid_store.py `render_heatmap`: red 30·(1−w),
 * green 100·(1−w), blue 255·w). The legends take their dots from here, so
 * "Rarely cleaned" shows the dark green-grey a rarely visited cell has —
 * up to 3.2.0 one legend showed grey, the other dark blue.
 */
export function coverageCellColour(w: number): string {
  const k = Math.min(1, Math.max(0, w));
  return `rgb(${Math.round(30 * (1 - k))}, ${Math.round(100 * (1 - k))}, ${Math.round(255 * k)})`;
}
/** Legend dots: a cell visited on nearly every run, and one rarely. */
export const COVERAGE_LEGEND_HIGH = coverageCellColour(1);
export const COVERAGE_LEGEND_LOW = coverageCellColour(0.15);

export interface CoverageExtent {
  xMin: number; xMax: number; yMin: number; yMax: number;
  /** GridStore cell edge in mm; absent on very old integrations. */
  cellMm: number | null;
  /** v3.0.2 (#38): the picture's own frame, `render_extent_mm`
   *  (integration ≥ 4.2.19; `mirror_x` since 4.3.1, `quarter_turns` since
   *  4.3.2). Absent on older integrations: there the frame is derived from
   *  the bounding box as before, never mirrored or turned. */
  frame?: CoverageFrame;
}

export interface CoverageFrame {
  /** Left/right/top edge of the square picture in mm (grid_store.py
   *  render_extent_mm), before the mirror and the turn. */
  xMin: number; xMax: number; yMax: number;
  /** Edge of the square in mm. */
  side: number;
  /** 900-series: the picture's left edge is the grid's largest x. */
  mirror: boolean;
  /** Clockwise quarter turns, 0–3 (the *Map rotation* option). */
  turns: number;
}

/** Read the extent from image.*_coverage_map attributes, or null. */
export function coverageExtentFromAttrs(attrs: Record<string, unknown> | undefined): CoverageExtent | null {
  const a = attrs ?? {};
  const num = (k: string): number | null => {
    const v = a[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const xMin = num('x_min_mm'), xMax = num('x_max_mm'), yMin = num('y_min_mm'), yMax = num('y_max_mm');
  if (xMin === null || xMax === null || yMin === null || yMax === null) return null;
  const cell = num('cell_size_mm');
  const ext: CoverageExtent = { xMin, xMax, yMin, yMax, cellMm: cell !== null && cell > 0 ? cell : null };
  const frame = coverageFrameFromAttrs(a.render_extent_mm);
  if (frame) ext.frame = frame;
  return ext;
}

/** `render_extent_mm` → CoverageFrame, or undefined when absent or
 *  malformed (then the bounding-box frame applies, as before 3.0.2). */
function coverageFrameFromAttrs(v: unknown): CoverageFrame | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const n = (k: string) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? r[k] as number : null);
  const xMin = n('x_min'), xMax = n('x_max'), yMax = n('y_max');
  if (xMin === null || xMax === null || yMax === null || !(xMax > xMin)) return undefined;
  const turnsRaw = n('quarter_turns');
  const turns = turnsRaw === null ? 0 : ((Math.round(turnsRaw) % 4) + 4) % 4;
  return { xMin, xMax, yMax, side: xMax - xMin, mirror: r.mirror_x === true, turns };
}

/**
 * Where a pose-space point lands on the coverage picture, as a fraction of
 * the full square (0–1 on both axes). The renderer draws each cell from
 * its centre's position as the cell's top-left corner, so a point inside a
 * cell lands half a cell further along (grid_store.py render_heatmap).
 *
 * With `render_extent_mm` (v3.0.2, #38): mirrored when the integration
 * mirrors (x measured from the right-hand edge), then each clockwise
 * quarter turn takes (p, q) to (1 − q, p) — the rule the integration
 * publishes for card authors (release notes 4.3.1/4.3.2). Without it: the
 * bounding-box frame of 2.5–3.0.1.
 */
export function coverageUnit(ext: CoverageExtent, xMm: number, yMm: number): { p: number; q: number } {
  const half = (ext.cellMm ?? 0) / 2;
  const f = ext.frame;
  if (!f) {
    const box = coverageContentBox(ext);
    const total = box ? box.totalMm : Math.max(ext.xMax - ext.xMin, ext.yMax - ext.yMin, 1);
    return { p: (xMm - ext.xMin + half) / total, q: (ext.yMax - yMm + half) / total };
  }
  let p = (f.mirror ? f.xMax - xMm : xMm - f.xMin) + half;
  let q = f.yMax - yMm + half;
  p /= f.side; q /= f.side;
  for (let i = 0; i < f.turns; i++) [p, q] = [1 - q, p];
  return { p, q };
}

/** The part of the picture the grid covers, in picture fractions:
 *  the four corners of the cells' box, mapped and boxed again. */
export function coverageContentUnitBox(ext: CoverageExtent): { u0: number; v0: number; u1: number; v1: number } | null {
  const box = coverageContentBox(ext);
  if (!box) return null;
  if (!ext.frame) {
    // Exactly the 2.5–3.0.1 box (anchored top-left).
    return { u0: 0, v0: 0, u1: box.wMm / box.totalMm, v1: box.hMm / box.totalMm };
  }
  const half = ext.cellMm! / 2;
  const xs = [ext.xMin - half, ext.xMin - half + box.wMm];
  const ys = [ext.yMax + half - box.hMm, ext.yMax + half];
  const pts = xs.flatMap(x => ys.map(y => coverageUnit(ext, x, y)));
  const u0 = Math.min(...pts.map(t => t.p)), u1 = Math.max(...pts.map(t => t.p));
  const v0 = Math.min(...pts.map(t => t.q)), v1 = Math.max(...pts.map(t => t.q));
  return u1 - u0 > 0 && v1 - v0 > 0 ? { u0, v0, u1, v1 } : null;
}

/**
 * The part of the square picture the grid actually covers. The renderer
 * anchors the grid at the top-left corner, so on a non-square floor plan the
 * rest of the square is transparent — on a wide, short home most of it.
 * v2.5.0 shows only this content box (the picture is cropped to it), and
 * every overlay is positioned in % of it. Null without a cell size (very old
 * integrations): the full square is shown as before.
 */
export interface CoverageContentBox {
  /** Content width / height in mm (span + one cell). */
  wMm: number; hMm: number;
  /** Side of the full square in mm (max span + one cell). */
  totalMm: number;
}

export function coverageContentBox(ext: CoverageExtent): CoverageContentBox | null {
  if (ext.cellMm === null) return null;
  const cell  = ext.cellMm;
  const wMm   = Math.max(ext.xMax - ext.xMin, cell) + cell;
  const hMm   = Math.max(ext.yMax - ext.yMin, cell) + cell;
  return { wMm, hMm, totalMm: Math.max(wMm, hMm) };
}

/** Numeric percentage position of a pose-mm point within the content box
 *  (or within the full picture when there is no cell size). */
export function coverageToImagePctNum(ext: CoverageExtent, xMm: number, yMm: number): { x: number; y: number } {
  const ub = coverageContentUnitBox(ext);
  if (ub === null) {
    // No cell size: the pre-2.5.0 linear stretch over the whole picture.
    return mmToImagePctNum(xMm, yMm, ext.xMin, ext.xMax, ext.yMin, ext.yMax);
  }
  const { p, q } = coverageUnit(ext, xMm, yMm);
  return { x: (p - ub.u0) / (ub.u1 - ub.u0) * 100, y: (q - ub.v0) / (ub.v1 - ub.v0) * 100 };
}

/** Inline styles for the wrapper (aspect ratio, viewport cap) and the
 *  picture inside it (scaled so the content box fills the wrapper, anchored
 *  top-left, the transparent remainder cropped by overflow:hidden). */
export function coverageFrameStyles(ext: CoverageExtent | null): { wrap: string; img: string } {
  const ub = ext ? coverageContentUnitBox(ext) : null;
  if (ub === null) {
    return { wrap: 'aspect-ratio:1 / 1;width:min(100%, 70vh)', img: 'width:100%;height:100%' };
  }
  const w = ub.u1 - ub.u0, h = ub.v1 - ub.v0;
  const aspect = w / h;
  const wrap = `aspect-ratio:${aspect.toFixed(4)};width:min(100%, calc(70vh * ${aspect.toFixed(4)}))`;
  if (!ext!.frame) {
    // Content anchored top-left: unchanged 2.5–3.0.1 styles.
    return { wrap, img: `width:${(100 / w).toFixed(3)}%;height:auto` };
  }
  // v3.0.2 (#38): a mirrored or turned picture has its content in another
  // corner — shift the square so the content box fills the wrapper.
  return {
    wrap,
    img: `position:absolute;left:${(-ub.u0 / w * 100).toFixed(3)}%;top:${(-ub.v0 / h * 100).toFixed(3)}%;`
      + `width:${(100 / w).toFixed(3)}%;height:${(100 / h).toFixed(3)}%;max-width:none`,
  };
}

/** CSS {left, top} variant for absolutely positioned pins/labels. */
export function coverageToImagePct(ext: CoverageExtent, xMm: number, yMm: number): { left: string; top: string } {
  const p = coverageToImagePctNum(ext, xMm, yMm);
  return { left: p.x.toFixed(1) + '%', top: p.y.toFixed(1) + '%' };
}

/**
 * Normalise a single wlBars sensor state value to percentage.
 * Same heuristic: ≤ 4 → multiply by 25; already % → pass through.
 */
// Originally compensated for a confirmed integration bug: the deprecated
// sensor.*_recent_wifi_floor was declared as a percentage but its value_fn
// actually returned a raw 0–4 signal-bucket index. Post-SC1 migration
// (integration v2.7.0), the card reads sensor.*_wifi_health's
// `weakest_bucket_observed` attribute instead, which is always a genuine
// 0–4 bucket index by construction (no longer a workaround for mislabelled
// data) — the `raw <= 4` branch below still always applies, kept as-is for
// the bucket→percentage display conversion rather than inlining `raw * 25`
// at the one remaining call site.
export function normalisedWifiFloor(raw: number): number {
  return raw <= 4 ? raw * 25 : raw;
}

export function renderSparkline(readings: number[], quality: number): TemplateResult | typeof nothing {
  if (!readings || readings.length === 0) return nothing;

  // Sample down to at most 7 bars; never pad with zeros (would look like bad readings)
  const N = 7;
  const bars: number[] = readings.length <= N
    ? [...readings]
    : Array.from({ length: N }, (_, i) =>
        readings[Math.round((i / (N - 1)) * (readings.length - 1))]);

  const maxVal = Math.max(...bars, 1);
  const barW   = 6;
  const gap    = 2;
  const W      = bars.length * barW + (bars.length - 1) * gap;
  const H      = 16;

  // Colour by the signal the text beside it names: green ≥ 60, amber 40–59, red < 40
  const colour = quality >= 60 ? 'var(--rpc-green)' : quality >= 40 ? 'var(--rpc-amber)' : 'var(--rpc-red)';

  return html`<svg width=${W} height=${H} viewBox="0 0 ${W} ${H}" aria-hidden="true" style="display:inline-block;vertical-align:middle;flex-shrink:0">${bars.map((v, i) => {
    const barH = Math.max(2, Math.round((v / maxVal) * H));
    return svg`<rect x=${i * (barW + gap)} y=${H - barH} width=${barW} height=${barH} fill=${colour} rx="1"/>`;
  })}</svg>`;
}

export function renderSkeletonHeatmap(numWeeks = 4, lang = 'en', firstDay = 1): TemplateResult {
  const W = svgW();
  const H = svgH(numWeeks);
  const dayLabels = columnLabels(lang, firstDay);
  const at = Array.from({ length: numWeeks * 7 }, (_, i) => ({ i, col: i % 7, row: Math.floor(i / 7) }));
  return html`<svg width=${W} height=${H} viewBox="0 0 ${W} ${H}" aria-hidden="true">
    ${dayLabels.map((l, d) => svg`<text class="rpc-cal-label" x=${LABEL_COL + d * STEP + CELL / 2} y="13" text-anchor="middle" font-size="9">${l}</text>`)}
    ${at.map(c => svg`<rect class="rpc-skel" x=${LABEL_COL + c.col * STEP} y=${HEADER_H + c.row * STEP} width=${CELL} height=${CELL} fill="var(--rpc-grey-light, #e5e7eb)" rx="3" style="animation-delay:${c.i * 30}ms"/>`)}
  </svg>`;
}
