/**
 * map-zone.ts — v3.0 C: the Map tab on image.*_rooms_map, both generations.
 *
 * Up to 2.5 the Map tab was the coverage heatmap (image.*_coverage_map) with
 * room outlines drawn on top — Classic only, and the overlay never shared a
 * frame with the picture until 2.5 rebuilt the renderer's transform. The
 * rooms map is the integration's own room picture for both generations,
 * 600 × 600 px, and publishes `calibration_points` that map its coordinate
 * space onto those pixels (image.py RoombaRoomsImage / PrimeRoomsImage). So
 * everything the card draws here is placed with ONE transform:
 *
 *   - rooms: tap to select (both generations), label at the centroid
 *   - Classic, aligned (`alignment_pending: false`, pose-space mm):
 *       coverage heatmap as an image layer, stuck hotspots, door markers,
 *       furniture candidates, the robot's position
 *     (learned obstacles and keep-out zones wait for Plan v3 I14)
 *   - Classic, not yet aligned (map units): rooms only. Map-sourced pins
 *     carry `x_umf`/`y_umf`, but the cloud's obstacle centroids are raw
 *     cloud values whose unit is not confirmed (cloud_coordinator.py
 *     observed_zone_centroids, "Q6"), while room outlines are scaled to mm
 *     — so they are not drawn there rather than drawn in the wrong place.
 *   - Prime: rooms; the picture itself carries the live layers
 *
 * The square canvas is cropped to the rooms' bounding box (plus a margin),
 * so a long, narrow home is not a strip in a dark square (#20).
 *
 * Layers that exist can be switched off (chips under the map); the card
 * keeps the switched-off layers per robot (map-view-store.ts).
 *
 * v3.2 (R6): a lit-html template — the picture, the overlay and the labels
 * keep their elements across updates (no reload of the picture, focus stays
 * on a room). Labels take the form that fits (label-layout.ts, U15), the
 * floor is a real menu (U16), the robot a ringed marker (U17).
 *
 * v3.6 (L12): the map zooms (map-zoom.ts). Everything placed in % lies in one
 * content element inside the frame; labels are laid out for its size, so a
 * larger room gets the name and the area that did not fit before.
 */
import type { HomeAssistant, CardConfig, RobotCapabilities, HazardRecord, HAState } from '../types.js';
import { robot, Generation } from '../registry.js';
import { roomsRole } from '../robot-model.js';
import { buildCalibrationTransform, CalibrationTransform, CalibrationPoint, CALIBRATION_CANVAS_PX, Affine, affineFrom3, invertAffine, composeAffine } from '../calibration.js';
import { coverageExtentFromAttrs, coverageUnit, COVERAGE_LEGEND_HIGH, COVERAGE_LEGEND_LOW } from '../heatmap.js';
import { html, svg, nothing, TemplateResult } from 'lit-html';
import { imageUrl, timeSince, roomLabelText, isMetricSystem } from '../utils.js';
import { imageSrc } from '../image-src.js';
import { roomIcon } from '../icons.js';
import { t, resolveLang } from '../i18n/index.js';
import { pinIcon, buildPinTip, roomAccessTips } from './coverage-view.js';
import { entitySelect } from '../entity-select.js';
import { layoutLabels, LabelInput } from '../label-layout.js';
import { MapTips, FURNITURE } from './map-tip.js';
import { ZoomOf, noZoom, roomsMapKey, zoomButtons, zoomContent, zoomHint } from './zoom-frame.js';

export type MapLayer = 'coverage' | 'stuck' | 'details' | 'robot';

export interface MapZoneState {
  /** v3.2: rooms in the clean draft → their place in the run (1-based). */
  mapOrder: ReadonlyMap<string, number>;
  hazards: HazardRecord[];
  /** Layers the user switched off. */
  hiddenLayers: Set<MapLayer>;
  /** Width of the map frame in px as last drawn (0 or absent: unknown —
   *  every label as configured). */
  widthPx?: number;
  /** v3.6: the excerpt shown of a map (absent: the whole map). */
  zoomOf?: ZoomOf;
  /** v3.7: the mark whose text shows under the map. */
  mapTip?: string | null;
}

