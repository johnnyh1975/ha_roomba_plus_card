/**
 * coverage-view.ts — v3.5: the coverage heatmap with its pins and overlays,
 * out of history-zone.ts (up to 3.4 one function drew the calendar, the day
 * and this picture) and from HTML strings to lit-html.
 *
 * The Map tab shows it where the rooms map cannot carry the tab, companion
 * mode as the History tab's second view.
 */
import { html, svg, nothing, TemplateResult } from 'lit-html';
import { HomeAssistant, CardConfig, RobotCapabilities, HazardRecord } from '../types.js';
import { robot } from '../registry.js';
import { coverageExtentFromAttrs, coverageToImagePct, coverageToImagePctNum, coverageFrameStyles, COVERAGE_LEGEND_HIGH, COVERAGE_LEGEND_LOW, CoverageExtent } from '../heatmap.js';
import { imageUrl, timeSince, roomLabelText } from '../utils.js';
import { mapImageId, zoneSelectMapAttr } from '../entity-ids.js';
import { roomIcon } from '../icons.js';
import { t, WEEKDAY_LABELS } from '../i18n/index.js';
import { MapTips, FURNITURE } from './map-tip.js';
import { ZoomOf, noZoom, zoomButtons, zoomContent, zoomHint } from './zoom-frame.js';

type Part = TemplateResult | typeof nothing;

/** Return emoji icon for a hazard pin by source type */
export function pinIcon(source: string): string {
  if (source === 'robot_learned') return '🚧';
  if (source === 'keepout')       return '🚫';
  return '📍'; // stuck_events (default)
}

