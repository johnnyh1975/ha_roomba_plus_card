/**
 * B4 (v2.1.0) — config form reflects the v2.0 tab architecture.
 *
 * Tests the REAL schema via buildConfigFormSchema() (extracted to a pure module
 * so it imports without a DOM). This is a genuine drift tripwire: if the form
 * regresses to the old zone model, these assertions fail.
 */
import { describe, it, expect } from 'vitest';
import { buildConfigFormSchema, ADVANCED_VISIBILITY_FLAGS, HAFormField } from '../src/config-form';

const schema = buildConfigFormSchema('en');
/** v3.1: fields sit in groups (Display, Map, Advanced); names are flattened. */
const flat = (fs: HAFormField[]): HAFormField[] => fs.flatMap(f => f.type === 'expandable' ? flat(f.schema ?? []) : [f]);
const topLevelNames = flat(schema).map((f) => f.name);

function field(name: string): HAFormField | undefined {
  return flat(schema).find((f) => f.name === name);
}
function advancedGroup(): HAFormField | undefined {
  return schema.find((f) => f.type === 'expandable' && f.title === 'Advanced');
}

describe('B4 — top-level leads with real v2.0 switches', () => {
  it('exposes mode at top level', () => {
    expect(topLevelNames).toContain('mode');
    const opts = (field('mode')?.selector as any)?.select?.options?.map((o: any) => o.value);
    expect(opts).toEqual(['standalone', 'companion']);
  });

  it('exposes default_tab at top level with every tab plus none (v3.0.1 #31; v3.4 Plan)', () => {
    expect(topLevelNames).toContain('default_tab');
    const opts = (field('default_tab')?.selector as any)?.select?.options?.map((o: any) => o.value);
    expect(opts).toEqual(['map', 'history', 'health', 'plan', 'settings', 'none']);
  });

  it('keeps entity required', () => {
    expect(field('entity')?.required).toBe(true);
  });

  // v2.4.0 MISSION-MAP-ROTATE-PARITY
  it('exposes mission_map_rotate at top level with all four rotation options', () => {
    expect(topLevelNames).toContain('mission_map_rotate');
    const opts = (field('mission_map_rotate')?.selector as any)?.select?.options?.map((o: any) => o.value);
    expect(opts).toEqual([0, 90, 180, 270]);
  });
});

describe('B4 — legacy show_* flags grouped under Advanced', () => {
  it('has an expandable Advanced group', () => {
    const grp = advancedGroup();
    expect(grp).toBeDefined();
    expect(grp?.title).toMatch(/Advanced/);
  });

  it('Advanced contains the legacy visibility flags (after the helper entity)', () => {
    const grp = advancedGroup();
    const names = (grp?.schema ?? []).map((f) => f.name);
    expect(names).toEqual(['robot_selector_helper', ...ADVANCED_VISIBILITY_FLAGS]);
  });

  it('none of the legacy flags appear at top level', () => {
    for (const flag of ADVANCED_VISIBILITY_FLAGS) {
      expect(schema.map(f => f.name)).not.toContain(flag);
    }
  });
});

describe('B4 — deprecated show_settings is not offered', () => {
  it('absent from top level', () => {
    expect(topLevelNames).not.toContain('show_settings');
  });

  it('absent from Advanced group', () => {
    const names = (advancedGroup()?.schema ?? []).map((f) => f.name);
    expect(names).not.toContain('show_settings');
  });
});

describe('B4 — every field carries a selector or is a group', () => {
  it('every field has a selector', () => {
    for (const f of flat(schema)) expect(f.selector, `field ${f.name}`).toBeDefined();
  });

  it('the visibility flags are booleans with labels', () => {
    for (const f of (advancedGroup()?.schema ?? []).filter(x => x.name.startsWith('show_'))) {
      expect(f.selector).toHaveProperty('boolean');
      expect(typeof f.label).toBe('string');
    }
  });
});

// ── v3.0 A6 — robots of this integration only ────────────────────────────
import { stubConfig, ROOMBA_PLUS_VACUUM } from '../src/config-form';
describe('v3.0 A6 editor', () => {
  it('entity selectors filter on roomba_plus vacuums', () => {
    const single = field('entity')!;
    const multi = field('entities')!;
    expect(single.selector).toEqual({ entity: { filter: ROOMBA_PLUS_VACUUM } });
    expect(multi.selector).toEqual({ entity: { filter: ROOMBA_PLUS_VACUUM, multiple: true } });
  });
  it('stub config picks the first roomba_plus vacuum', () => {
    expect(stubConfig({
      states: { 'vacuum.a_other': {}, 'vacuum.b_mine': {} },
      entities: { 'vacuum.a_other': { platform: 'xiaomi' }, 'vacuum.b_mine': { platform: 'roomba_plus' } },
    })).toEqual({ entity: 'vacuum.b_mine' });
  });
  it('no registry → first vacuum; nothing → placeholder', () => {
    expect(stubConfig({ states: { 'vacuum.z': {}, 'light.x': {} } })).toEqual({ entity: 'vacuum.z' });
    expect(stubConfig(undefined)).toEqual({ entity: 'vacuum.roomba' });
  });
});

describe('v3.0.1 editor: room labels', () => {
  it('offers map_room_labels with the three choices', () => {
    const f = field('map_room_labels')!;
    const opts = (f.selector as { select: { options: { value: string }[] } }).select.options.map(o => o.value);
    expect(opts).toEqual(['full', 'name', 'none']);
  });
});

// ── v3.1 (U41) — editor in the user's language, without jargon ────────────
import { computeLabel, computeHelper } from '../src/config-form';
describe('v3.1 editor language', () => {
  it('labels and options follow the language', () => {
    const de = buildConfigFormSchema('de');
    const all = flat(de);
    expect(all.find(f => f.name === 'entity')?.label).toBe('Roboter');
    expect(de.map(f => f.title).filter(Boolean)).toEqual(['Anzeige', 'Karte', 'Erweitert']);
    const tabs = (all.find(f => f.name === 'default_tab')!.selector as any).select.options.map((o: any) => o.label);
    expect(tabs).toContain('Pflege');
  });
  it('computeLabel / computeHelper give the text, nothing for unknown fields', () => {
    expect(computeLabel({ name: 'presence_entities' }, 'fr')).toBe('Personnes à la maison');
    expect(computeHelper({ name: 'entities' }, 'en')).toContain('robot switcher');
    expect(computeHelper({ name: 'area_unit' }, 'en')).toBeUndefined();
    expect(computeLabel({ name: '' }, 'en')).toBeUndefined();
  });
  it('no jargon in English labels', () => {
    const text = JSON.stringify(schema);
    for (const word of ['SMART', 'xiaomi card sync', 'card owns', 'Health tab']) expect(text).not.toContain(word);
  });
});