interface RoomGeom {
  /** The integration's number for it; with the name it tells maps apart. */
  id: string;
  name: string;
  outline: [number, number][];
  /** Label anchor in map coordinates. */
  cx: number; cy: number;
  icon: string | null;
  /** v3.3 (K1): the room's floor area from the map itself, where the
   *  integration sends it (a 900's learned rooms, integration 4.8 I24) —
   *  such a robot has no room select carrying `region_areas_m2`. */
  areaM2: number | null;
}

/** Pixel box of the map content (600 px canvas units). */
export interface PxBox { x0: number; y0: number; w: number; h: number }

/** The rooms map entity for this robot when it can carry the Map tab: has a
 *  picture, a calibration and at least one room. */
export function roomsMapUsable(hass: HomeAssistant, n: string): boolean {
  return mapModel(hass, n) !== null;
}

interface MapModel {
  entityId: string;
  picture: string;
  cal: CalibrationTransform;
  rooms: RoomGeom[];
  /** Classic: calibration in pose-space mm (aligned). Prime: true. */
  poseSpace: boolean;
  generation: Generation;
  attrs: Record<string, unknown>;
  state: HAState;
}

function mapModel(hass: HomeAssistant, n: string): MapModel | null {
  const R = robot(hass, n);
  const entityId = R.id('image', 'rooms_map');
  const s = entityId ? hass.states[entityId] : undefined;
  if (!entityId || !s || s.state === 'unavailable') return null;
  const attrs = s.attributes ?? {};
  const picture = imageUrl(s);
  const cal = buildCalibrationTransform(attrs.calibration_points as CalibrationPoint[]);
  if (!picture || !cal) return null;
  const rawRooms = attrs.rooms && typeof attrs.rooms === 'object' ? attrs.rooms as Record<string, unknown> : {};
  const rooms: RoomGeom[] = [];
  for (const [key, v] of Object.entries(rawRooms)) {
    const r = v as { room_id?: unknown; outline?: unknown; name?: unknown; x?: unknown; y?: unknown; icon?: unknown; area_m2?: unknown };
    if (!Array.isArray(r.outline) || r.outline.length < 3 || typeof r.name !== 'string') continue;
    const outline = (r.outline as unknown[]).filter((p): p is [number, number] =>
      Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (outline.length < 3) continue;
    // Classic publishes a centroid; Prime does not — the vertex mean is
    // what the Classic integration computes too (image.py rooms[...]).
    const cx = typeof r.x === 'number' ? r.x : outline.reduce((a, p) => a + p[0], 0) / outline.length;
    const cy = typeof r.y === 'number' ? r.y : outline.reduce((a, p) => a + p[1], 0) / outline.length;
    rooms.push({ id: String(r.room_id ?? key), name: r.name, outline, cx, cy, icon: typeof r.icon === 'string' ? r.icon : null,
      areaM2: typeof r.area_m2 === 'number' && Number.isFinite(r.area_m2) ? r.area_m2 : null });
  }
  if (rooms.length === 0) return null;
  // Degenerate outlines (no area on the canvas): not usable — decided here
  // so the Map tab, capabilities and diagnostics agree.
  if (!contentBoxPx(cal, rooms)) return null;
  const generation = R.generation;
  return {
    entityId, picture, cal, rooms, generation, attrs, state: s,
    // Prime polygons are in the robot's own coordinates (prime_room_map.py,
    // nothing to align); Classic only once the aligner has run.
    // v3.3: the integration names the frame since 4.8 (`frame`).
    poseSpace: generation === 'prime' || (typeof attrs.frame === 'string' ? attrs.frame === 'pose' : attrs.alignment_pending === false),
  };
}

/**
 * The robot's position in the maps' frame, from the tracker.
 * Integration ≥ 4.2.20 publishes it directly (`map_x_mm`/`map_y_mm`, from
 * the same function the maps use — Plan v3 I11). Older versions only have
 * the raw pose (`x_mm`/`y_mm`, firmware order, device_tracker.py:604),
 * while every map layer is drawn with the axes swapped (image.py:2034) —
 * there the card swaps them itself.
 */
export function trackerMapPosition(attrs: Record<string, unknown> | undefined): { x: number; y: number } | null {
  const a = attrs ?? {};
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (num(a.map_x_mm) && num(a.map_y_mm)) return { x: a.map_x_mm as number, y: a.map_y_mm as number };
  if (num(a.x_mm) && num(a.y_mm)) return { x: a.y_mm as number, y: a.x_mm as number };
  return null;
}

/**
 * v3.0.2 (#38): whether the tracker's position comes from the robot's own
 * pose — the frame the aligned rooms map, the coverage grid and the stuck
 * spots share.
 *
 * A Smart Map robot without a pose of its own (i-series on lewis firmware,
 * S9+, i3) is asked for its position instead (`position_source:
 * "request"`, integration ≥ 4.3.0b8). Those positions are in the cloud
 * map's frame, not the dock's (integration 4.3.3), and its coverage grid
 * is filled from the cloud's coverage in that frame too (__init__.py,
 * GridStore). Drawn through the rooms map's pose-space calibration both
 * land in the wrong place — @ojschumann's i8+: the robot with x and y
 * swapped, the heatmap turned. The integration keeps calibration for
 * that frame to itself (image.py `_cloud_map_placement`), so the card
 * draws neither rather than draw them wrong (Plan v3 I15).
 *
 * No `x_mm` at all: no pose (a robot that has to be asked, between
 * requests) — also not drawn.
 */
export function trackerOwnPose(attrs: Record<string, unknown> | undefined): boolean {
  const a = attrs ?? {};
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  return num(a.x_mm) && num(a.y_mm) && a.position_source !== 'request';
}

/**
 * v3.3 (integration 4.8, card I18): the frame a position is in, as the
 * integration says it — `pose` (the robot's own, the aligned rooms map's)
 * or `cloud_map`. Since 4.8 a position the robot was asked for is in the
 * pose frame once the map is aligned, so it can be drawn (the i8+ of #38).
 * Before 4.8 there is no `frame`: the card infers it as since 3.0.2 — the
 * robot's own pose only. null: no position.
 */
export function trackerFrame(attrs: Record<string, unknown> | undefined): string | null {
  const a = attrs ?? {};
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!num(a.map_x_mm) && !num(a.x_mm)) return null;
  if (typeof a.frame === 'string') return a.frame;
  return trackerOwnPose(a) ? 'pose' : 'cloud_map';
}

