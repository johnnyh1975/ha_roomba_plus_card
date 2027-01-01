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

<img src="../images/two-robots.png" alt="The card with a bar at the top: Downstairs, Upstairs, All robots; Downstairs is shown" width="420">

A bar at the top switches between the robots; from five robots on it is a menu. The whole card follows — header, map, history, care. `entities` replaces `entity`: list every robot, the first one is shown first. After that the card opens with the view you chose last in this browser. Each robot keeps its own map layers.

## All robots

<img src="../images/household.png" alt="All robots: Downstairs, maintenance due, battery 96 %, docked, last run yesterday 8:30 AM, 96 % of 27 missions completed; Upstairs, battery 100 %, docked, last run today; Combined 98 %, 47 missions" width="420">

**All robots** in the same bar shows each robot with what it does now, its battery, its last run and, in words, why it needs attention. Tap a robot to open it.

Under each robot and for all together: the last 28 days — completion, missions, area, per floor where you set floors in the integration — and, with Roomba+ 3.4.3 or later, the battery's health and which robot needs attention (maintenance due, health declining).

## A helper other cards follow

```yaml
type: custom:roomba-plus-card
entities:
  - vacuum.downstairs
  - vacuum.upstairs
robot_selector_helper: input_text.active_robot
```

Create the helper first (*Settings → Devices & services → Helpers → Create helper → Text*). The card writes the robot it shows into it, so conditional cards — a map card per floor, for example — can follow. **All robots** leaves it as it is. The other way round, the card opens with the robot the helper names, so that all of them show the same one. → [Dashboards](dashboards.md#a-separate-map-card)

## Two cards instead

For two robots on one screen, use two cards with one `entity` each. Each card is independent.
