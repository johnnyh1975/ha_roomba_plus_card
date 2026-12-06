[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Plan cleanings

# Plan cleanings

**Applies to:** robots with their own cleaning schedule — Classic and Prime. Hidden with `show_schedule: false`.

<img src="../images/plan.png" alt="The Plan tab: next scheduled Monday 08:30, Schedule active; this week with runs on Monday, Wednesday and Friday at 08:30 and Saturday at 10:00, today marked; the plans listed below" width="420">

The **Plan** tab shows when the robot cleans by itself — the schedule it keeps, the same one the iRobot app shows.

## The week

**Applies to:** all robots with a schedule.

Seven days from the first day of the week in your Home Assistant profile, each with the times a plan starts. Today is outlined. A plan that is switched off is shown with a dashed outline. A screen reader reads each day as one line ("Monday: 08:30").

Above the week, as before in ⚙: the next run, whether the schedule is paused, and — where the integration works them out — the next likely and the best window to clean while nobody is home, and the people in `presence_entities`.

## The plans

**Applies to:** all robots with a schedule; switching a single plan on or off, Prime.

Each plan with its days and time, and what it cleans where the integration says so. On a **Prime** robot each plan has its own switch: **On** / **Off** turns that plan on or off, as in the iRobot app. A **Classic** robot keeps one run a weekday and has no switch per plan; tap **Schedule active** above to pause the whole schedule. While the integration pauses it because nobody is home, the badge says so and cannot be tapped.

The plans are read again when one is switched or the schedule changes. If they cannot be loaded, **Retry** tries again.

No plan yet: create one in the iRobot app; it shows up here.

## Quiet hours

**Applies to:** Prime.

The robot's quiet hours, as set in the iRobot app, below the plans. A window that is switched off is struck through. The card shows them; it does not change them.

## With Roomba+ before 4.9

**Applies to:** all robots with a schedule.

The card reads the plans from the robot's schedule calendar: their days and times, and on Prime their switches. What a plan cleans and how often show from Roomba+ 4.9 on, which sends the plans as data.
