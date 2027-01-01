[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Clean rooms

# Clean rooms

Everything you start from the card, other than a full clean, goes through one dialog. **Choose …** in the header opens it; so do **Clean …** in the bar below the map and **Clean suggested rooms …** in the Care tab. It is a real dialog: the rest of the page waits, Esc closes it, and focus goes back to the button you came from.

## Rooms, in your order

**Applies to:** robots with a map of rooms — Classic Smart Map robots (i, s, j series, Braava jet m6) with the iRobot cloud set up in Roomba+, and Prime robots. Not with `show_rooms: false`.

<img src="../images/dialog-rooms.png" alt="The clean dialog: Kitchen 1, Hallway 2, Living room 3 picked; the order row; cleaning-mode options; the estimate of about 28 minutes; the start button 'Clean Kitchen, Hallway +1'" width="420">

- **Tap rooms in the order they should be cleaned.** Each gets its number; the robot is sent them in that order. Tap a room again to take it out — the others move up.
- **Change the order:** the room you tapped last has a ring in the *Order* row; ↑ and ↓ move it. With a keyboard, the arrow keys on a room in that row do the same.
- **The start button names what it starts:** "Clean Kitchen, Hallway", from three rooms "Clean Kitchen, Hallway +1".
- **A room that is no longer on the map** (the robot learned its map again) stays in the list struck through and is not sent. Rooms are kept by their number on the map, so a room you renamed keeps its place.

The same choice is on the map: tap the rooms there and the bar below the map lists them — **Clean …** opens this dialog with them. → [Use the map](map.md)

## Zones

**Applies to:** robots whose zones Roomba+ lists (Classic: integration 4.6.3 or later; Prime).

- **Classic:** a zone sits under its room ("Zone: Under the table") and goes into the same run as the rooms, in its place in the order.
- **Prime, Roomba+ 4.8 or later:** the same as Classic. A zone sits under its room and goes into the run with the rooms.
- **Prime, before 4.8:** zones are a group of their own. A Prime robot then cleans either rooms or zones in one run, so tapping a zone while rooms are picked asks first: *This robot cleans zones and rooms in separate runs. Clean only …?*

## Options for this run

**Applies to:** what your robot can do — the dialog offers only that.

| Option | What it offers | Robots |
|---|---|---|
| Cleaning mode | As set · Vacuum · Mop · Vacuum and mop · Vacuum, then mop | Robots that vacuum and mop (Combo); the modes your robot reports |
| Passes | As set · 2× | Robots with a passes setting or a two-pass switch |
| Suction | As set · Low · Medium · High · Maximum — the levels your robot has | Prime robots with more than one suction level, with Roomba+ 4.8 or later. Not with a run that only mops |
| Pad wetness | As set · 1 · 2 · 3 | Classic mopping robots; Prime robots with Roomba+ 4.9 or later, up to the levels the robot reports. Not with a run that only vacuums |
| Smart scrub | As set · On | Robots that mop, unless Roomba+ (4.9 or later) says the robot cannot. Not yet confirmed on a Prime robot by the integration |

**As set** sends nothing: the robot does what it is set to (shown in brackets where the card knows it, "As set (2)"). A choice goes with the run and never changes the robot's setting. It stays selected in the dialog for the next run, until you change it, switch the robot or reload the page. On Prime, with Roomba+ 4.9 or later, the suction goes with the start, and a room set to only mop gets none; a refused start leaves nothing behind. Standing settings are in the ⚙ tab. → [Look after the robot](care.md#settings)

With Roomba+ 4.8 the card picks the suction on Roomba+'s *Suction level* select just before the start. The start takes it, and the next start forgets it. If that start is refused, the pick stays on the select and goes with the next start, unless it is changed there first. Before Roomba+ 4.8 the select is the robot's stored setting, so the card offers no suction for a run.

## Before the start

**Applies to:** all robots; the estimate needs Roomba+ 4.6.

At the bottom of the dialog:

- **What stops the start** — no contact with the robot, a Prime fault that leaves no mode to clean with. The start button stays off and says why.
- **What only warns** — the bin is full or missing, a Classic start waits for one of your blocking sensors ("Start waiting for: Kitchen window"), a Classic robot that will not take a new mission yet — still saving its map after a mission, in its last seconds before it is ready, or not ready by its own report (a start sent then may not be carried out; wait for *Docked*), mopping is picked but only vacuuming is possible right now. You can start anyway.
- **How long it takes** — "about 28 min · done around 08:45", from the integration's own plan for exactly these rooms. Rooms it has no estimate for yet are named. It is asked again a moment after each change.

A refused start stays in the dialog with the integration's reason, in your language. A start that takes long (Prime goes through the cloud) says it is still waiting. On success the dialog closes.

## Start when the battery covers it

**Applies to:** rooms, on a robot on its dock, with Roomba+ 4.9 or later.

Where the battery is below what the picked rooms need, the dialog says so — "Needs about 62 % battery, now 41 %" — and offers **Start: Now · When the battery covers it**. The need is the integration's: what each room took on its own in recent runs, with a margin. Where it does not know yet, or the battery is enough, the choice is not offered. Once chosen, it stays while you change the rooms; if the integration then cannot tell what they need, it refuses the start and says why, and you can choose **Now**.

With **When the battery covers it**, the robot stays on its dock and Roomba+ starts the run once the battery reaches that level and the robot is ready, at the latest after two hours — then whatever the battery. The header says "Starts at 62 % battery — now 41 %" — once the battery is enough and only the robot is not ready yet, as between two rooms, "Starts as soon as the robot is ready" — names the rooms and when it starts at the latest, and **Cancel start** drops the waiting start; while the robot is busy with something else, a line under it says a start is waiting. A new start from the dialog replaces a waiting one; the dialog says so. If Roomba+ gives it up — the robot did not take the start — the header says so for ten minutes. → [The header](../reference/header.md)

## Favorites

**Applies to:** robots with favorites in the iRobot app (Classic: with the iRobot cloud).

<img src="../images/dialog-favorites.png" alt="The Favorites tab: Repeat last, After dinner, Kitchen and hallway" width="420">

Your favorites from the iRobot app, and **Repeat last** where the robot has it. A tap starts — favorites are finished runs; the dialog closes when the robot has taken it.

## Suggestions

**Applies to:** Classic Smart Map robots with the iRobot cloud, and Prime robots (the integration's rooms-overdue sensor).

<img src="../images/dialog-suggestions.png" alt="The Suggestions tab: overdue rooms Bathroom and Hallway with Clean Bathroom, Hallway and Choose these rooms; Dirtier than usual with Auto-clean dirty rooms" width="420">

- **Overdue rooms** — rooms cleaned less often than they usually are. **Clean Bathroom, Hallway** (the button names your overdue rooms) lets the integration plan the route; **Choose these rooms** puts them into the Rooms tab in their order, to adjust before starting.
- **Dirtier than usual** — **Auto-clean dirty rooms** lets the integration pick the rooms that collect dirt faster than your home's average, or the whole home when none stands out. It asks for a second tap.

## After the start

**Applies to:** runs started from the card; the observed order needs Roomba+ 4.6 (on Prime reliably from 4.7).

<img src="../images/header-cleaning.png" alt="Header while cleaning: Order ✓ Hallway → ● Kitchen → ○ Living room; Kitchen · 46 %; about 24 min left" width="420">

The header shows the order right away — "Sent: ① Kitchen → ② Hallway" — even while a slow robot still says *Docked*; a start that waits for the battery shows the wait instead. Once the integration reports the run, it shows that instead: ✓ done, ● now, ○ next, struck through when skipped. The line goes when the robot is done, or after three minutes if it never started. → [The header](../reference/header.md)

## Skip a room

**Applies to:** a run of rooms in a known order — on Classic Smart Map robots that offer skipping (Roomba+ then has the button *Skip current room*) with Roomba+ 4.9.1 or later, and on Prime robots with Roomba+ 4.7 or later (confirmed on a Roomba Mini).

While the robot cleans, **Skip Kitchen** stands under the order. It asks for a second tap, because a skipped room can't be put back into the run. A skipped room is struck through in the order, and for 20 seconds the button waits for the robot to move on.

Unless the robot reports its position, Roomba+ works out the room from the time each one usually takes, and that can be ahead of the robot or behind it.

- A Classic robot is told to leave out the room on the button, and the card says before the second tap when that room is an estimate. Two rooms of the same name in one run have no **Skip**, because the name does not say which one is meant. Older Roomba+ versions could leave out another room than the one named, so the card has no **Skip** there.
- A Prime robot skips the room it is really in. The button names the room only when the robot itself reports being in it or on its way there, with Roomba+ 4.9.1 or later; otherwise it says **Skip this room**. If the robot drives on in the moment you confirm, it skips the room it has just entered.

A Classic robot has no **Skip** in the last room of the run: use **Return to dock**. On Prime the card says that it is the last room, where that is known.
