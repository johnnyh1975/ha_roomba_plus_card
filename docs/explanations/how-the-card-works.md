[Roomba+ Card](../../README.md) › [Documentation](../README.md) › How the card works

# How the card works

**Applies to:** all robots.

The card is a view on what the Roomba+ integration already knows. It has no connection to the robot or to iRobot of its own. Everything goes through Home Assistant, and the card asks for nothing outside your Home Assistant.

## Where its data comes from

**Entities.** You name one vacuum entity (or several). The card then looks up, in Home Assistant's entity registry, every entity of the same device that the integration made, by the integration's internal key for each one: the battery, the filter, the room select, the room map, the mission progress and so on. That is why a renamed entity keeps working. **⚙ → Card diagnostics** lists each of these roles and which entity fills it. → [Troubleshooting](../TROUBLESHOOTING.md#card-diagnostics)

What the card shows follows from what it finds. A robot without a mop pad sensor has no mop pad in Care; a robot without a room map has no room map. Nothing is configured per model. → [Robots](../reference/robots.md)

**The integration's web API.** History needs more than entities hold, so the card asks the integration's own endpoints in Home Assistant, signed in as you:

| Endpoint | For |
|---|---|
| `mission_history` (summary, records, hazards) | The calendar, a day's missions, stuck spots on the map |
| `mission/…/explain` | Why a mission ended |
| `mission/…/path` | The route of a mission |
| `missions/…/map.json` | The coverage of a past mission |
| `household` | The last 28 days of all robots together |
| `schedules` | The plans, with what each cleans (Roomba+ 4.9 or later) |

Before Roomba+ 4.9 the plans come from the integration's schedule calendar, through Home Assistant's `/api/calendars/…`.

**Pictures.** The room map and the coverage map are image entities of the integration. The card shows their pictures and draws its own layer on top. → [How the map is drawn](map.md)

## What it sends

Only what you tap, as normal Home Assistant actions:

| You tap | The card calls |
|---|---|
| Start, Pause, Resume, Return to dock, Stop, Locate, Retry | `vacuum.start`, `vacuum.pause`, `vacuum.return_to_base`, `vacuum.stop`, `vacuum.locate` |
| Start in the clean dialog | `roomba_plus.clean_room` (rooms, in your order) or `roomba_plus.clean_zone` (Prime zones) |
| A suction for the run, on Prime before the start takes it along | `select.select_option` on the integration's suction select |
| The estimate in the clean dialog | `roomba_plus.plan_clean` — asks, starts nothing |
| A favorite | `roomba_plus.run_favorite` |
| A suggestion | `roomba_plus.clean_overdue_rooms`, `roomba_plus.auto_clean_dirty_rooms` |
| Repeat last, station actions, Skip room on Prime | `button.press` on the integration's button |
| Skip room on Classic, and on Prime before Roomba+ 4.9.1 | `vacuum.send_command` with `skip`; on Classic with the name of the room |
| Clean the rooms a run left out | `roomba_plus.retry_missed_rooms` |
| A plan saved or deleted | `roomba_plus.create_schedule`, `roomba_plus.update_schedule`, `roomba_plus.delete_schedule` |
| **Schedule** or a plan's switch | `switch.turn_on` / `turn_off` |
| Cancel a start that waits for the battery | `roomba_plus.cancel_waiting_start` |
| Quiet hours | `roomba_plus.set_quiet_hours`; *Do not disturb*: `switch.turn_on` / `turn_off` |
| A setting in ⚙ | `switch.turn_on` / `turn_off`, `select.select_option` |
| A part cleaned or replaced in Care | `roomba_plus.maintenance_done` |
| **Later** in Care | `roomba_plus.maintenance_snooze` |
| Switching robots, with `robot_selector_helper` | `input_select.select_option` or `input_text.set_value` on your helper |

A refused action shows the integration's reason in the card, in your language. The card checks once, when it loads, which versions of Home Assistant and the integration it is talking to.

## What it keeps

Three things, in your browser's local storage: which map layers you switched off, per robot, for the last 50 robots; the part of the map you zoomed to, for up to eight maps of each of them; and, on a card with several robots, which one you looked at last. Nothing else is stored, nothing leaves your Home Assistant, and a private window just forgets them.

## Under the hood

The card is one JavaScript module built from TypeScript and rendered with [lit-html](https://lit.dev), which escapes every name and state it shows; nothing is put into the page as HTML text. Parts of the map — the run's life cycle after a start, the colours of picked rooms, the store for map layers — come from [Better Xiaomi Vacuum Map Card](https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card) (MIT); see [THIRD_PARTY_NOTICES](../../THIRD_PARTY_NOTICES).
