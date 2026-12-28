/**
 * view-memory.ts — v3.5 (G1): a card for several robots opens with the view
 * last chosen in this browser, not always with the first robot.
 *
 * One localStorage entry, a view per list of robots (two cards with
 * different robots do not share one), bounded like the map's layers
 * (map-view-store.ts). Every read and write is guarded: a private window or
 * a full storage only forgets.
 */
export const VIEW_MEMORY_KEY = 'roomba-plus-card.robot-view';
export const VIEW_MEMORY_LIMIT = 20;
/** The household view, where a robot's entity id would be. */
export const HOUSEHOLD_VIEW = '__household__';

type Stored = Record<string, { v: string; ts: number }>;

const keyOf = (entities: string[]): string => [...entities].sort().join(',');

function read(): Stored {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(VIEW_MEMORY_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Stored : {};
  } catch {
    return {};
  }
}

/** The view to open: a robot of this list or HOUSEHOLD_VIEW, else null. */
export function rememberedView(entities: string[]): string | null {
  const v = read()[keyOf(entities)]?.v;
  return typeof v === 'string' && (v === HOUSEHOLD_VIEW || entities.includes(v)) ? v : null;
}

export function rememberView(entities: string[], view: string): void {
  try {
    const all = read();
    all[keyOf(entities)] = { v: view, ts: Date.now() };
    const keep = Object.entries(all).sort(([, a], [, b]) => (b?.ts ?? 0) - (a?.ts ?? 0)).slice(0, VIEW_MEMORY_LIMIT);
    window.localStorage.setItem(VIEW_MEMORY_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    // storage unavailable or full — remembering is best effort
  }
}
