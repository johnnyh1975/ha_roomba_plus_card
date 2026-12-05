[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Look after the robot

# Look after the robot

The **Care** tab gathers what the robot needs from you; the **⚙** tab its schedule and standing settings. When Care has something to say, the header shows **⚠ 1** (or more) beside the battery — tap it to open Care — and the tab has a dot.

<img src="../images/care.png" alt="The Care tab: Filter 25 % (38 h) in amber, Brush 71 %, Battery 96 %; rooms Bathroom 9 days since last clean (expected about 5) and Hallway; the button Clean suggested rooms …" width="420">

## Parts

**Applies to:** all robots, with what each reports.

- **Classic:** filter, brush, battery (and pad and tank on mopping robots) as bars with what is left; with the integration's health score the bars sit under **Show details**, with a trend arrow beside the score (↗ improving, → stable, ↘ declining — or "trend in ~31d" while it is still learning). Bars turn amber, then red, as a part runs out.
- **Prime:** each part in its own unit — hours, washes, emptyings — with a bar where a part wears out.

## Station

**Applies to:** robots with a station (Clean Base, Prime docks).

- **Classic Clean Base:** the tank level and, if you enable those diagnostic sensors in Home Assistant, how often the dock knocked the robot off, aborted charging or lost contact.
- **Prime:** the station's status with **Empty bin**, **Wash pad** and the pad-drying switch.

## Notes

**Applies to:** all robots. Hidden with `show_alerts: false`.

At the top of the tab: a full or missing bin, a part that is due, cleans that were blocked several times in a row, navigation that got worse, an error that is active right now. A resolved error stays as a quiet line ("Last error: … · 6 days ago (resolved)").

## Rooms that are due

**Applies to:** Classic Smart Map robots with the iRobot cloud.

Which rooms are cleaned less often than they usually are, by how much ("Bathroom — 9d since last clean (expected ~5d)"), and how often each room should be cleaned once the integration has learned it. Nothing overdue reads "All rooms in rhythm". **Clean suggested rooms …** opens the clean dialog's suggestions. → [Clean rooms](clean-rooms.md#suggestions)

## Settings

**Applies to:** what your robot has.

<img src="../images/settings.png" alt="The ⚙ tab: Schedule & presence with the next run; Settings with Edge clean On, Always finish Off, Carpet boost and Passes as menus; Card diagnostics" width="420">

The **⚙** tab: the schedule (next run, presence of the people in `presence_entities`) and **Settings** — edge clean, always finish, gentle mode as switches, carpet boost and passes as menus. These are the robot's standing settings; the clean dialog's options apply to one run only. A refused change puts the menu back to the robot's value and says why.

At the bottom, **Card diagnostics** lists which entity the card uses for each part of the robot and how it found it. → [Troubleshooting](../TROUBLESHOOTING.md#card-diagnostics)