/** A Classic rooms map whose coordinates are still the cloud map's own
 *  (`alignment_pending`): the coverage heatmap and pins are in the robot's
 *  pose frame and cannot be placed on it yet. */
export function classicMapUnaligned(hass: HomeAssistant, n: string): boolean {
  const m = mapModel(hass, n);
  return !!m && m.generation !== 'prime' && !m.poseSpace;
}

/** Bounding box of all room outlines in canvas px, with a margin, clamped to
 *  the canvas. */
export function contentBoxPx(cal: CalibrationTransform, rooms: { outline: [number, number][] }[], marginPx = 12): PxBox | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rooms) for (const [x, y] of r.outline) {
    const p = cal.toPx(x, y);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  if (!Number.isFinite(x0) || x1 - x0 < 1 || y1 - y0 < 1) return null;
  const C = CALIBRATION_CANVAS_PX;
  x0 = Math.max(0, x0 - marginPx); y0 = Math.max(0, y0 - marginPx);
  x1 = Math.min(C, x1 + marginPx); y1 = Math.min(C, y1 + marginPx);
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/** Map coordinates → % of the content box. */
export function toBoxPct(cal: CalibrationTransform, box: PxBox, x: number, y: number): { x: number; y: number } {
  const p = cal.toPx(x, y);
  return { x: (p.x - box.x0) / box.w * 100, y: (p.y - box.y0) / box.h * 100 };
}

/** Inline styles: wrapper with the box's aspect ratio (capped at 70 % of the
 *  viewport height), the 600 px picture scaled and shifted so the box fills
 *  the wrapper. */
export function frameStyles(box: PxBox): { wrap: string; img: string } {
  const C = CALIBRATION_CANVAS_PX;
  const aspect = box.w / box.h;
  return {
    wrap: `aspect-ratio:${aspect.toFixed(4)};width:min(100%, calc(70vh * ${aspect.toFixed(4)}))`,
    img: `position:absolute;left:${(-box.x0 / box.w * 100).toFixed(3)}%;top:${(-box.y0 / box.h * 100).toFixed(3)}%;`
       + `width:${(C / box.w * 100).toFixed(3)}%;height:${(C / box.h * 100).toFixed(3)}%;max-width:none`,
  };
}

/**
 * Where the coverage heatmap (image.*_coverage_map) lies on the rooms map:
 * the affine map from the picture's unit square (0–1 on both axes) to %
 * of the content box, as an SVG matrix. Both describe the same pose-space
 * millimetres — the heatmap through its own frame (heatmap.ts
 * coverageUnit: `render_extent_mm`, mirror and quarter turns), the rooms
 * map through its calibration — so the layer is one map after the inverse
 * of the other (v3.0.2, #38). Up to 3.0.1 the card stretched the picture
 * over a rectangle and flipped it by the calibration's signs: that
 * mirrored it a second time on a mirrored map and could not turn it.
 * Null without a cell size (very old integrations) or extent.
 */
export function coverageLayerMatrix(cal: CalibrationTransform, box: PxBox, coverageAttrs: Record<string, unknown> | undefined): Affine | null {
  const ext = coverageExtentFromAttrs(coverageAttrs);
  if (!ext || ext.cellMm === null) return null;
  const mm = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 1000 }] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  const unitOf = mm.map(p => { const u = coverageUnit(ext, p.x, p.y); return { x: u.p, y: u.q }; }) as typeof mm;
  const pctOf = mm.map(p => toBoxPct(cal, box, p.x, p.y)) as typeof mm;
  const mmToUnit = affineFrom3(mm, unitOf);
  const mmToPct = affineFrom3(mm, pctOf);
  const unitToMm = mmToUnit ? invertAffine(mmToUnit) : null;
  if (!unitToMm || !mmToPct) return null;
  return composeAffine(mmToPct, unitToMm);
}

