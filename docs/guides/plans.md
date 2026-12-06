[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Plan cleanings

# Plan cleanings

**Applies to:** all robots — Classic and Prime. Hidden with `show_schedule: false`.

The **Plan** tab shows when the robot cleans by itself — the schedule it keeps, the same one the iRobot app shows. It reads like the alarm list of a phone: when next, then one line per time with the days it runs. A robot without a schedule shows where to make one.

## When next

**Applies to:** all robots with a schedule; the schedule switch, Classic.

<img src="../images/plan.png" alt="The Plan tab of a Classic robot: Next run Tomorrow, 8:30 AM; Schedule On; plans 8:30 AM on Monday, Wednesday and Friday and 10:00 AM on Saturday, the days as filled dots" width="420">

At the top: the next run — *Today*, *Tomorrow* or the weekday, with the time, in Home Assistant's time zone; the header says it the same way. While the schedule is paused, neither names a run.

A **Classic** robot keeps one schedule: **Schedule** switches all of it off and on (the robot then does not start by itself). When the integration pauses it because someone is home (presence pausing, set up in the integration), the card says so and the switch cannot be used here.

## The plans

**Applies to:** all robots with a schedule; a switch per plan, Prime.

<img src="../images/plan-prime.png" alt="The Plan tab of a Prime robot: Next run Tomorrow, 9:00 AM; plans 9:00 AM Monday to Friday for Kitchen and Hallway and 10:00 AM Saturday for Living room and Bedroom, both On; 2:00 PM Office, Off and faint; quiet hours 10:00 PM to 7:00 AM" width="420">

Each time on its own line, large, with seven dots for the days of the week — the days it runs filled, starting on the first day of the week in your Home Assistant profile. Below: what it cleans and how often, where the integration says so. A screen reader reads the days in words.

A **Classic** robot keeps one run a weekday; runs at the same time are one line (*8:30 · Mon Wed Fri*). On a **Prime** robot each plan has its own switch: **On** / **Off** turns that plan on or off, as in the iRobot app; a plan that is off is faint.

The plans are read again when one is switched or the schedule or the quiet hours change. If they cannot be loaded, **Retry** tries again. No plan yet: create one in the iRobot app; it shows up here.

## Quiet hours

**Applies to:** Prime.

The robot's quiet hours, as set in the iRobot app, below the plans. A window that is switched off is struck through. The card shows them; it does not change them.

## Good times to clean

**Applies to:** robots whose integration works out presence windows.

At the end, quieter: the next likely window while nobody is home, the best window from the robot's history (★), how many of this week's chances it used, and the people in `presence_entities`, at home or away.

## With Roomba+ before 4.9

**Applies to:** all robots with a schedule.

The card reads the plans from the robot's schedule calendar — their days and times — and, on Prime, from the plans' switches, whose names say what they clean. What a plan cleans as a list of rooms and how often it runs show from Roomba+ 4.9 on, which sends the plans as data.

## Several Prime robots in one home

**Applies to:** Prime, several robots in one iRobot home.

The iRobot cloud keeps the plans per home. The Plan tab of each robot shows the plans of the whole home until Roomba+ tells which robot a plan belongs to.

