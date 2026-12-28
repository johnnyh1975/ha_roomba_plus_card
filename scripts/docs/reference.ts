/**
 * The generated reference pages (docs/reference/options.md), built from the
 * card's own editor schema (src/config-form.ts) plus what the schema does
 * not hold: the default and what an option does. tests/docs.test.ts fails
 * when the page is out of date; `npm run docs:reference` writes it.
 */
import { buildConfigFormSchema, HAFormField } from '../../src/config-form';

export interface OptionInfo {
  /** Default as written in YAML; `—` when there is none. */
  default: string;
  /** What it does, how things are now. */
  does: string;
  /** Not offered in the visual editor. */
  yamlOnly?: boolean;
  /** Values for a YAML-only option (the editor's options are read from the schema). */
  values?: string;
}

/** Every key of CardConfig (src/types.ts) — the test checks this list against the editor. */
export const OPTIONS: Record<string, OptionInfo> = {
  entity: { default: '—', does: 'The robot (a `vacuum.*` entity of the Roomba+ integration). Required, unless `entities` is given.' },
  entities: { default: '—', does: 'Several robots. The card gets a robot switcher and a view of **All robots**. This list replaces `entity` — include the robot from `entity` in it.' },
  default_tab: { default: 'Map where the robot has a map, else History', does: 'The tab the card opens on. `none` starts folded: only the header and the tab bar.' },
  area_unit: { default: '`auto`', does: 'Unit for areas. `auto` follows the unit system of Home Assistant.' },
  care_time_unit: { default: '`hours`', does: 'Parts counted in hours of use (filter, brushes on Classic) in the Care tab: as hours left, or as days left, worked out from how many hours the robot runs a day since the part was last replaced. A part replaced less than three days ago takes the average of the others; with no rate at all it stays in hours. → [Care](../guides/care.md)' },
  look: { default: '`auto`', does: 'Whose look the card takes: Home Assistant\'s own cards, Bubble Card\'s or Mushroom\'s. `auto` goes by the theme — one with Bubble Card variables gets Bubble, one with only Mushroom variables Mushroom, any other Home Assistant. → [Themes](../guides/dashboards.md#themes)' },
  history_days: { default: '`28`', does: 'How many days the History calendar shows.' },
  presence_entities: { default: '—', does: 'People shown, at home or away, at the end of the Plan tab.' },
  mode: { default: '`standalone`', does: '`companion` hides the Map tab and **Choose …** — for dashboards where xiaomi-vacuum-map-card shows the map and picks the rooms.' },
  map_room_labels: { default: '`full`', does: 'What a room label on the map shows. On a small map a label shortens to what fits; with `none` the rooms can still be tapped and name themselves on hover.' },
  mission_map_rotate: { default: '`0`', does: 'Turns the map of a past mission (History → a day → **Map**). The Map tab follows the integration’s own map settings instead.' },
  robot_selector_helper: { default: '—', does: 'An `input_text` or `input_select` the card sets to the robot it shows, so other cards can follow it (for example conditional map cards). The **Household summary** does not change it.' },
  show_rooms: { default: '`true`', does: '`false` keeps rooms and zones out of the clean dialog and off the map’s tap targets; favorites and suggestions stay.' },
  show_health: { default: '`true`', does: '`false` hides the content of the Care tab.' },
  show_schedule: { default: '`true`', does: '`false` hides the Plan tab (schedule, plans and presence).' },
  show_alerts: { default: '`true`', does: '`false` hides the notes at the top of the Care tab.' },
  show_history: { default: '`true`', does: '`false` hides the History tab’s content and loads no mission history.' },
  show_lifetime: { default: '`true`', does: 'Totals under the History calendar (only where the integration has them).' },
  show_dirt_events: { default: '`false`', does: 'Dirt detections in a day’s detail (iRobot cloud).' },
  show_settings: { default: '`true`', yamlOnly: true, values: '`true`, `false`', does: '`false` hides the settings panel (edge clean, carpet boost, passes …) in the ⚙ tab. Kept for older configurations.' },
};

function flatten(fields: HAFormField[]): HAFormField[] {
  return fields.flatMap(f => (f.schema ? flatten(f.schema) : f.name ? [f] : []));
}

/** The editor's fields with their labels, in editor order, and their section. */
export function editorFields(): { field: HAFormField; section: string | null }[] {
  const out: { field: HAFormField; section: string | null }[] = [];
  for (const f of buildConfigFormSchema('en')) {
    if (f.schema) for (const c of flatten(f.schema)) out.push({ field: c, section: f.title ?? null });
    else if (f.name) out.push({ field: f, section: null });
  }
  return out;
}

function values(f: HAFormField): string {
  const s = f.selector ?? {};
  const sel = s.select as { options?: { value: unknown }[] } | undefined;
  if (sel?.options) return sel.options.map(o => `\`${String(o.value)}\``).join(', ');
  if (s.boolean) return '`true`, `false`';
  const ent = s.entity as { filter?: { domain?: string }; domain?: string | string[]; multiple?: boolean } | undefined;
  if (ent) {
    const dom = ent.filter?.domain ?? ent.domain;
    const d = Array.isArray(dom) ? dom.map(x => `\`${x}.*\``).join(' or ') : dom ? `\`${dom}.*\`` : 'entity';
    return ent.multiple ? `list of ${d}` : d;
  }
  return '—';
}

export function optionsMarkdown(): string {
  const rows = editorFields().map(({ field, section }) => {
    const info = OPTIONS[field.name];
    const where = section ? `${section} › ${field.label ?? field.name}` : field.label ?? field.name;
    return `| \`${field.name}\` | ${where} | ${values(field)} | ${info.default} | ${info.does} |`;
  });
  const yaml = Object.entries(OPTIONS).filter(([, i]) => i.yamlOnly)
    .map(([k, i]) => `| \`${k}\` | YAML only | ${i.values ?? '—'} | ${i.default} | ${i.does} |`);
  return `[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Options

# Options

> Generated from the card's editor (\`src/config-form.ts\`) by \`npm run docs:reference\` — do not edit by hand.

**Applies to:** all robots. Every option can be set in the visual editor (the column *In the editor* gives its place) or in YAML. Only \`entity\` (or \`entities\`) is needed:

\`\`\`yaml
type: custom:roomba-plus-card
entity: vacuum.downstairs
\`\`\`

| Option | In the editor | Values | Default | What it does |
|---|---|---|---|---|
${[...rows, ...yaml].join('\n')}

Options the card no longer knows are ignored. For examples with several robots, a map card beside this one or a pop-up, see [Several robots](../guides/several-robots.md) and [Dashboards](../guides/dashboards.md).
`;
}
