[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Several robots

# Several robots

**Applies to:** all robots, Classic and Prime mixed.

## One card, a robot switcher

```yaml
type: custom:roomba-plus-card
entities:
  - vacuum.downstairs
  - vacuum.upstairs
```

<img src="../images/two-robots.png" alt="The card with a robot menu at the top showing Downstairs" width="420">

A menu at the top switches between the robots; the whole card follows — header, map, history, care. `entities` replaces `entity`: list every robot, the first one is shown first. Each robot keeps its own map layers.

## Household summary

The same menu offers **Household summary**: the last 28 days of all robots together — missions, completion, area, per floor where you set floors in the integration — and, with Roomba+ 3.4.3 or later, which robot needs attention (maintenance due, health declining). **Back** returns to the robot.

## A helper other cards follow

```yaml
type: custom:roomba-plus-card
entities:
  - vacuum.downstairs
  - vacuum.upstairs
robot_selector_helper: input_text.active_robot
```

Create the helper first (*Settings → Devices & services → Helpers → Create helper → Text*). The card writes the robot it shows into it, so conditional cards — a map card per floor, for example — can follow. The household summary leaves it as it is. → [Dashboards](dashboards.md#a-separate-map-card)

## Two cards instead

For two robots on one screen, use two cards with one `entity` each. Each card is independent.
