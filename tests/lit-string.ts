/**
 * v3.1: lit-html templates as markup for assertions. Needs a DOM — the test
 * file runs in happy-dom (`// @vitest-environment happy-dom`). lit's comment
 * markers are removed so the markup reads as before.
 */
import { nothing, render, TemplateResult } from 'lit-html';
import type { OpsView } from '../src/header';

/** Also for a view that has nothing to show: ''. */
export function toHtml(t: TemplateResult | typeof nothing | null): string {
  const d = document.createElement('div');
  render(t, d);
  // Remove lit's marker comments as DOM nodes (not by pattern on the markup).
  const walker = document.createTreeWalker(d, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach(c => c.parentNode?.removeChild(c));
  return d.innerHTML;
}

/** An `ops` with the given operations pending / busy / slow, and an error. */
export function fakeOps(o: { pending?: string[]; busy?: string[]; slow?: string[]; error?: string | null; errorKey?: string } = {}): OpsView {
  const pending = new Set([...(o.pending ?? []), ...(o.busy ?? []), ...(o.slow ?? [])]);
  return {
    pending: k => pending.has(k),
    busy: k => (o.busy ?? []).includes(k) || (o.slow ?? []).includes(k),
    slow: k => (o.slow ?? []).includes(k),
    anySlow: keys => keys.some(k => (o.slow ?? []).includes(k)),
    anyPending: keys => keys ? [...pending].some(k => keys.some(p => p.endsWith('*') ? k.startsWith(p.slice(0, -1)) : p === k)) : pending.size > 0,
    error: () => (o.error ? { key: o.errorKey ?? 'start', message: o.error } : null),
  };
}
