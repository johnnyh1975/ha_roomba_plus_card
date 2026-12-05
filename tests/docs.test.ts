/**
 * The documentation: the generated options page is current, every option
 * is documented, and every relative link (with its #section) and picture
 * resolves.
 * `npm run docs:reference` rewrites the generated page.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { optionsMarkdown, OPTIONS, editorFields } from '../scripts/docs/reference';

const ROOT = join(__dirname, '..');
const OPTIONS_MD = join(ROOT, 'docs', 'reference', 'options.md');

function mdFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(f => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? mdFiles(p) : p.endsWith('.md') ? [p] : [];
  });
}

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces → "-". */
function anchors(file: string): Set<string> {
  const out = new Set<string>();
  for (const m of readFileSync(file, 'utf-8').matchAll(/^#+ (.+)$/gm)) {
    out.add(m[1].trim().toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').replace(/ /g, '-'));
  }
  return out;
}

describe('docs', () => {
  it('docs/reference/options.md is generated from the editor (npm run docs:reference)', () => {
    const md = optionsMarkdown();
    if (process.env.UPDATE_DOCS) writeFileSync(OPTIONS_MD, md);
    expect(readFileSync(OPTIONS_MD, 'utf-8')).toBe(md);
  });

  it('every editor field is documented, and every documented option is in the editor or marked YAML-only', () => {
    const inEditor = new Set(editorFields().map(f => f.field.name));
    for (const name of inEditor) expect(OPTIONS, name).toHaveProperty([name]);
    for (const [name, info] of Object.entries(OPTIONS)) expect(inEditor.has(name) || !!info.yamlOnly, name).toBe(true);
  });

  it('every relative link and picture in README.md and docs/ resolves', () => {
    const files = [join(ROOT, 'README.md'), ...mdFiles(join(ROOT, 'docs'))];
    const broken: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf-8');
      const targets = [
        ...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map(m => m[1]),
        ...[...text.matchAll(/(?:src|srcset)="([^"]+)"/g)].map(m => m[1]),
      ];
      for (const t of targets) {
        if (/^(https?:|mailto:)/.test(t)) continue;
        const [rel, anchor] = t.split('#');
        const path = rel ? resolve(dirname(file), rel) : file;
        if (!existsSync(path)) broken.push(`${file.slice(ROOT.length + 1)} → ${t}`);
        else if (anchor && (!path.endsWith('.md') || !anchors(path).has(anchor))) broken.push(`${file.slice(ROOT.length + 1)} → ${t} (no such section)`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('every picture in docs/images is used somewhere', () => {
    const text = [join(ROOT, 'README.md'), ...mdFiles(join(ROOT, 'docs'))].map(f => readFileSync(f, 'utf-8')).join('\n');
    const unused = readdirSync(join(ROOT, 'docs', 'images')).filter(f => !text.includes(`images/${f}`));
    expect(unused).toEqual([]);
  });
});
