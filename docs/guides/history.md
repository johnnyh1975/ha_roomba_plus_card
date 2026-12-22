[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Look back

# Look back

**Applies to:** all robots. Hidden with `show_history: false`.

<img src="../images/history.png" alt="The History tab: Last 28 days as a calendar, weeks starting on Sunday, green days, two dots on days with two missions, a red ✕ on a day the robot got stuck" width="420">

## The calendar

The **History** tab shows the last 7, 14 or 28 days (`history_days`) as a calendar. Weeks start on the first day of the week in your Home Assistant profile. A day's colour says how it went — green: cleaned, amber: ended with a caution (cancelled, a battery error), red with ✕: failed — and dots mark a day with more than one mission. With a keyboard, the arrow keys move a day or a week and Enter opens it.

Below the calendar: the streak, the completion rate and the robot's totals (`show_lifetime`).

## A day

Tap a day for its missions: when, how long, the area, the rooms with how much of each was covered, the Wi-Fi signal along the way, and dirt detections (`show_dirt_events`). A mission the robot ended because its battery ran low says *ended on low battery* (Classic, with Roomba+ 4.9 or later). On a Classic robot with an iRobot account the rooms come from iRobot some minutes after the mission; the card adds them when they are in. On a mission that did not end well:

- **Why?** asks the integration for a plain explanation — an obstacle, excessive recharging, an unusually dirty area, incomplete coverage — judged against this robot's own history, with what to do.
- **Route** replays the mission room by room with times.
- **Map** draws where the robot actually cleaned. `mission_map_rotate` turns it if your dashboard shows the home the other way round.

Why?, Route and Map need the iRobot cloud; a mission may get its buttons a little after it first appears.

## While cleaning and resting

The header carries the short version: during a run the room, the percentage and the time left; at rest when it last cleaned, which rooms, and the next run. → [The header](../reference/header.md)
