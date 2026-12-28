[Roomba+ Card](../../README.md) › [Documentation](../README.md) › The header

# The header

**Applies to:** all robots.

The header stays at the top of the card whatever tab is open. It has the robot's name with the battery, one sentence about how the robot is, a few lines of context, and at most three buttons.

<img src="../images/header-docked.png" alt="Header at rest: Downstairs, battery 96 %, the ⚠ 1 chip; Docked with a green check; when it last cleaned and the next run; Start full clean and Choose …" width="420">

## The sentence, in order

The first of these that applies is what the header says. A problem is never hidden behind *Docked*.

| | The header says | Buttons |
|---|---|---|
| 1 | **Unavailable** | — |
| 2 | **An error** — the robot's title and code, what happened, what to do, and "Where: Kitchen"; the note in Care adds **iRobot help** where there is an article. Without a title: "Robot error — check the iRobot app" | Retry · Locate (where the robot can) · Return to dock |
| 3 | **A start that would not go**, with a warning colour: a Prime fault that leaves one mode working ("Mopping not possible — vacuuming only"), the robot's own reason not to start, "Bin missing — put it back", "Bin full — empty it before the next clean", a Classic start that waits for one of your blocking sensors ("Start waiting for: Kitchen window"), or a Classic robot on its dock that will not take a new mission yet, where a start sent then is accepted and dropped: "Saving its map — ready in a moment" after a mission, "Ready in a moment" in its last seconds (both not in a warning colour), or the robot's own reason, else "Robot not ready". With Roomba+ 4.9, from *Ready for a new mission*; before, only while a Smart Map robot saves its map. Also a start that waits for the battery (Roomba+ 4.9): "Starts at 62 % battery — now 41 %", the rooms, and when it starts at the latest; with the battery already enough and the robot not ready yet (between two rooms, say), "Starts as soon as the robot is ready"; not in a warning colour | Start full clean · Choose …; with a waiting start (battery or blocking sensors, Roomba+ 4.9) **Cancel start** first |
| 4 | **No contact with robot** or **Robot offline** | — |
| 5 | **The station at work** — "Emptying bin", or what the station reports | — |
| 6 | **Recharging during a mission** — "Recharging — resuming in ~12 min" where the robot says when | Cancel mission |
| 7 | **Cleaning** (or *Mopping*, or the Prime cleaning mode) | Pause · Return to dock |
| | **Paused** | Resume · Return to dock · Stop |
| | **Returning to dock** | — |
| 8 | **Docked** or **Idle**, with a green check | Start full clean · Choose … |

When a start waits for the battery while the header says something else — cleaning, returning, a full bin — a line says "A start waits for 62 % battery", or "Starts as soon as the robot is ready" once the battery is enough, and **Cancel start** is added where there is room (while cleaning, recharging or returning; not while paused).

When Roomba+ gave up a waiting start in the last ten minutes, a line under *Docked* says why: its time ran out, or the robot did not take it (Roomba+ 4.9).

When the integration holds a demand clean back until nobody is home, the header says "Floor needs cleaning — waiting for home to be empty" and the start button becomes **Start anyway**.

*Choose …* opens the clean dialog → [Clean rooms](../guides/clean-rooms.md). It is not offered with `mode: companion` or when the robot has neither rooms nor favorites.

## Beside the name

- **Battery** in every state, red below 20 %.
- **⚠ 1** — how many things the Care tab has to say; tap to open it. → [Look after the robot](../guides/care.md)
- **Cloud offline** — when only the cloud is gone; a Classic robot still works locally.

## The lines below

<img src="../images/header-cleaning.png" alt="Header while cleaning: a progress bar; Order: ✓ Hallway → ● Kitchen → ○ Living room; Kitchen · 46 %; the button Skip Kitchen; about 24 min left and when it will be done; Pause and Return to dock" width="420">

| When | Lines |
|---|---|
| Cleaning | A progress bar; the run's order (below); the room and percentage from the integration ("Kitchen · 46 %"), "2nd mission today" from the second mission of the day; the time left — "about 24 min left · done around 08:41" — and the area cleaned |
| Cleaning rooms, on Prime and on a Classic robot that offers it | **Skip Kitchen** or **Skip this room** — leaves out a room, after a second tap; on Classic not in the last one. → [Skip a room](../guides/clean-rooms.md#skip-a-room) |
| After a start from the card | "Sent: ① Kitchen → ② Hallway" at once, then the order as the integration follows it (Roomba+ 4.6): ✓ done, ● now, ○ next, struck through when skipped. Gone when the robot is done, or after three minutes if it never started |
| At rest | When it last cleaned and which rooms; the next run from the schedule |
| After a firmware update | A quiet "Firmware updated" line for a day after the integration notices an update; the version on hover |

**The time left** comes from one place: with the integration's mission progress sensor, its own estimate (per room where it knows the rooms' times) and its end time; while it has none, the header shows none. Only without that sensor does the card estimate from the robot's average mission. It always says "about".

## When a button is refused

The integration's reason appears under the buttons in your language ("Unknown room: Attic"). A command that takes long — Prime goes through the iRobot cloud — says "Still waiting for the robot…" instead of failing; the buttons wait until it is answered.
