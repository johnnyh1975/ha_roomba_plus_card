[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Robots

# Robots

**Applies to:** all robots.

The card works with every robot the [Roomba+ integration](https://github.com/johnnyh1975/ha_roomba_plus) sets up. It does not ask for a model: it looks at which entities the integration made for your robot and shows what they allow. A robot without a mop gets no mop options; a robot without a room map gets no room map.

## Classic and Prime

The integration talks to iRobot robots in two ways, and the docs use its names for them.

| | Classic | Prime |
|---|---|---|
| Robots | 600, 900, i, s and j series, Braava jet m6 | Combo 205/405/505, Max 705 and other robots the integration sets up cloud-only |
| Connection | Local, in your network; the iRobot cloud adds rooms, maps and favorites | Only through the iRobot cloud |
| Commands | Answered in about a second | Can take several seconds — the card says "Still waiting for the robot…" |

## What each robot shows

| | 600 | 900 | i, s, j | Braava jet m6 | Prime |
|---|---|---|---|---|---|
| Header, start, pause, return | ✅ | ✅ | ✅ | ✅ | ✅ |
| Rooms in the clean dialog | — | — | ✅ ¹ | ✅ ¹ | ✅ |
| Zones in the clean dialog | — | — | ✅ ¹ | ✅ ¹ | ✅ |
| Favorites | ✅ ¹ | ✅ ¹ | ✅ ¹ | ✅ ¹ | ✅ |
| Room map | — | — | ✅ ¹ | — | ✅ |
| Coverage on the map | — | ✅ ² | ✅ ³ | — | in the picture |
| Parts and care tasks in Care | ✅ ⁴ | ✅ ⁴ | ✅ ⁴ | ✅ ⁴ | ✅ ⁴ |
| Station in Care | — | — | where it has one | tank | ✅ |
| History calendar, routes, coverage replay | ✅ | ✅ | ✅ | ✅ | ✅ |
| Overdue rooms | — | — | ✅ ¹ | — | ✅ |
| Several floors | — | — | — | — | ✅ |
| Plans in the Plan tab | ✅ | ✅ | ✅ | ✅ | ✅ |
| Change plans: time and days, new, delete | ✅ ⁵ | ✅ ⁵ | ✅ ⁵ | ✅ ⁵ | ✅ ⁶ |

¹ With the iRobot cloud set up in the integration.
² From the robot's own position data; a 980 on firmware 3.20 or later reports none.
³ On a map the integration has matched to the robot's position. → [How the map is drawn](../explanations/map.md)
⁴ Parts always; care tasks on a calendar with *Cleaning reminders* on in Roomba+ (off by default). → [Look after the robot](../guides/care.md#parts-and-care-tasks)
⁵ With Roomba+ 4.9, where the robot keeps a schedule. One run a weekday; the whole schedule switches off with **Schedule**, a single plan where the robot keeps on and off per plan. → [Plan cleanings](../guides/plans.md#change-a-plan)
⁶ With Roomba+ 4.9. Each plan has its own switch; rooms of the plan's floor, how often, pad wetness and name change here too. → [Plan cleanings](../guides/plans.md#change-a-plan)

Which options a run offers — mode, two passes, suction (Prime, Roomba+ 4.8 or later), pad wetness, smart scrub — also comes from the robot. → [Clean rooms](../guides/clean-rooms.md#options-for-this-run)

## A 900 series robot (980) on the map

**Applies to:** 900 series.

A 900 has no rooms of its own: it cleans the whole floor, so the clean dialog has no rooms and the map names rooms without letting you pick them. What the Map tab shows depends on whether the robot reports its own position and whether the integration has matched the iRobot cloud's map to it.

| Firmware 3.20 or later | Own position, no room map | Own position, room map |
|---|---|---|
| <img src="../images/robot-900-no-position.png" alt="A 900 that reports no position: no Map tab, the card opens on History" width="260"> | <img src="../images/robot-900-coverage.png" alt="A 900 with its own position: the Map tab shows the coverage map with a stuck hotspot, no rooms" width="260"> | <img src="../images/robot-900-room-map.png" alt="A 900 with the cloud map matched: the room map with named rooms, coverage, a stuck spot, a door and the robot" width="260"> |
| No position, so the integration draws no map: **no Map tab**, the card opens on History | **The coverage map**: where the robot has been, brighter blue more often, red where it got stuck at least three times, with a 📍 to tap | **The room map**, with room names and areas (not tappable), coverage, stuck spots, doors and the robot |

Which firmware a 980 has is shown on its device page in Home Assistant. The middle and right pictures need **Enable live map** in the integration's options (on by default). The room map comes from one of two places: the integration's own rooms learned from the robot's runs (Roomba+ 4.8, no cloud needed, a few missions and the rooms named in the integration), or the iRobot cloud's map once the integration has matched it to the robot's position. **Card diagnostics** shows which (`local` or `cloud`).

## Integration versions

The card needs Roomba+ **4.5** — its maintenance model feeds the Care tab — and says so at the top of the card if it finds an older one. Newer versions bring more:

| Version | What the card does with it |
|---|---|
| 4.6 | How long a run will take, before the start; the room order while the robot cleans |
| 4.7 | The room map lies on your theme's card colour |
| 4.8 | Prime runs mix rooms and zones, zones under their room; the robot and the coverage on the map for robots that are asked for their position; a 900's room map from its learned rooms; **Later** for a check the robot asked for, and Care knows whether cleaning reminders are on; **As set** 1× or 2× in the clean dialog; on Prime a suction for a run, picked on Roomba+'s select; the robot's error with its name in your language and, on Prime, what to do |
| 4.9 | The plans as data — what each cleans and how often — and changing them in the Plan tab; whose robot a plan is; plan rooms by id on every floor; the suction and the Prime pad wetness with the start; a Classic mission marked when the robot ended it on a low battery; when a Classic robot takes a new mission again; a start that waits for the battery, with Cancel; smart scrub only where the robot can |
| 4.9.1 | Skip a room on an i, s or j series robot; clean the rooms the last run left out; two cleanings on one day on an i, s or j series robot, where they are three hours apart |
| 4.9.3 | The rooms of a plan on an i, s or j series robot change in the Plan tab, and a new plan takes rooms |

Home Assistant **2025.5** or later.
