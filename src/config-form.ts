/**
 * B4 (v2.1.0) — config form schema, extracted as a pure module so it can be
 * unit-tested without a DOM (the card class extends HTMLElement and cannot be
 * imported in the node test environment).
 *
 * v3.1: robot(s) and the first tab on top, then three groups — Display,
 * Map, Advanced. The legacy show_* booleans gate content within tabs and
 * stay under Advanced.
 *
 * `show_settings` is intentionally absent: it is the @deprecated alias for
 * mode:'companion' and must not be offered alongside the `mode` selector.
 */

import { t, resolveLang, TranslationKey } from './i18n/index.js';

export interface HAFormField {
  name: string;
  label?: string;
  title?: string;
  type?: string;
  required?: boolean;
  selector?: Record<string, unknown>;
  schema?: HAFormField[];
}

export const ADVANCED_VISIBILITY_FLAGS = [
  'show_rooms',
  'show_health',
  'show_schedule',
  'show_alerts',
  'show_history',
  'show_lifetime',
  'show_dirt_events',
] as const;

/** v3.0 A6: entity selector filter — vacuums of the roomba_plus integration. */
export const ROOMBA_PLUS_VACUUM = { integration: 'roomba_plus', domain: 'vacuum' } as const;

/** v3.0 A6: the card picker's preview config — the first roomba_plus vacuum
 *  (by the entity registry), else any vacuum, else a placeholder. */
export function stubConfig(hass?: { states?: Record<string, unknown>; entities?: Record<string, { platform?: string }> }): { entity: string } {
  const vacuums = Object.keys(hass?.states ?? {}).filter(id => id.startsWith('vacuum.')).sort();
  const ours = vacuums.find(id => hass?.entities?.[id]?.platform === 'roomba_plus');
  return { entity: ours ?? vacuums[0] ?? 'vacuum.roomba' };
}

/** The language of the page the editor runs in: Home Assistant sets
 *  `<html lang>` to the user's language. */
export function editorLang(): string {
  const tag = (typeof document !== 'undefined' && document.documentElement?.lang)
    || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  return resolveLang(tag);
}

/**
 * v3.1 (U41): the editor in the user's language, without the card's
 * internals ("SMART robots", "xiaomi card sync"), in three groups —
 * Display, Map, Advanced. Field names and config keys are unchanged.
 */
export function buildConfigFormSchema(lang = editorLang()): HAFormField[] {
  const L = (key: string) => t(lang, `editor.${key}` as TranslationKey);
  const days = (n: number) => ({ value: n, label: t(lang, 'editor.days', { count: n }) });
  return [
    {
      name: 'entity',
      label: L('entity'),
      required: true,
      // v3.0 A6: only this integration's robots are offered.
      selector: { entity: { filter: ROOMBA_PLUS_VACUUM } },
    },
    {
      name: 'entities',
      label: L('entities'),
      selector: { entity: { filter: ROOMBA_PLUS_VACUUM, multiple: true } },
    },
    {
      name: 'default_tab',
      label: L('default_tab'),
      selector: {
        select: {
          mode: 'dropdown',
          options: [
            { value: 'map',      label: t(lang, 'tabs.map') },
            { value: 'history',  label: t(lang, 'tabs.history') },
            { value: 'health',   label: t(lang, 'tabs.health') },
            { value: 'plan',     label: t(lang, 'tabs.plan') },
            { value: 'settings', label: t(lang, 'tabs.settings') },
            { value: 'none',     label: L('tabNone') },
          ],
        },
      },
    },
    {
      name: '',
      type: 'expandable',
      title: L('sectionDisplay'),
      schema: [
        {
          name: 'area_unit',
          label: L('area_unit'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 'auto', label: L('areaAuto') }, { value: 'm2', label: 'm²' }, { value: 'sqft', label: 'ft²' },
          ] } },
        },
        {
          // #70: parts counted in hours of use, as hours or as days.
          name: 'care_time_unit',
          label: L('care_time_unit'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 'hours', label: L('careHours') }, { value: 'days', label: L('careDays') },
          ] } },
        },
        {
          // v3.3: Bubble Card's or Mushroom's look (look.ts).
          name: 'look',
          label: L('look'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 'auto', label: L('lookAuto') }, { value: 'ha', label: 'Home Assistant' },
            { value: 'bubble', label: 'Bubble Card' }, { value: 'mushroom', label: 'Mushroom' },
          ] } },
        },
        {
          name: 'history_days',
          label: L('history_days'),
          selector: { select: { mode: 'dropdown', options: [days(7), days(14), days(28)] } },
        },
        {
          name: 'presence_entities',
          label: L('presence_entities'),
          selector: { entity: { domain: 'person', multiple: true } },
        },
      ],
    },
    {
      name: '',
      type: 'expandable',
      title: L('sectionMap'),
      schema: [
        {
          name: 'mode',
          label: L('mode'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 'standalone', label: L('modeStandalone') },
            { value: 'companion',  label: L('modeCompanion') },
          ] } },
        },
        {
          // v3.0.1 — for homes with many rooms (community request).
          name: 'map_room_labels',
          label: L('map_room_labels'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 'full', label: L('labelsFull') },
            { value: 'name', label: L('labelsName') },
            { value: 'none', label: L('labelsNone') },
          ] } },
        },
        {
          name: 'mission_map_rotate',
          label: L('mission_map_rotate'),
          selector: { select: { mode: 'dropdown', options: [
            { value: 0, label: L('noRotation') }, { value: 90, label: '90°' }, { value: 180, label: '180°' }, { value: 270, label: '270°' },
          ] } },
        },
      ],
    },
    {
      name: '',
      type: 'expandable',
      title: L('sectionAdvanced'),
      schema: [
        {
          name: 'robot_selector_helper',
          label: L('robot_selector_helper'),
          selector: { entity: { domain: ['input_text', 'input_select'] } },
        },
        ...ADVANCED_VISIBILITY_FLAGS.map((flag) => ({
          name: flag,
          label: L(flag),
          selector: { boolean: {} },
        })),
      ],
    },
  ];
}

/** HA calls these with each field; labels and help in the user's language. */
export function computeLabel(schema: { name: string }, lang = editorLang()): string | undefined {
  if (!schema.name) return undefined;
  const key = `editor.${schema.name}` as TranslationKey;
  const text = t(lang, key);
  return text === key ? undefined : text;
}

export function computeHelper(schema: { name: string }, lang = editorLang()): string | undefined {
  if (!schema.name) return undefined;
  const key = `editor.${schema.name}_help` as TranslationKey;
  const text = t(lang, key);
  return text === key ? undefined : text;
}
