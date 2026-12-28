[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Options

# Options

> Generated from the card's editor (`src/config-form.ts`) by `npm run docs:reference` — do not edit by hand.

**Applies to:** all robots. Every option can be set in the visual editor (the column *In the editor* gives its place) or in YAML. Only `entity` (or `entities`) is needed:

```yaml
type: custom:roomba-plus-card
entity: vacuum.downstairs
```

| Option | In the editor | Values | Default | What it does |
|---|---|---|---|---|
| `entity` | Robot | `vacuum.*` | — | The robot (a `vacuum.*` entity of the Roomba+ integration). Required, unless `entities` is given. |
| `entities` | Several robots | list of `vacuum.*` | — | Several robots. The card gets a robot switcher and a view of **All robots**. This list replaces `entity` — include the robot from `entity` in it. |
| `default_tab` | Tab shown first | `map`, `history`, `health`, `plan`, `settings`, `none` | Map where the robot has a map, else History | The tab the card opens on. `none` starts folded: only the header and the tab bar. |
| `area_unit` | Display › Area unit | `auto`, `m2`, `sqft` | `auto` | Unit for areas. `auto` follows the unit system of Home Assistant. |
| `care_time_unit` | Display › Care: time left in | `hours`, `days` | `hours` | Parts counted in hours of use (filter, brushes on Classic) in the Care tab: as hours left, or as days left, worked out from how many hours the robot runs a day since the part was last replaced. A part replaced less than three days ago takes the average of the others; with no rate at all it stays in hours. → [Care](../guides/care.md) |
| `look` | Display › Look | `auto`, `ha`, `bubble`, `mushroom` | `auto` | Whose look the card takes: Home Assistant's own cards, Bubble Card's or Mushroom's. `auto` goes by the theme — one with Bubble Card variables gets Bubble, one with only Mushroom variables Mushroom, any other Home Assistant. → [Themes](../guides/dashboards.md#themes) |
| `history_days` | Display › History shows | `7`, `14`, `28` | `28` | How many days the History calendar shows. |
| `presence_entities` | Display › People at home | list of `person.*` | — | People shown, at home or away, at the end of the Plan tab. |
| `mode` | Map › Rooms and map | `standalone`, `companion` | `standalone` | `companion` hides the Map tab and **Choose …** — for dashboards where xiaomi-vacuum-map-card shows the map and picks the rooms. |
| `map_room_labels` | Map › Room names on the map | `full`, `name`, `none` | `full` | What a room label on the map shows. On a small map a label shortens to what fits; with `none` the rooms can still be tapped and name themselves on hover. |
| `mission_map_rotate` | Map › Turn the map of a past mission | `0`, `90`, `180`, `270` | `0` | Turns the map of a past mission (History → a day → **Map**). The Map tab follows the integration’s own map settings instead. |
| `robot_selector_helper` | Advanced › Helper that follows the robot shown | `input_text.*` or `input_select.*` | — | An `input_text` or `input_select` the card sets to the robot it shows, so other cards can follow it (for example conditional map cards). The **Household summary** does not change it. |
| `show_rooms` | Advanced › Room choice for cleaning | `true`, `false` | `true` | `false` keeps rooms and zones out of the clean dialog and off the map’s tap targets; favorites and suggestions stay. |
| `show_health` | Advanced › Care tab content | `true`, `false` | `true` | `false` hides the content of the Care tab. |
| `show_schedule` | Advanced › Plan tab | `true`, `false` | `true` | `false` hides the Plan tab (schedule, plans and presence). |
| `show_alerts` | Advanced › Notes in the Care tab | `true`, `false` | `true` | `false` hides the notes at the top of the Care tab. |
| `show_history` | Advanced › History tab content | `true`, `false` | `true` | `false` hides the History tab’s content and loads no mission history. |
| `show_lifetime` | Advanced › Totals (History tab) | `true`, `false` | `true` | Totals under the History calendar (only where the integration has them). |
| `show_dirt_events` | Advanced › Dirt detection in the day view | `true`, `false` | `false` | Dirt detections in a day’s detail (iRobot cloud). |
| `show_settings` | YAML only | `true`, `false` | `true` | `false` hides the settings panel (edge clean, carpet boost, passes …) in the ⚙ tab. Kept for older configurations. |

Options the card no longer knows are ignored. For examples with several robots, a map card beside this one or a pop-up, see [Several robots](../guides/several-robots.md) and [Dashboards](../guides/dashboards.md).
