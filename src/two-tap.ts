/**
 * two-tap.ts — v3.7: what cannot be undone takes two taps. The first asks,
 * for five seconds; a second tap on the same thing within that time sends.
 * A double click is one tap: the second has to come half a second later.
 */
const ASKS_MS = 5000;
const DOUBLE_CLICK_MS = 500;

export class TwoTap {
  /** What the first tap asked about, while the question stands. */
  armed: string | null = null;
  private at = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly changed: () => void) {}

  /** A tap on `what`. True: it was the second one, so go. */
  tap(what: string): boolean {
    if (this.armed === what) {
      if (Date.now() - this.at < DOUBLE_CLICK_MS) return false;
      this.disarm();
      return true;
    }
    this.disarm();
    this.armed = what;
    this.at = Date.now();
    this.timer = setTimeout(() => { this.disarm(); this.changed(); }, ASKS_MS);
    this.changed();
    return false;
  }

  /** The question is off. */
  disarm(): void {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    this.armed = null;
  }
}
