import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * v3.5: every view is a lit-html template, which escapes what it shows.
 * Markup put in as text would need every name and state escaped by hand
 * again, everywhere, for ever.
 */
const files = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
});

describe('no markup from strings (3.5)', () => {
  it('nothing in src puts text into the page as HTML', () => {
    const hits = files(join(__dirname, '..', 'src')).flatMap(p => readFileSync(p, 'utf-8').split('\n')
      .map((line, i) => ({ line, at: `${p}:${i + 1}` }))
      .filter(({ line }) => !/^\s*(\/\/|\*|\/\*)/.test(line)
        && /unsafe-?(html|svg|mathml|static)|\b(inner|outer)HTML\b|insertAdjacentHTML|setHTMLUnsafe|createContextualFragment|document\.write|DOMParser/i.test(line))
      .map(({ at, line }) => `${at} ${line.trim()}`));
    expect(hits).toEqual([]);
  });
});