// v2.3.0 F22 — dominant_weekday follows Python's datetime.weekday() convention
// (0=Monday ... 6=Sunday), verified against integration source (image.py's
// stuck_wh computation) — deliberately NOT the JS Date.getDay() convention
// (0=Sunday). Getting this backwards would silently show every pattern one
// day off.
function formatF22Hour(hour: number): string {
  const period = hour < 12 ? 'am' : 'pm';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${period}`;
}

/** v2.3.0 F22 — "usually Mon ~9am" when both fields are present; '' otherwise
 *  (robot_learned/keepout pins always carry null here — uniform schema, not
 *  an error; stuck_events pins with stuck_count 3–7 also carry null, the
 *  accepted threshold gap vs. stuck_pattern()'s own 8-count minimum). */
function formatF22Pattern(h: HazardRecord, lang: string): string {
  if (h.dominant_weekday == null || h.dominant_hour == null) return '';
  const labels = WEEKDAY_LABELS[lang] ?? WEEKDAY_LABELS.en;
  const day = labels[h.dominant_weekday] ?? '';
  return day ? ` · ${t(lang, 'history.pinUsuallyPattern', { day, hour: formatF22Hour(h.dominant_hour) })}` : '';
}

/** Build a tooltip string for a hazard pin */
export function buildPinTip(h: HazardRecord, lang: string): string {
  const room = h.room_name ? ` · ${h.room_name}` : '';
  if (h.source === 'stuck_events')
    return `${t(lang, 'history.pinStuckHotspot')}${h.stuck_count ? ` (${h.stuck_count}×)` : ''}${room}${formatF22Pattern(h, lang)}`;
  if (h.source === 'robot_learned') return `${t(lang, 'history.pinRobotObstacle')}${room}`;
  if (h.source === 'keepout')       return `${t(lang, 'history.pinKeepoutZone')}${room}`;
  return t(lang, 'history.pinHazard');
}

export interface CoverageViewProps {
  hass: HomeAssistant;
  config: CardConfig;
  caps: RobotCapabilities;
  n: string;
  lang: string;
  isMetric: boolean;
  hazards: HazardRecord[];
  /** Rooms in the clean draft → their place in the run. */
  selected?: ReadonlyMap<string, number>;
  /** v3.6: the excerpt shown (absent: the whole map). */
  zoomOf?: ZoomOf;
  /** v3.7: the mark whose text shows under the map. */
  mapTip?: string | null;
}

/** The coverage picture is one map, whatever rooms lie on it. */
const COVERAGE_MAP = 'coverage';

export function renderCoverageView(p: CoverageViewProps): TemplateResult {
  const { hass, caps, n, lang } = p;
  const imageEntity = robot(hass, n).st('image', 'coverage_map');
  const attrs       = imageEntity?.attributes ?? {};
  const entityPic   = imageUrl(imageEntity);
  if (!entityPic) return html`<div class="rpc-history-error">${t(lang, 'history.coverageMapUnavailable')}</div>`;
  const lastEnd     = attrs['last_mission_end'] as string | undefined;
  // v2.5.0 F11: the picture's exact frame (heatmap.ts coverageToImagePct),
  // cropped to the grid's content box, capped by the viewport (#20).
  const extent      = coverageExtentFromAttrs(attrs);
  const frame       = coverageFrameStyles(extent);

  // v2.5.0 F11: only pins in pose space can be placed on this picture
  // (GridStore cells, dock-relative mm). Integration ≥ 4.2.19 says which
  // frame each pin is in (`space`): obstacles and keep-outs from the cloud
  // map are converted once the map is aligned (`pose`), else stay in map
  // units (`umf`). Older integrations send no `space`; there only
  // `stuck_events` are pose space — the others were always in map units
  // and landed in the wrong place.
  //
  // Where the zone overlay is drawn (image.*_map `zones`), it already
  // shows the same obstacles and keep-outs, so their pins are left out
  // rather than drawn twice.
  const zoneOverlayDrawn = caps.hasAlignment && caps.hasZoneOverlays && extent !== null;
  const pins = extent === null ? [] : p.hazards.filter(h => {
    const space = h.space ?? (h.source === 'stuck_events' ? 'pose' : 'umf');
    if (space !== 'pose') return false;
    return h.source === 'stuck_events' || !zoneOverlayDrawn;
  });

  // Legend: only what the picture shows — pins (emoji) or, for obstacles
  // and keep-outs, the zone overlay's own styling (swatches).
  const pinned = (source: string) => pins.some(h => h.source === source);
  const zoneTypes = new Set((zoneOverlayDrawn
    ? ((hass.states[mapImageId(hass, n) ?? '']?.attributes?.['zones'] ?? []) as { type?: string }[])
    : []).map(z => z?.type));

  // v2.3.0 F22 — accepted threshold gap, not a bug: stuck_pattern()'s own
  // confidence threshold (8) is higher than hotspots()'s pin-eligibility
  // threshold (3), so a pin can exist (stuck_count 3–7) without ever
  // carrying a time pattern yet. One shared footnote for all of them.
  const f22Gap = p.hazards.some(h => h.source === 'stuck_events' && h.stuck_count != null
    && h.stuck_count >= 3 && h.stuck_count < 8 && h.dominant_weekday == null);

  const view = (p.zoomOf ?? noZoom)(COVERAGE_MAP);
  const tips = new MapTips(COVERAGE_MAP, p.mapTip);
  const overlays = caps.hasAlignment && extent ? renderOverlays(p, extent, tips) : nothing;
  const pinMarks = pins.map((h, i) => {
    const pos = coverageToImagePct(extent!, h.x_mm, h.y_mm);
    return tips.mark(`pin${i}`, buildPinTip(h, lang), `rpc-hazard-pin rpc-pin-${String(h.source)}`, `left:${pos.left};top:${pos.top}`, pinIcon(h.source));
  });
  const access = roomAccessTips(hass, caps, n, lang);
  return html`
    <div class="rpc-coverage-panel">
      <div class="rpc-coverage-image-wrap${view.z > 1 ? ' rpc-map-zoomed' : ''}" style=${frame.wrap} data-map-frame=${COVERAGE_MAP}>${zoomContent(view, html`
        <img class="rpc-coverage-img" style=${frame.img} src=${entityPic} alt=${t(lang, 'history.coverageMapAlt')} />
        ${overlays}
        ${pinMarks}`)}
      </div>
      <div class="rpc-map-controls">${zoomButtons(COVERAGE_MAP, view, lang)}</div>
      ${tips.line(overlays === nothing ? [] : [...(p.selected?.keys() ?? [])].flatMap(r => access[r] ?? []))}
      ${zoomHint(view, lang)}
      ${extent === null ? html`<div class="rpc-coverage-note">${t(lang, 'history.spatialOverlayUnavailable')}</div>` : nothing}
      <div class="rpc-coverage-legend">
        <span style="color:${COVERAGE_LEGEND_HIGH}">●</span> ${t(lang, 'history.highCoverage')}
        <span style="color:${COVERAGE_LEGEND_LOW}">●</span> ${t(lang, 'history.rarelyCleaned')}
        ${pinned('stuck_events')  ? html`<span>📍</span> ${t(lang, 'history.pinStuckHotspot')}` : nothing}
        ${pinned('robot_learned') ? html`<span>🚧</span> ${t(lang, 'history.legendRobotObstacle')}` : nothing}
        ${pinned('keepout')       ? html`<span>🚫</span> ${t(lang, 'history.pinKeepoutZone')}` : nothing}
        ${zoneTypes.has('observed') ? html`<span class="rpc-legend-swatch rpc-legend-observed"></span> ${t(lang, 'history.legendRobotObstacle')}` : nothing}
        ${zoneTypes.has('keepout')  ? html`<span class="rpc-legend-swatch rpc-legend-keepout"></span> ${t(lang, 'history.pinKeepoutZone')}` : nothing}
      </div>
      ${f22Gap ? html`<div class="rpc-coverage-note">${t(lang, 'history.f22Footnote')}</div>` : nothing}
      ${lastEnd ? html`<div class="rpc-coverage-updated">${t(lang, 'history.updated', { time: timeSince(lastEnd, hass.language) })}</div>` : nothing}
    </div>`;
}

type MapRoom = { outline: [number, number][]; name: string; room_id: string; icon: string; x: number; y: number };
type MapZone = { type: 'observed'; x: number; y: number } | { type: 'keepout'; polygon: [number, number][] };

/**
 * Rooms (tap to pick), zones, doors and possible furniture from
 * `image.*_map`, all in the robot's pose-space millimetres and placed with
 * the coverage picture's own transform — the one the pins use. The two
 * pictures do not share a frame (v2.5.0 F11), so that entity's
 * calibration_points cannot place anything here.
 */
function renderOverlays(p: CoverageViewProps, extent: CoverageExtent, tips: MapTips): TemplateResult {
  const { hass, config, caps, n, lang, isMetric, selected } = p;
  const mapId = mapImageId(hass, n);
  const mapAttrs = (mapId ? hass.states[mapId]?.attributes : undefined) ?? {};
  const rooms = Object.values((mapAttrs['rooms'] ?? {}) as Record<string, MapRoom>);
  const num = (x: number, y: number) => coverageToImagePctNum(extent, x, y);
  const pct = (x: number, y: number) => coverageToImagePct(extent, x, y);
  const points = (o: [number, number][]) => o.map(([x, y]) => {
    const q = num(x, y);
    return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
  }).join(' ');
  // Rooms the robot never visited lie outside the grid's extent. SVG
  // polygons clip at the picture edge on their own; absolutely positioned
  // labels and markers would spill past it, so they are dropped when their
  // anchor falls outside the picture.
  const inFrame = (x: number, y: number) => {
    const q = num(x, y);
    return q.x >= 0 && q.x <= 100 && q.y >= 0 && q.y <= 100;
  };

  // v2.0.1: region_areas_m2 lives on the zone select, joined by room name;
  // a room without one keeps the name-only label.
  const areas = zoneSelectMapAttr<number>(hass, n, 'region_areas_m2');
  const accessTips = roomAccessTips(hass, caps, n, lang);

  // As on the rooms map: beside a separate map card no room is picked here —
  // the pick would show nowhere on this view and be in the clean dialog.
  const selectable = config.mode !== 'companion' && config.show_rooms !== false;
  const roomLayer: Part = rooms.length === 0 ? nothing : html`
    <svg class="rpc-room-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">
      ${rooms.filter(r => r.outline && r.outline.length >= 3).map(r => !selectable
        ? svg`<polygon class="rpc-room-poly rpc-room-poly--static" points=${points(r.outline)}><title>${r.name}</title></polygon>`
        : svg`<polygon class="rpc-room-poly${selected?.has(r.name) ? ' rpc-room-poly--selected' : ''}" points=${points(r.outline)} data-room-poly=${r.name}><title>${r.name}</title></polygon>`)}
    </svg>
    ${(config.map_room_labels ?? 'full') === 'none' ? nothing : rooms.filter(r => inFrame(r.x, r.y)).map(r => {
      const pos = pct(r.x, r.y);
      const tip = accessTips[r.name];
      const style = `left:${pos.left};top:${pos.top}`;
      const text = html`${roomIcon(r.icon)} ${roomLabelText(r.name, areas[r.name], config, isMetric, lang)}`;
      if (!selectable) {
        return tip ? tips.mark(`room-${r.room_id}`, tip, 'rpc-room-label rpc-room-label--static', style, text)
          : html`<div class="rpc-room-label rpc-room-label--static" style=${style}>${text}</div>`;
      }
      const sel = !!selected?.has(r.name);
      return html`<button class="rpc-room-label${sel ? ' rpc-room-label--selected' : ''}" style=${style}
        data-room-label=${r.name} aria-pressed=${sel ? 'true' : 'false'} title=${tip ?? nothing}>${text}</button>`;
    })}`;

  // v2.3.0 ZONE-OVERLAY — observed-obstacle circles and keep-out polygons.
  const zones = caps.hasZoneOverlays ? ((mapAttrs['zones'] ?? []) as MapZone[])
    .filter(z => z.type === 'observed' || (z.type === 'keepout' && z.polygon.length >= 3)) : [];
  const zoneLayer: Part = zones.length === 0 ? nothing : html`
    <svg class="rpc-room-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">${zones.map(z => {
      if (z.type === 'keepout') return svg`<polygon class="rpc-zone-keepout" points=${points(z.polygon)}><title>${t(lang, 'history.pinKeepoutZone')}</title></polygon>`;
      const q = num(z.x, z.y);
      return svg`<circle class="rpc-zone-observed" cx=${q.x.toFixed(1)} cy=${q.y.toFixed(1)} r="2"><title>${t(lang, 'history.pinRobotObstacle')}</title></circle>`;
    })}</svg>`;

  // v2.3.0 — door markers with a label tooltip, and possible furniture (the
  // data carries only a location, no name).
  const doors = caps.hasDoorMarkers ? ((mapAttrs['door_markers'] ?? []) as
    { id: string; cx: number; cy: number; label: string; mission_count: number }[]).filter(m => inFrame(m.cx, m.cy)) : [];
  const furniture = caps.hasFurnitureShadows ? ((mapAttrs['furniture_candidates'] ?? []) as
    { x_mm: number; y_mm: number }[]).filter(c => inFrame(c.x_mm, c.y_mm)) : [];

  return html`${roomLayer}${zoneLayer}
    ${doors.map((m, i) => {
      const pos = pct(m.cx, m.cy);
      const tip = t(lang, 'history.doorMarkerSeen', { label: m.label, count: m.mission_count });
      return tips.mark(`door${i}`, tip, 'rpc-door-marker', `left:${pos.left};top:${pos.top}`, '🚪');
    })}
    ${furniture.map((c, i) => {
      const pos = pct(c.x_mm, c.y_mm);
      const tip = t(lang, 'history.possibleFurnitureChange');
      return tips.mark(`furniture${i}`, tip, 'rpc-furniture-mark', `left:${pos.left};top:${pos.top}`, FURNITURE);
    })}`;
}

/**
 * v2.4.0 ROOM-ACCESS — per-room accessibility score as a label tooltip,
 * from sensor.*_room_accessibility_scores (registered only with the UMF
 * aligner). Its attributes have NO wrapper key — HA merges its own
 * state_class/friendly_name into the same flat dict — so only entries
 * shaped like {score: number, ...} count as rooms. The three known
 * limiting_factor codes get short labels; an unknown future code is shown
 * as-is rather than hidden. v3.0: shared by the coverage view and the
 * rooms-map Map tab (map-zone.ts).
 */
export function roomAccessTips(hass: HomeAssistant, caps: RobotCapabilities, n: string, lang: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!caps.hasRoomAccess) return out;
  const raw = (robot(hass, n).st('sensor', 'room_accessibility_scores')?.attributes ?? {}) as Record<string, unknown>;
  const label = (factor: string | null | undefined): string => {
    if (factor == null) return '';
    switch (factor) {
      case 'obstacle_density': return t(lang, 'history.limitingFactorObstacle');
      case 'narrow_passages':  return t(lang, 'history.limitingFactorNarrow');
      case 'coverage_gap':     return t(lang, 'history.limitingFactorCoverage');
      default:                 return factor;
    }
  };
  for (const [name, val] of Object.entries(raw)) {
    if (!val || typeof val !== 'object') continue;
    const v = val as { score?: unknown; limiting_factor?: string | null };
    if (typeof v.score !== 'number') continue;
    const f = label(v.limiting_factor);
    out[name] = `${t(lang, 'history.accessTip', { name, score: Math.round(v.score) })}${f ? t(lang, 'history.limitedBySuffix', { factor: f }) : ''}`;
  }
  return out;
}
