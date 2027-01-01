[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Dashboards

# Dashboards

## Narrow and wide

**Applies to:** all robots.

The card fits its width. On a phone the buttons stack and labels on the map shorten to what fits. From about 700 px — a wide card in a sections dashboard, a panel view — the map moves into a column of its own beside the header and tabs:

<img src="../images/wide.png" alt="A 900 px wide card: the map on the left, header, buttons and the History calendar on the right" width="720">

Tap the open tab to fold the tab area away (header and tab bar stay); `default_tab: none` starts folded. → [Options](../reference/options.md)

**A small card**, for a dashboard that only needs the state and the buttons:

```yaml
type: custom:roomba-plus-card
entity: vacuum.downstairs
default_tab: none
```

It shows the header and the tab bar; a tap on a tab opens it.

The card takes its colours from your theme: buttons and picked rooms from the primary colour (darkened where white text would not read on it), the map’s background from the card colour. Only the green of the health bars is fixed, so no theme can turn a healthy part amber.

## In a pop-up

**Applies to:** all robots.

The card works inside pop-ups such as [Bubble Card](https://github.com/Clooos/Bubble-Card)'s: create the pop-up as its documentation describes and put this card into it, for example with `entities` for all robots. The clean dialog is a modal dialog of the browser and opens above the pop-up; **Esc** closes the dialog first and the pop-up only with a second **Esc**. Checked with Bubble Card 3.4.3 on a phone and a desktop width.

## Themes

**Applies to:** all robots.

The card follows your Home Assistant theme: primary colour, text colours, card background, corner radius and shadow, dividers, warning and error colours, font sizes. Light and dark themes both work, and the maps lie on the card's background.

**Bubble Card and Mushroom.** Next to Bubble Card or Mushroom cards the card takes their look:

| `look` | Buttons and menus | Chips (map layers, the run's order, history tabs) | A chip that is on | The robot's icon |
|---|---|---|---|---|
| `ha` | outlined | outlined | the primary colour as its rim | plain |
| `bubble` | grey fill, no rim, Bubble Card's radius | grey pills, no rim, like its sub-buttons | filled in Bubble Card's accent colour | in a circle |
| `mushroom` | faint fill, Mushroom's control radius | the card's colour with Mushroom's thin rim, bold | tinted, with a rim in the primary colour | in a round tint |

With `look: auto`, the default, the theme decides. A theme that sets Bubble Card's variables gets `bubble`, one that sets only Mushroom's gets `mushroom`. A theme made for both — Bubble first, Mushroom attached, as most merged themes are — gets `bubble`. Installing Bubble Card or Mushroom sets no variables. With Home Assistant's default theme the card keeps `ha` until you choose another look in the card's settings (**Display › Look**) or in YAML:

```yaml
type: custom:roomba-plus-card
entity: vacuum.roomba
look: bubble
```

The map, its labels, the header's sentence, the sizes of buttons and chips (44 and 40 px, so a finger hits them) and the colours for parts in Care (green, amber, orange, red) are the same in every look. Those colours stay fixed on purpose: some themes redefine the "active" colour.

<p>
  <img src="../images/theme-bubble.png" alt="The card in a Bubble Card theme: grey pill buttons and chips without a rim, map layers that are on filled in the accent colour, the robot icon in a grey circle" width="260">
  <img src="../images/theme-mushroom.png" alt="The card in a Mushroom theme: chips in the card's colour with a thin rim and bold text, buttons with a faint fill, orange primary colour" width="260">
</p>

**Text that reads.** If a theme's secondary text or its primary colour is too light to read on the card's background (contrast below 4.5 : 1), the card darkens it toward the theme's text colour just enough. On a dark theme it lightens it instead. Themes that read keep their colours.

<img src="../images/theme-pale-header.png" alt="A theme with light grey secondary text and a beige primary colour: the lines under Docked and the Choose button are darkened enough to read" width="420">

**Your own values.** Set these in your theme; they come before the look's own values:

| Variable | Shapes | In the Bubble look falls back to | In the Mushroom look falls back to | Otherwise |
|---|---|---|---|---|
| `--roomba-plus-button-radius` | buttons, menus | `--bubble-button-border-radius`, `--bubble-border-radius` | `--mush-control-border-radius` | 8px |
| `--roomba-plus-chip-radius` | chips | `--bubble-sub-button-border-radius`, `--bubble-border-radius` | `--mush-chip-border-radius` | 16px |
| `--roomba-plus-chip-background` | the bar under the map; `ha`: chips that are on · `bubble`: buttons, menus, chips at rest · `mushroom`: buttons, menus | `--bubble-sub-button-background-color`, `--bubble-icon-background-color` | a faint fill of the text colour | `--secondary-background-color` |
| `--roomba-plus-radius` | panels (the map, To do) | 10px | 10px | 10px |

**card-mod.** Styles from [card-mod](https://github.com/thomasloven/lovelace-card-mod) reach the card. They stay after a state update and a tab change, and they reach the **Choose …** dialog. Set the variables above under `:host` so the dialog gets them too; under `ha-card` they reach the card only. Tested with card-mod 4.2.1:

```yaml
type: custom:roomba-plus-card
entity: vacuum.roomba
card_mod:
  style: |
    :host {
      --roomba-plus-button-radius: 0px;
      --roomba-plus-chip-radius: 4px;
    }
```

Other selectors depend on the card's inner structure, which can change between versions.

In a sections view the card takes the full width (12 columns, at least 6).

## A separate map card

**Applies to:** Classic Smart Map robots with the iRobot cloud, and Prime robots.

[xiaomi-vacuum-map-card](https://github.com/PiotrMachowski/lovelace-xiaomi-vacuum-map-card) (2.4.1 or later) knows Roomba+ and can show the map with live editing features of its own. Use one of the two, or both side by side:

- **Only this card.** It shows the same room map, picks rooms in order, zooms and shows the robot's position and the coverage where the integration has them. Take the map card off the dashboard; nothing needs to be moved over, because the rooms come from the integration.
- **Both.** The map card shows the map with its own tools. Set this card to `mode: companion`: its Map tab goes, the rest stays. **Choose …** opens the clean dialog with what the map card does not have: favorites, suggestions, options for one run, the checks before a start and the estimate. The two do not share a choice of rooms: what you tap on the map card is started there. **Choose …** in this mode needs version 3.6 of the card.

<img src="../images/companion.png" alt="The card with mode: companion: the header with Start full clean and Choose …, and the tabs History, Care, Plan and ⚙, without a Map tab" width="420">

```yaml
type: horizontal-stack
cards:
  - type: custom:xiaomi-vacuum-map-card
    entity: vacuum.downstairs
    vacuum_platform: johnnyh1975/ha_roomba_plus
    map_source:
      camera: image.downstairs_rooms_map
    calibration_source:
      camera: true
  - type: custom:roomba-plus-card
    entity: vacuum.downstairs
    mode: companion
```

In the map card's editor, *Generate Room Configs* fills in the rooms from the room map. Use `image.<robot>_rooms_map` — it is the picture that says where the rooms are. The integration's guide [Room cleaning from the xiaomi-vacuum-map-card](https://github.com/johnnyh1975/ha_roomba_plus/blob/main/docs/xiaomi-vacuum-map-card.md) goes through it step by step. [Better Xiaomi Vacuum Map Card](https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card) is a fork with the same configuration that numbers rooms in the order you tap them.

**Two robots, one map card each:** pin each map card to its robot and show it with a conditional card on a helper the Roomba+ card sets:

```yaml
type: vertical-stack
cards:
  - type: conditional
    conditions:
      - condition: state
        entity: input_text.active_robot
        state: vacuum.downstairs
    card:
      type: custom:xiaomi-vacuum-map-card
      entity: vacuum.downstairs
      vacuum_platform: johnnyh1975/ha_roomba_plus
      map_source:
        camera: image.downstairs_rooms_map
      calibration_source:
        camera: true
  - type: conditional
    conditions:
      - condition: state
        entity: input_text.active_robot
        state: vacuum.upstairs
    card:
      type: custom:xiaomi-vacuum-map-card
      entity: vacuum.upstairs
      vacuum_platform: johnnyh1975/ha_roomba_plus
      map_source:
        camera: image.upstairs_rooms_map
      calibration_source:
        camera: true
  - type: custom:roomba-plus-card
    entities:
      - vacuum.downstairs
      - vacuum.upstairs
    mode: companion
    robot_selector_helper: input_text.active_robot
```
