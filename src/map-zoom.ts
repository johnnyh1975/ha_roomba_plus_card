/**
 * map-zoom.ts — v3.6: zoom and pan of the maps.
 *
 * A view is a zoom factor and the point of the map in the middle of the
 * frame, in fractions of the whole map: it means the same excerpt on a phone
 * and on a wide card. The map's content lies in one element inside the frame
 * that is made larger and moved (zoomStyle) — not scaled by a transform: the
 * labels are placed in % of it and keep their size, and a label button gets
 * no other coordinates than the picture under it.
 *
 *   two fingers      zoom and move; one finger keeps scrolling the page
 *   mouse            drag a zoomed map; Ctrl + wheel (a trackpad's pinch) zooms
 *   double tap       on a spot that is no room to pick: the whole map again
 *   keyboard         the buttons under the map; the arrow keys move (the card)
 *
 * Written for this card (not the fork's pinch-zoom.ts, whose origin is under
 * another licence than it says).
 */

export interface ZoomView {
  /** 1: the whole map. */
  z: number;
  /** The map point in the middle of the frame, 0–1. */
  x: number;
  y: number;
}

export const WHOLE_MAP: Readonly<ZoomView> = { z: 1, x: 0.5, y: 0.5 };
/** The picture has 600 × 600 px: more only enlarges the pixels. */
export const MAX_ZOOM = 4;
export const ZOOM_STEP = 1.5;
/** One press of an arrow key, in frames. */
export const PAN_STEP = 0.2;

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** The nearest view that shows no space beside the map. */
export function clampView(v: ZoomView): ZoomView {
  if (![v.z, v.x, v.y].every(Number.isFinite)) return { ...WHOLE_MAP };
  const z = clamp(v.z, 1, MAX_ZOOM);
  const half = 0.5 / z;
  return { z, x: clamp(v.x, half, 1 - half), y: clamp(v.y, half, 1 - half) };
}

/** A view to stay: a pinch back never ends at exactly 1. Not while a gesture
 *  runs — a slow trackpad pinch starts with steps smaller than this. */
export function settle(v: ZoomView): ZoomView {
  return v.z < 1.02 ? { ...WHOLE_MAP } : v;
}

/** The map point under a spot of the frame (both in fractions). */
export function mapPointAt(v: ZoomView, fx: number, fy: number): { x: number; y: number } {
  return { x: v.x + (fx - 0.5) / v.z, y: v.y + (fy - 0.5) / v.z };
}

/** The view at zoom `z` with a map point under a spot of the frame. */
export function viewWith(point: { x: number; y: number }, fx: number, fy: number, z: number): ZoomView {
  const zz = clamp(z, 1, MAX_ZOOM);
  return clampView({ z: zz, x: point.x - (fx - 0.5) / zz, y: point.y - (fy - 0.5) / zz });
}

/** Zoom by a factor; what is under (fx, fy) stays there. */
export function zoomBy(v: ZoomView, factor: number, fx = 0.5, fy = 0.5): ZoomView {
  return viewWith(mapPointAt(v, fx, fy), fx, fy, v.z * factor);
}

/** Move the excerpt by fractions of the frame (right and down positive). */
export function panBy(v: ZoomView, dx: number, dy: number): ZoomView {
  return clampView({ z: v.z, x: v.x + dx / v.z, y: v.y + dy / v.z });
}

/** Inline style of the element that holds the map's content. */
export function zoomStyle(v: ZoomView): string {
  const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
  return `left:${pct(0.5 - v.x * v.z)};top:${pct(0.5 - v.y * v.z)};width:${pct(v.z)};height:${pct(v.z)};--rpc-zoom:${v.z.toFixed(3)}`;
}

/** The card's side: the view now, and a new one. `done` is false while a
 *  gesture runs — the content only moves; at its end the card draws again
 *  (labels that fit now) and keeps the view. */
export interface ZoomHost {
  view(): ZoomView;
  set(v: ZoomView, done: boolean): void;
}

