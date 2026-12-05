[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Dashboards

# Dashboards

## Narrow and wide

**Applies to:** all robots.

The card fits its width. On a phone the buttons stack and labels on the map shorten to what fits. From about 700 px — a wide card in a sections dashboard, a panel view — the map moves into a column of its own beside the header and tabs:

<img src="../images/wide.png" alt="A 900 px wide card: the map on the left, header, buttons and the History calendar on the right" width="720">

Tap the open tab to fold the tab area away (header and tab bar stay); `default_tab: none` starts folded. → [Options](../reference/options.md)

The card takes its colours from your theme: buttons and picked rooms from the primary colour (darkened where white text would not read on it), the map’s background from the card colour. Only the green of the health bars is fixed, so no theme can turn a healthy part amber.

## In a pop-up

**Applies to:** all robots.

The card works inside pop-ups such as [Bubble Card](https://github.com/Clooos/Bubble-Card)'s: create the pop-up as its documentation describes and put this card into it, for example with `entities` for all robots. The clean dialog is a modal dialog of the browser and opens above the pop-up.

## Themes

**Applies to:** all robots.

The card follows your Home Assistant theme through the theme's standard variables: primary colour, text colours, card background, card corner radius and shadow, divider colour, warning and error colours, font sizes. Light and dark themes both work, and the maps lie on the card's background.

Themes made for Bubble Card or Mushroom work the same way. They set these standard variables too, and the card follows them. The card does not read Bubble Card's or Mushroom's own variables, so its buttons and chips keep their own shape. The colours for the parts in Care (green, amber, red) stay fixed on purpose, because some themes redefine the "active" colour.

Where a theme's secondary text colour is too light to read on the card's background (below a contrast of 4.5 : 1), the card darkens it toward the theme's main text colour just enough, or lightens it on a dark theme. Themes that read keep their colours.

In a sections view the card takes the full width (12 columns, at least 6).

## A separate map card

**Applies to:** Classic Smart Map robots with the iRobot cloud, and Prime robots.

[xiaomi-vacuum-map-card](https://github.com/PiotrMachowski/lovelace-xiaomi-vacuum-map-card) (2.4.1 or later) knows Roomba+ and can show the map with live editing features of its own. Next to it, set this card to `mode: companion`: the Map tab and **Choose …** go, the rest stays.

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
