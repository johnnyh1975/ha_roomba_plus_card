/**
 * v2.3.0 — mm→percentage transform derived from `calibration_points`
 * (3 pose-space-mm ↔ pixel anchor pairs), NOT from a bounding box.
 *
 * Why this exists: `image.*_coverage_map`'s x_min_mm/x_max_mm/y_min_mm/
 * y_max_mm bbox comes from GridStore.bounding_box_mm() — an independent
 * data source from the live map's own MapRenderer extent. Reusing that
 * bbox to position `image.*_map`'s rooms/zones/door_markers/furniture
 * data would risk a silent spatial mismatch (verified against source:
 * the two bboxes have no guaranteed relationship). `calibration_points`
 * sidesteps this entirely — it's produced by UmfAligner.calibration_points()
 * using the SAME mm→px function the renderer itself uses
 * (MapRenderer._mm_to_px_fit), so a transform derived from it always
 * matches image.*_map's actual rendered pixels exactly, no bbox needed.
 *
 * Canvas is a fixed 600×600 square (RendererConfig.size_px, verified
 * against source) — the same constant XVMC assumes for these points.
 */
export const CALIBRATION_CANVAS_PX = 600;

export interface CalibrationPoint {
  vacuum: { x: number; y: number };
  map: { x: number; y: number };
}

/** Derived transform: mm → px. A full affine map (v3.0.2, #38): since
 *  integration 4.3.1 every Classic picture is mirrored, and since 4.3.2/
 *  4.3.3 turned by the user's *Map rotation* — the calibration points go
 *  through the same conversion (map_renderer.mm_to_view). A quarter turn
 *  makes the picture's x follow the map's y, which a separate scale per
 *  axis cannot express; up to 3.0.1 the card collapsed every point onto a
 *  line on a map turned by 90° or 270°. */
export interface CalibrationTransform {
  toPx(xMm: number, yMm: number): { x: number; y: number };
  /** The same map as SVG/CSS matrix(a, b, c, d, e, f):
   *  px = a·x + c·y + e, py = b·x + d·y + f. */
  matrix: Affine;
}

/** An affine map as in SVG `matrix(a b c d e f)`. */
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }

export function applyAffine(m: Affine, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

/** The affine map that takes three points to three points, or null when
 *  the source points are collinear (or not finite). */
export function affineFrom3(
  src: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
  dst: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
): Affine | null {
  const vals = [...src, ...dst].flatMap(p => [p.x, p.y]);
  if (!vals.every(v => typeof v === 'number' && Number.isFinite(v))) return null;
  const [s0, s1, s2] = src;
  const [d0, d1, d2] = dst;
  const dx1 = s1.x - s0.x, dy1 = s1.y - s0.y, dx2 = s2.x - s0.x, dy2 = s2.y - s0.y;
  const det = dx1 * dy2 - dx2 * dy1;
  // Relative to the spread of the points, so millimetre and unit-square
  // inputs are judged alike.
  const spread = Math.max(Math.abs(dx1), Math.abs(dy1), Math.abs(dx2), Math.abs(dy2));
  if (spread === 0 || Math.abs(det) < 1e-9 * spread * spread) return null;
  const solve = (v0: number, v1: number, v2: number) => {
    const dv1 = v1 - v0, dv2 = v2 - v0;
    const p = (dv1 * dy2 - dv2 * dy1) / det;   // coefficient of x
    const q = (dx1 * dv2 - dx2 * dv1) / det;   // coefficient of y
    return { p, q, r: v0 - p * s0.x - q * s0.y };
  };
  const X = solve(d0.x, d1.x, d2.x);
  const Y = solve(d0.y, d1.y, d2.y);
  return { a: X.p, b: Y.p, c: X.q, d: Y.q, e: X.r, f: Y.r };
}

/** The inverse map, or null when it does not exist. */
export function invertAffine(m: Affine): Affine | null {
  const det = m.a * m.d - m.b * m.c;
  if (!Number.isFinite(det) || det === 0) return null;
  const a = m.d / det, b = -m.b / det, c = -m.c / det, d = m.a / det;
  return { a, b, c, d, e: -(a * m.e + c * m.f), f: -(b * m.e + d * m.f) };
}

/** `outer` after `inner`: x ↦ outer(inner(x)). */
export function composeAffine(outer: Affine, inner: Affine): Affine {
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}

/**
 * Build a transform from 3 calibration points: the affine map through
 * them, whichever three points the integration picks (it uses three
 * corners of the rooms' bounding box, umf_aligner.calibration_points).
 * Exact for scale, translation, the y-flip, the mirror and any quarter
 * turn — everything the integration's renderer does.
 *
 * Returns null when fewer than 3 points are given, a value is not a
 * finite number, or the points are collinear (a home with zero extent on
 * one axis — no real installation, but guarded rather than dividing by
 * zero).
 */
export function buildCalibrationTransform(points: CalibrationPoint[]): CalibrationTransform | null {
  if (!Array.isArray(points) || points.length < 3) return null;
  const [p0, p1, p2] = points;
  if (!p0?.vacuum || !p0?.map || !p1?.vacuum || !p1?.map || !p2?.vacuum || !p2?.map) return null;
  const m = affineFrom3([p0.vacuum, p1.vacuum, p2.vacuum], [p0.map, p1.map, p2.map]);
  if (!m) return null;
  return { toPx: (xMm: number, yMm: number) => applyAffine(m, xMm, yMm), matrix: m };
}

/** CSS-percentage variant, matching mmToImagePct's {left, top} string shape. */
export function calibrationToImagePct(
  cal: CalibrationTransform, xMm: number, yMm: number,
): { left: string; top: string } {
  const { x, y } = cal.toPx(xMm, yMm);
  return {
    left: (x / CALIBRATION_CANVAS_PX * 100).toFixed(1) + '%',
    top:  (y / CALIBRATION_CANVAS_PX * 100).toFixed(1) + '%',
  };
}

/** Numeric-percentage variant, matching mmToImagePctNum's {x, y} shape
 *  (for SVG polygon point lists, which need raw numbers). */
export function calibrationToImagePctNum(
  cal: CalibrationTransform, xMm: number, yMm: number,
): { x: number; y: number } {
  const { x, y } = cal.toPx(xMm, yMm);
  return { x: x / CALIBRATION_CANVAS_PX * 100, y: y / CALIBRATION_CANVAS_PX * 100 };
}