/** px a pressed mouse may move and still click. */
const DRAG_PX = 4;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 30;
const AFTER_RESET_MS = 500;
/** How long after a key a focus is that key's doing. */
const KEY_FOCUS_MS = 300;

/** Listen for gestures on a map frame. Returns what takes them off again. */
export function attachZoom(frame: HTMLElement, host: ZoomHost): () => void {
  const at = (x: number, y: number) => {
    const r = frame.getBoundingClientRect();
    return { fx: (x - r.left) / (r.width || 1), fy: (y - r.top) / (r.height || 1) };
  };
  // A gesture ends in a click where the finger or the button went up; that
  // click picks no room. Until the next press, not for a time: the card draws
  // again before the click arrives, and a slow tablet may take long for it.
  let gestured = false;
  // After a double tap every room lies elsewhere: one tap more would pick
  // what has just moved under the finger.
  let quietUntil = 0;

  // ── two fingers ──────────────────────────────────────────────────────
  let pinch: { point: { x: number; y: number }; dist: number; z: number } | null = null;
  // Where the fingers went down. A touch keeps that element for as long as it
  // lasts, also when the card draws again and the element goes.
  const touched = new WeakSet<EventTarget>();
  const fingers = (e: TouchEvent) => [...e.touches].filter(t => touched.has(t.target));
  const spread = (t: Touch[]) => ({
    ...at((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2),
    dist: Math.max(Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), 1),
  });
  const touchStart = (e: TouchEvent): void => {
    for (const t of e.touches) if (frame.contains(t.target as Node)) touched.add(t.target);
    const t = fingers(e);
    if (t.length < 2) return;
    // Neither the page's zoom nor its scrolling.
    if (e.cancelable) e.preventDefault();
    const s = spread(t), v = host.view();
    pinch = { point: mapPointAt(v, s.fx, s.fy), dist: s.dist, z: v.z };
  };
  const touchMove = (e: TouchEvent): void => {
    const t = fingers(e);
    // Not cancelable: the page is already scrolling with the first finger.
    if (!pinch || t.length < 2 || !e.cancelable) return;
    e.preventDefault();
    const s = spread(t);
    host.set(viewWith(pinch.point, s.fx, s.fy, pinch.z * s.dist / pinch.dist), false);
  };
  const touchEnd = (e: TouchEvent): void => {
    if (!pinch) return;
    gestured = true;
    if (fingers(e).length >= 2) { touchStart(e); return; }
    pinch = null;
    host.set(host.view(), true);
  };

  // ── mouse ────────────────────────────────────────────────────────────
  let drag: { x: number; y: number; point: { x: number; y: number }; moved: boolean } | null = null;
  const pointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const v = host.view();
    if (v.z <= 1) return;
    const s = at(e.clientX, e.clientY);
    drag = { x: e.clientX, y: e.clientY, point: mapPointAt(v, s.fx, s.fy), moved: false };
  };
  const pointerMove = (e: PointerEvent): void => {
    if (!drag || e.pointerType !== 'mouse') return;
    if (!(e.buttons & 1)) { endDrag(); return; }
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
      drag.moved = true;
      // From here on, not before: a captured press clicks the frame, not the room.
      try { frame.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
      frame.classList.add('rpc-map-dragging');
    }
    const s = at(e.clientX, e.clientY);
    host.set(viewWith(drag.point, s.fx, s.fy, host.view().z), false);
  };
  const endDrag = (): void => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    frame.classList.remove('rpc-map-dragging');
    if (!moved) return;
    gestured = true;
    host.set(host.view(), true);
  };
  // A press let go outside the frame before it became a drag: the frame did
  // not hear of it, and the next press is another one.
  const nextPress = (): void => { if (drag && !drag.moved) drag = null; };
  const noDrag = (e: Event): void => e.preventDefault();

  // ── Ctrl + wheel, which is also a trackpad's pinch ───────────────────
  let wheelTimer: ReturnType<typeof setTimeout> | null = null;
  const wheel = (e: WheelEvent): void => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const px = clamp(e.deltaMode === 0 ? e.deltaY : e.deltaY * 16, -40, 40);
    const s = at(e.clientX, e.clientY);
    host.set(zoomBy(host.view(), Math.exp(-px * 0.01), s.fx, s.fy), false);
    if (wheelTimer !== null) clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = null; host.set(host.view(), true); }, 200);
  };

  // ── clicks ───────────────────────────────────────────────────────────
  const press = (): void => { gestured = false; keyAt = 0; };
  const swallow = (e: MouseEvent): void => {
    // detail 0: no pointer — a screen reader pressing a label.
    if (e.detail === 0 || (!gestured && Date.now() >= quietUntil)) return;
    gestured = false;
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  let lastTap: { t: number; x: number; y: number } | null = null;
  const click = (e: MouseEvent): void => {
    if ((e.target as Element | null)?.closest?.('[data-room-poly], [data-room-label]')) { lastTap = null; return; }
    const now = Date.now();
    if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < DOUBLE_TAP_PX) {
      lastTap = null;
      if (host.view().z > 1) {
        quietUntil = now + AFTER_RESET_MS;
        host.set({ ...WHOLE_MAP }, true);
      }
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
  };

  // ── keyboard focus on a label outside the excerpt ────────────────────
  // The browser scrolls a cut-off box to what gets the focus (where
  // `overflow: clip` is unknown), which would move the map past its frame.
  // Only when a key has just moved the focus: a press on a label that is half
  // cut off focuses it too, and a map that moves under the pointer turns that
  // press into none. Nor when the focus only comes back with the window: the
  // user may have moved the map since, and may be pressing on it right now.
  // Not :focus-visible: WebKit leaves it out for a label reached with Tab.
  let keyAt = 0;
  const key = (): void => { keyAt = Date.now(); };
  const unscroll = (): void => { frame.scrollLeft = 0; frame.scrollTop = 0; };
  const focusIn = (e: FocusEvent): void => {
    unscroll();
    const label = (e.target as Element | null)?.closest?.('[data-room-label]');
    const v = host.view();
    if (!label || v.z <= 1 || Date.now() - keyAt > KEY_FOCUS_MS) return;
    const r = label.getBoundingClientRect();
    const { fx, fy } = at(r.left + r.width / 2, r.top + r.height / 2);
    if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) return;
    host.set(panBy(v, fx - clamp(fx, 0.2, 0.8), fy - clamp(fy, 0.2, 0.8)), true);
    frame.scrollIntoView?.({ block: 'nearest' });
  };

  const on: [string, EventListener, AddEventListenerOptions?][] = [
    ['touchstart', touchStart as EventListener, { passive: false }],
    ['touchmove', touchMove as EventListener, { passive: false }],
    ['touchend', touchEnd as EventListener],
    ['touchcancel', touchEnd as EventListener],
    ['pointerdown', press, { capture: true }],
    ['pointerdown', pointerDown as EventListener],
    ['pointermove', pointerMove as EventListener],
    ['pointerup', endDrag],
    ['pointercancel', endDrag],
    ['dragstart', noDrag],
    ['wheel', wheel as EventListener, { passive: false }],
    ['click', swallow as EventListener, { capture: true }],
    ['click', click as EventListener],
    ['focusin', focusIn as EventListener],
    ['scroll', unscroll],
  ];
  for (const [type, fn, opts] of on) frame.addEventListener(type, fn, opts);
  // On the document: Tab is pressed where the focus was, often outside the map.
  const doc = frame.ownerDocument;
  doc.addEventListener('keydown', key, { capture: true });
  doc.addEventListener('pointerdown', nextPress, { capture: true });
  return () => {
    for (const [type, fn, opts] of on) frame.removeEventListener(type, fn, opts);
    doc.removeEventListener('keydown', key, { capture: true });
    doc.removeEventListener('pointerdown', nextPress, { capture: true });
    frame.classList.remove('rpc-map-dragging');
    if (wheelTimer !== null) clearTimeout(wheelTimer);
    wheelTimer = null;
    pinch = null;
    drag = null;
  };
}
