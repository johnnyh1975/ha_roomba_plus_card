[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Look back

# Look back

**Applies to:** all robots. Hidden with `show_history: false`.

<img src="../images/history.png" alt="The History tab: Last run, Yesterday 8:30 AM, Cleaned 3 rooms in 47 min, 46 m², battery 98 to 46 %, bars for Kitchen 94 %, Hallway 88 %, Living room 71 %, buttons Route and Map; below, Last 28 days as a calendar with Nov and Dec beside the weeks, green days, a red ✕ on a day the robot got stuck, today outlined, and a legend" width="420">

## The last run

**Applies to:** all robots; the battery with Roomba+ 4.6 or later.

At the top of the **History** tab: when the robot last ran and what came of it — "Cleaned 3 rooms in 47 min", "Got stuck after 12 min", "Battery ran low after 31 min". Below that, where Roomba+ knows it: the area, the battery at the start and the end, recharges, how often the bin was emptied, whether the schedule started it, and each room with how much of it was covered. Where nothing observed the rooms, the card says where the robot was sent instead ("Sent to: Kitchen, Hallway").

**Rooms it left out.** **Applies to:** robots that clean rooms, with Roomba+ 4.9.1 or later. The card lists the rooms the run skipped or did not reach and, while the robot rests, offers to clean just those — "Clean Bedroom now" — in the order you had asked for. A day's missions name them too, without the button. Where Roomba+ does not know, the card says nothing; on a Classic robot with an iRobot account that can change some minutes after the run, when iRobot's report is in. What stops or warns before a start is said there as in the clean dialog.

<img src="../images/history-left-out.png" alt="The last run with a room left out: Cleaned 2 rooms in 34 min, bars for Kitchen 94 % and Hallway 88 %, Left out: Living room, and the button Clean Living room now" width="420">

When more than one mission ran today, a line under it sums up the day: "Today: 3 missions · 58 m² · stuck 1×".

## The calendar

The last 7, 14 or 28 days (`history_days`). The number beside a week is its first day, with the month in the first week and where it changes; weeks start on the first day of the week in your Home Assistant profile. Today has an outline. A day's colour says how it went, and the legend names the colours that occur; dots mark a day with more than one mission. With a keyboard, the arrow keys move a day or a week and Enter opens it.

Above the calendar: the streak and the completion rate. Below it: the robot's totals (`show_lifetime`).

If the history can't be loaded, the card says so and offers **Retry**; days it already has stay.

## A day

<img src="../images/history-day.png" alt="Wednesday, December 16: 8:30 AM stuck, 18 min, 14 m², Kitchen 52 %, Hallway 90 %, buttons Why?, Route and Map; 10:00 AM completed, 26 min, 25 m², Kitchen 93 %, buttons Route and Map" width="388">

Tap a day for its missions (× or Esc closes it again): when, the result, how long, the area, and the rooms with how much of each was covered; dirt detections with `show_dirt_events`. A mission the robot ended because its battery ran low says *ended on low battery* (Classic, with Roomba+ 4.9 or later). **Details** has the Wi-Fi signal along the way and, where the coverage is only an estimate, how well the map matched. On a Classic robot with an iRobot account the rooms come from iRobot some minutes after the mission; the card adds them when they are in.

## Why?, Route and Map

**Applies to:** robots with the iRobot cloud; a mission may get its buttons a little after it first appears.

Under the last run and under each mission of a day:

- **Why?** — on a mission that did not end well — asks the integration for a plain explanation: an obstacle, excessive recharging, an unusually dirty area, incomplete coverage, judged against this robot's own history, with what to do.
- **Route** replays the mission room by room with times.
- **Map** draws where the robot actually cleaned. `mission_map_rotate` turns it if your dashboard shows the home the other way round.

## While cleaning and resting

The header carries the short version: during a run the room, the percentage and the time left; at rest when it last cleaned, which rooms, and the next run. → [The header](../reference/header.md)
