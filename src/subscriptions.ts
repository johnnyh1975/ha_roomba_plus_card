/**
 * subscriptions.ts — v3.1 (B3): websocket subscriptions that end with the
 * card.
 *
 * Up to 3.0.3 the card kept one unsubscribe handle and a "subscribing" flag.
 * A subscription still being set up when the card left the page (a view
 * switch) resolved afterwards, stored its handle on a card that had already
 * cleaned up, and stayed open. Here every subscription belongs to a
 * generation; `clear()` starts a new one, ends what is open, and ends a late
 * one the moment it arrives.
 */
type Unsub = () => unknown;

export class Subscriptions {
  private generation = 0;
  private open = new Map<string, Unsub>();
  private starting = new Set<string>();

  /** Subscribe once under `key`; a second call while it is open or being
   *  set up does nothing. Failures are swallowed — every subscription the
   *  card makes has a fallback. */
  add(key: string, subscribe: () => Promise<Unsub>): void {
    if (this.open.has(key) || this.starting.has(key)) return;
    const gen = this.generation;
    this.starting.add(key);
    subscribe().then(unsub => {
      if (gen !== this.generation) { safeCall(unsub); return; }
      this.starting.delete(key);
      this.open.set(key, unsub);
    }, () => {
      if (gen === this.generation) this.starting.delete(key);
    });
  }

  has(key: string): boolean { return this.open.has(key) || this.starting.has(key); }

  clear(): void {
    this.generation++;
    for (const unsub of this.open.values()) safeCall(unsub);
    this.open.clear();
    this.starting.clear();
  }
}

function safeCall(unsub: Unsub): void {
  try {
    const r = unsub();
    if (r && typeof (r as Promise<unknown>).catch === 'function') (r as Promise<unknown>).catch(() => {});
  } catch { /* the connection may already be gone */ }
}