const fmt = (v: number) => v.toFixed(2);

export function renderMapZone(
  hass: HomeAssistant,
  config: CardConfig,
  caps: RobotCapabilities,
  n: string,
  state: MapZoneState,
): TemplateResult | typeof nothing {
  const lang = resolveLang(hass.language);
  const model = mapModel(hass, n);
  if (!model) return nothing;
  const R = robot(hass, n);
  const { cal } = model;
  const box = contentBoxPx(cal, model.rooms);
  if (!box) return nothing;
  const frame = frameStyles(box);
  const pct = (x: number, y: number) => toBoxPct(cal, box, x, y);
  const inBox = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100;
  const on = (l: MapLayer) => !state.hiddenLayers.has(l);
  const available = new Set<MapLayer>();
  const picking = state.mapOrder.size > 0;
  const mapKey = roomsMapKey(model.rooms);
  const view = (state.zoomOf ?? noZoom)(mapKey);

  // ── rooms ────────────────────────────────────────────────────────────
  // Only rooms the robot can be sent to are selectable (robot-model rooms
  // role: rooms, never zones; Prime: this account's room names).
  const rr = roomsRole(hass, n, R);
  const cleanable = new Set(rr.rooms);
  const selectable = (name: string) => caps.hasSmartZones && config.mode !== 'companion' && config.show_rooms !== false && cleanable.has(name);
  const polys = model.rooms.map(room => {
    const pts = room.outline.map(([x, y]) => { const p = pct(x, y); return `${fmt(p.x)},${fmt(p.y)}`; }).join(' ');
    const sel = state.mapOrder.has(room.name);
    return selectable(room.name)
      ? svg`<polygon class="rpc-room-poly${sel ? ' rpc-room-poly--selected' : ''}" points=${pts} data-room-poly=${room.name}><title>${room.name}</title></polygon>`
      : svg`<polygon class="rpc-room-poly rpc-room-poly--static" points=${pts}><title>${room.name}</title></polygon>`;
  });
  const accessTips = roomAccessTips(hass, caps, n, lang);
  const tips = new MapTips('rooms', state.mapTip);
  // v3.0.1: `map_room_labels: none` — no labels; the polygons stay
  // tappable and name the room on hover.
  const labelMode = config.map_room_labels ?? 'full';
  const isMetric = isMetricSystem(hass);
  // v3.2 (U15): each label in the form that fits its room and the others.
  // v3.6: at the size the map is drawn at, not the frame's.
  const frameW = (state.widthPx ?? 0) * view.z;
  const frameH = frameW > 0 ? frameW * box.h / box.w : 0;
  const inputs: LabelInput[] = labelMode === 'none' ? [] : model.rooms.flatMap(room => {
    const p = pct(room.cx, room.cy);
    if (!inBox(p)) return [];
    const xs = room.outline.map(([x, y]) => pct(x, y).x);
    const ys = room.outline.map(([x, y]) => pct(x, y).y);
    return [{
      name: room.name, x: p.x, y: p.y,
      roomW: Math.max(...xs) - Math.min(...xs), roomH: Math.max(...ys) - Math.min(...ys),
      full: roomLabelText(room.name, rr.areasM2[room.name] ?? room.areaM2 ?? undefined, config, isMetric, lang), short: room.name,
      hasIcon: roomIcon(room.icon ?? rr.icons[room.name]) !== nothing, picked: state.mapOrder.has(room.name),
    }];
  });
  const layout = layoutLabels(inputs, frameW, frameH, { startLevel: labelMode === 'name' ? 'name' : 'full' });
  const labels = inputs.map(it => {
    const room = model.rooms.find(r => r.name === it.name)!;
    const place = layout.get(it.name) ?? { level: 'full' as const, x: it.x };
    const num = state.mapOrder.get(it.name);
    const sel = num !== undefined;
    const roomMark = roomIcon(room.icon ?? rr.icons[room.name]);
    const tip = accessTips[room.name];
    // v3.2 (X2): a picked room carries its place in the run.
    const badge = sel ? html`<span class="rpc-room-num" aria-hidden="true">${num}</span>` : nothing;
    const text = place.level === 'full' ? it.full : place.level === 'name' ? it.short : '';
    const mark = place.level === 'mark' && roomMark === nothing ? html`<span class="rpc-room-dot" aria-hidden="true"></span>` : nothing;
    const style = `left:${fmt(place.x)}%;top:${fmt(it.y)}%`;
    const cls = `rpc-room-label${place.level === 'mark' ? ' rpc-room-label--mark' : ''}`;
    // A label shorter than the name says the name to screen readers and on hover.
    const title = tip ?? (place.level !== 'full' && it.full !== text ? it.full : undefined);
    const aria = place.level === 'mark' ? room.name : undefined;
    // v3.1 (U31): a room the robot can be sent to is a button — reachable
    // by keyboard, says whether it is chosen. The polygon stays the pointer
    // target over the whole room.
    return selectable(room.name)
      ? html`<button class="${cls}${sel ? ' rpc-room-label--selected' : ''}" style=${style} data-room-label=${room.name} aria-pressed=${sel ? 'true' : 'false'}
          title=${title ?? nothing} aria-label=${aria ?? nothing}>${badge}${roomMark}${roomMark !== nothing && text ? ' ' : ''}${mark}${text}</button>`
      : tip ? tips.mark(`room-${room.id}`, tip, `${cls} rpc-room-label--static`, style, html`${roomMark}${roomMark !== nothing && text ? ' ' : ''}${mark}${text}`)
      : html`<div class="${cls} rpc-room-label--static" style=${style} title=${title ?? nothing} aria-label=${aria ?? nothing}>${roomMark}${roomMark !== nothing && text ? ' ' : ''}${mark}${text}</div>`;
  });

  // ── coverage heatmap (Classic, aligned) ──────────────────────────────
  let coverage: TemplateResult | typeof nothing = nothing;
  // v3.0.2 (#38): only where the robot reports its own pose — see
  // trackerOwnPose; a Smart Map robot that is asked for its position fills
  // the grid in the cloud map's frame.
  const tracker = R.st('device_tracker', 'position');
  const ownPose = model.generation === 'classic' && trackerFrame(tracker?.attributes) === 'pose';
  // The heatmap needs no position of its own: without a tracker entity
  // (disabled) it is drawn as up to 3.0.1; a tracker that shows no pose
  // of the robot's own — asked for, or none between requests — says the
  // grid is in the cloud map's frame. v3.3: where the integration names the
  // grid's frame (4.8, `frame` on coverage_map — always `pose`), that decides.
  const covState = R.st('image', 'coverage_map');
  const covFrame = covState?.attributes?.frame;
  const gridInPoseFrame = typeof covFrame === 'string' ? covFrame === 'pose' : (!tracker || ownPose);
  const cov = model.poseSpace && model.generation === 'classic' && gridInPoseFrame ? covState : undefined;
  const covPic = imageUrl(cov);
  if (cov && covPic) {
    const m = coverageLayerMatrix(cal, box, cov.attributes);
    if (m) {
      available.add('coverage');
      if (on('coverage')) {
        const mx = [m.a, m.b, m.c, m.d, m.e, m.f].map(v => v.toFixed(4)).join(' ');
        coverage = html`<svg class="rpc-map-coverage" style="left:0;top:0;width:100%;height:100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${
          svg`<image href=${covPic} x="0" y="0" width="1" height="1" preserveAspectRatio="none" transform=${`matrix(${mx})`} />`}</svg>`;
      }
    }
  }

  // ── stuck hotspots (Classic, aligned) ────────────────────────────────
  // Only GridStore's stuck hotspots: pose-space mm, from the robot's own
  // pose stream. Learned obstacles and keep-out zones (pins and the room
  // map's `zones`) come through a cloud-map reader that currently yields
  // nothing on real data (Plan v3 I14) — not drawn until that is settled.
  const pins = state.hazards
    .filter(h => model.poseSpace && h.source === 'stuck_events' && (h.space ?? 'pose') === 'pose'
      && Number.isFinite(h.x_mm) && Number.isFinite(h.y_mm))
    .map(h => ({ h, pos: pct(h.x_mm, h.y_mm) })).filter(p => inBox(p.pos));
  if (pins.length) available.add('stuck');
  const stuck = on('stuck') ? pins.map(({ h, pos }, i) =>
    tips.mark(`pin${i}`, buildPinTip(h, lang), `rpc-hazard-pin rpc-pin-${h.source}`, `left:${fmt(pos.x)}%;top:${fmt(pos.y)}%`, pinIcon(h.source))) : [];

  // ── details: door markers, furniture candidates (Classic, aligned) ──
  const doors = model.poseSpace && Array.isArray(model.attrs.door_markers)
    ? (model.attrs.door_markers as { cx: number; cy: number; label: string; mission_count: number }[]) : [];
  const furniture = model.poseSpace && Array.isArray(model.attrs.furniture_candidates)
    ? (model.attrs.furniture_candidates as { x_mm: number; y_mm: number }[]) : [];
  if (doors.length || furniture.length) available.add('details');
  const details = on('details') ? [
    ...doors.map((m, i) => {
      const p = pct(m.cx, m.cy);
      if (!inBox(p)) return nothing;
      const tip = t(lang, 'history.doorMarkerSeen', { label: m.label, count: m.mission_count });
      return tips.mark(`door${i}`, tip, 'rpc-door-marker', `left:${fmt(p.x)}%;top:${fmt(p.y)}%`, '🚪');
    }),
    ...furniture.map((c, i) => {
      const p = pct(c.x_mm, c.y_mm);
      if (!inBox(p)) return nothing;
      const tip = t(lang, 'history.possibleFurnitureChange');
      return tips.mark(`furniture${i}`, tip, 'rpc-furniture-mark', `left:${fmt(p.x)}%;top:${fmt(p.y)}%`, FURNITURE);
    }),
  ] : [];

  // ── robot position (Classic, aligned: tracker pose; Prime: in the picture)
  let robotMark: TemplateResult | typeof nothing = nothing;
  // v3.0.2: not for a position the robot was asked for (`position_source:
  // "request"`) — its frame is not the rooms map's (trackerOwnPose).
  if (model.generation === 'classic' && model.poseSpace && ownPose) {
    const pos = trackerMapPosition(R.st('device_tracker', 'position')?.attributes);
    if (pos) {
      const p = pct(pos.x, pos.y);
      if (inBox(p)) {
        available.add('robot');
        // v3.2 (U17): a ringed marker in colours the heatmap does not use.
        if (on('robot')) robotMark = html`<div class="rpc-map-robot" style=${`left:${fmt(p.x)}%;top:${fmt(p.y)}%`} role="img" aria-label=${t(lang, 'map.robotPosition')} title=${t(lang, 'map.robotPosition')}></div>`;
      }
    }
  }

  // ── layer chips, legend, notes ───────────────────────────────────────
  const LAYER_LABEL: Record<MapLayer, string> = {
    coverage: t(lang, 'map.layerCoverage'), stuck: t(lang, 'map.layerStuck'),
    details: t(lang, 'map.layerDetails'), robot: t(lang, 'map.layerRobot'),
  };
  const chips = (['coverage', 'stuck', 'details', 'robot'] as MapLayer[]).filter(l => available.has(l))
    .map(l => html`<button class="rpc-pass-chip${on(l) ? ' rpc-pass-chip--selected' : ''}" data-map-layer=${l} aria-pressed=${on(l) ? 'true' : 'false'}>${LAYER_LABEL[l]}</button>`);

  const hasCoverage = coverage !== nothing;
  const legend = [
    // The heatmap paints often visited cells blue, rarely visited ones dark
    // green-grey and stuck cells red (grid_store.py render_heatmap); the dots
    // come from the same formula (heatmap.ts coverageCellColour).
    hasCoverage ? html`<span class="rpc-legend-item"><span style=${`color:${COVERAGE_LEGEND_HIGH}`} aria-hidden="true">●</span> ${t(lang, 'history.highCoverage')}</span>` : nothing,
    hasCoverage ? html`<span class="rpc-legend-item"><span style=${`color:${COVERAGE_LEGEND_LOW}`} aria-hidden="true">●</span> ${t(lang, 'history.rarelyCleaned')}</span>` : nothing,
    stuck.length ? html`<span class="rpc-legend-item"><span aria-hidden="true">📍</span> ${t(lang, 'history.pinStuckHotspot')}</span>` : nothing,
  ];
  const hasLegend = hasCoverage || stuck.length > 0;

  const notAligned = model.generation === 'classic' && !model.poseSpace;
  const hint = caps.hasSmartZones && config.mode !== 'companion' && config.show_rooms !== false && !picking;

  // Prime: which floor this is ("follow the robot" or a named map) — a menu (U16).
  let floor: TemplateResult | typeof nothing = nothing;
  const floorSel = R.st('select', 'prime_map');
  if (floorSel && floorSel.state !== 'unavailable') {
    const opts = Array.isArray(floorSel.attributes?.options) ? floorSel.attributes.options as string[] : [];
    if (opts.length > 2) {
      const id = R.id('select', 'prime_map')!;
      floor = html`<div class="rpc-map-floor-row"><span id="rpc-map-floor-label">🗺 ${t(lang, 'map.floor')}</span>${
        entitySelect(hass, id, opts, { labelledBy: 'rpc-map-floor-label', className: 'rpc-map-floor' })}</div>`;
    }
  }

  // "Updated" only for the heatmap (its last mission); the rooms map's own
  // timestamp moves only when the picture is redrawn.
  const lastEnd = hasCoverage ? cov?.attributes?.last_mission_end : undefined;

  // v3.2 (E2): what is picked on the map, with the way into the dialog.
  // The bar opens the dialog prefilled; it does not start on its own.
  const bar = picking ? html`
      <div class="rpc-map-selbar" role="group" aria-label=${t(lang, 'clean.mapBar')}>
        <span class="rpc-map-selbar-label">${t(lang, 'clean.mapBar')}</span>
        <span class="rpc-map-selbar-list">${[...state.mapOrder].sort((a, b) => a[1] - b[1]).map(([name, k]) =>
          html`<span class="rpc-map-selbar-item"><span class="rpc-room-num" aria-hidden="true">${k}</span>${name}</span>`)}</span>
        <button class="rpc-btn-text" data-clean-clear aria-label=${t(lang, 'clean.clear')}>×</button>
        <button class="rpc-btn rpc-btn-primary" data-clean-open="rooms" aria-haspopup="dialog">${t(lang, 'clean.mapBarOpen')}</button>
      </div>` : nothing;

  return html`
    <div class="rpc-zone rpc-map-zone">
      ${floor}
      <div class="rpc-coverage-panel">
        <div class="rpc-coverage-image-wrap rpc-map-wrap${picking ? ' rpc-map-wrap--picking' : ''}${view.z > 1 ? ' rpc-map-zoomed' : ''}" style=${frame.wrap} data-map-frame=${mapKey}>${zoomContent(view, html`
          <img class="rpc-map-base" style=${frame.img} ${imageSrc(model.picture)} alt=${t(lang, 'map.alt')} />
          ${coverage}
          <svg class="rpc-room-overlay" viewBox="0 0 100 100" preserveAspectRatio="none">${polys}</svg>
          ${stuck}
          ${details}
          ${robotMark}
          ${labels}`)}
        </div>
        ${bar}
        <div class="rpc-map-controls">
          ${zoomButtons(mapKey, view, lang)}
          ${chips.length ? html`<div class="rpc-map-layers">${chips}</div>` : nothing}
        </div>
        ${tips.line([...state.mapOrder.keys()].flatMap(r => accessTips[r] ?? []))}
        ${zoomHint(view, lang)}
        ${hasLegend ? html`<div class="rpc-coverage-legend">${legend}</div>` : nothing}
        ${notAligned ? html`<div class="rpc-coverage-note">${t(lang, 'map.notAligned')}</div>` : nothing}
        ${hint ? html`<div class="rpc-coverage-updated">${t(lang, 'map.tapHint')}</div>` : nothing}
        ${typeof lastEnd === 'string' ? html`<div class="rpc-coverage-updated">${t(lang, 'history.updated', { time: timeSince(lastEnd, hass.language) })}</div>` : nothing}
      </div>
    </div>
  `;
}
