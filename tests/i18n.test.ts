import { describe, it, expect } from 'vitest';
import { t, resolveLang, en, de, es, fr, it as itLang, nl, pl, pt } from '../src/i18n/index';

describe('resolveLang()', () => {
  it('resolves a plain 2-letter code directly', () => {
    expect(resolveLang('de')).toBe('de');
  });

  it('reduces a full HA locale tag to its base language', () => {
    expect(resolveLang('de-DE')).toBe('de');
    expect(resolveLang('pt-BR')).toBe('pt');
    expect(resolveLang('en-US')).toBe('en');
  });

  it('is case-insensitive', () => {
    expect(resolveLang('DE-de')).toBe('de');
  });

  it('falls back to en for a language this card has no dictionary for', () => {
    expect(resolveLang('sv')).toBe('en');
    expect(resolveLang('da-DK')).toBe('en');
  });

  it('falls back to en for null/undefined', () => {
    expect(resolveLang(undefined)).toBe('en');
    expect(resolveLang(null as unknown as undefined)).toBe('en');
  });
});

describe('t()', () => {
  it('returns the plain English string for a simple key', () => {
    expect(t('en', 'header.pause')).toBe('Pause');
  });

  it('returns the correct translation for a non-English locale', () => {
    expect(t('de', 'header.pause')).toBe('Pause'); // coincidentally identical in German
    expect(t('de', 'header.stateCleaning')).toBe('Reinigt');
    expect(t('fr', 'header.stateCleaning')).toBe('Nettoyage');
  });

  it('interpolates a single variable', () => {
    expect(t('en', 'header.errorWhere', { zone: 'Kitchen' })).toBe('Where: Kitchen');
  });

  it('interpolates multiple variables', () => {
    expect(t('en', 'header.errorLabel', { code: '5', desc: 'Stuck' })).toBe('Error 5 — Stuck');
  });

  it('falls back to English when the requested locale has no dictionary', () => {
    expect(t('sv', 'header.pause')).toBe('Pause');
  });

  it('selects the "one" form for count === 1 on a pluralized entry', () => {
    expect(t('en', 'household.missionCount', { count: 1 })).toBe('1 mission');
  });

  it('selects the "other" form for count !== 1 on a pluralized entry', () => {
    expect(t('en', 'household.missionCount', { count: 2 })).toBe('2 missions');
    expect(t('en', 'household.missionCount', { count: 0 })).toBe('0 missions');
  });

  it('interpolates {count} itself inside a pluralized string', () => {
    expect(t('de', 'household.missionCount', { count: 3 })).toBe('3 Missionen');
  });

  it('returns the raw key string when the key is missing from every dictionary (defensive, visibly wrong rather than blank)', () => {
    expect(t('en', 'this.key.does.not.exist' as Parameters<typeof t>[1])).toBe('this.key.does.not.exist');
  });
});

describe('all 8 locale dictionaries carry exactly the English key set', () => {
  const enKeys = Object.keys(en).sort();
  const locales: [string, Record<string, unknown>][] = [
    ['de', de], ['es', es], ['fr', fr], ['it', itLang], ['nl', nl], ['pl', pl], ['pt', pt],
  ];

  it.each(locales)('%s has no missing keys vs. en', (_name, dict) => {
    const missing = enKeys.filter((k) => !(k in dict));
    expect(missing).toEqual([]);
  });

  it.each(locales)('%s has no extra keys vs. en', (_name, dict) => {
    const extra = Object.keys(dict).filter((k) => !(k in en));
    expect(extra).toEqual([]);
  });
});

describe('t() — v3.1 plurals and numbers', () => {
  it('Polish picks few and many', () => {
    expect(t('pl', 'health.chargeCycles', { count: 1 })).toBe('1 cykl ładowania');
    expect(t('pl', 'health.chargeCycles', { count: 3 })).toBe('3 cykle ładowania');
    expect(t('pl', 'health.chargeCycles', { count: 5 })).toBe('5 cykli ładowania');
    expect(t('pl', 'health.chargeCycles', { count: 22 })).toBe('22 cykle ładowania');
  });
  it('an entry with one/other only works as before', () => {
    expect(t('de', 'household.missionCount', { count: 1 })).toMatch(/^1 /);
    expect(t('de', 'household.missionCount', { count: 3 })).toMatch(/^3 /);
  });
  it('numbers as the language writes them', () => {
    expect(t('de', 'health.chargeCycles', { count: 1234 })).toContain('1.234');
    expect(t('en', 'health.chargeCycles', { count: 1234 })).toContain('1,234');
  });
});

describe('texts that name a control name it as it is written', () => {
  it.each(Object.entries({ en, de, es, fr, it: itLang, nl, pl, pt }))('%s', (lang) => {
    // Where a new battery is entered: the Parts section and its button.
    const hint = t(lang, 'health.batteryReplacedInParts');
    expect(hint).toContain(t(lang, 'care.parts'));
    expect(hint).toContain(`→ ${t(lang, 'care.doneReplace')}.`);
    // The view of several robots.
    expect(t(lang, 'editor.entities_help')).toContain(t(lang, 'card.allRobots'));
  });
});
