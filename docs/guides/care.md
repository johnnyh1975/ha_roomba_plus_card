[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Look after the robot

# Look after the robot

The **Care** tab shows what the robot needs from you, as the Roomba+ integration works it out: one entry for each part to replace and each care task, for Classic and Prime alike. The card has no rules of its own about when something is due. The **Plan** tab holds the robot's schedule, the **⚙** tab its standing settings.

When something is to do, the header shows **⚠ 1** (or more) beside the battery, and the tab has a dot. Tap the chip to open Care at its **To do**.

<img src="../images/care.png" alt="The Care tab: To do with Clean wheels, due for 2 days, and the buttons Cleaned and Later; Parts with Filter 17 % soon, Main brushes, Side brush and Battery, each with what is left and a Replaced button; Care tasks; rooms that are due" width="420">

## To do

**Applies to:** all robots, with Roomba+ 4.5 or later.

Everything that is **due** or **overdue**, overdue first, each with how long it has been due and, where the robot asked for it, its error ("Robot error 2"). For each entry:

- **Replaced** or **Cleaned** tells the integration it is done. It resets the counter, and on Prime robots (and Classic parts known to the iRobot cloud) the counter in the cloud too. This cannot be undone, so the first tap asks "Really replaced?", says below it when the cloud's counter goes too, and only the second tap sends. After 5 seconds without a second tap, the button goes back.
- **Later** opens **For 1 day** and **For 1 week**; either puts the entry off, and it comes back on its own. A check the robot asked for (its error, a full bin) has **Later** from Roomba+ 4.8 on, and it lasts only while that error does; before, the check has no **Later** and goes away when the robot stops reporting it.
- **How to** opens the integration's care guide for the task, in your language. **iRobot help** opens iRobot's article for the robot's error where there is one.

A part counts as *soon* from 80 % of its life by default. You change that in the integration under *Configure → Maintenance → Settings* (“Report a part as "soon" from”). *Soon* shows in Parts, not in To do.

## Parts and care tasks

**Applies to:** all robots, with what each has.

What is in To do is not listed here again; once it is done or put off, it is back in its place.

- **Parts** to replace: filter, brushes, bag, pad, Prime parts in their own unit, and the battery (it has no interval; **Replaced** records a new pack). The bag shows only with a Clean Base: when the Clean Base status reads *unknown*, the dock is a plain one and the card leaves the bag out. Each part has a bar with what is left ("17% left"), coloured by the integration's level: green fine, amber soon, orange due, red overdue. The level is also written next to the bar, so you don't need the colour to read it. A part counted in hours of use says how many hours are left; with `care_time_unit: days` (Display › *Care: time left in*) it says how many days, worked out from how many hours the robot ran a day since the part was last replaced. A part replaced less than three days ago takes the average of the others, and with no rate at all it stays in hours.
- **Care tasks** on a calendar: empty and tap out the filter, clean the brushes, wheels, cliff sensors and charging contacts, each with when it is due and when it was last done. They need *Cleaning reminders* in Roomba+ (*Configure → Maintenance → Settings*), which is off by default; until then Care says so under **Care tasks**.
- Done something early? Each row has its own **Replaced** or **Cleaned**, with the same second tap.

A put-off entry reads "Put off until …". Its row keeps **Replaced** or **Cleaned** in case you do it after all. A new battery is entered here too (Battery → **Replaced**), not under battery health.

## Station

**Applies to:** robots with a station (Clean Base, Prime docks), and mopping robots with a tank.

The station's state and the tank in the integration's words. On Prime docks you also get **Empty bin**, **Wash pad** and the pad-drying switch. These buttons work only when the station can take them. They are locked while it works, while the robot is not in it, or while the station reports a problem, and the reason is written below them.

## Health and details

**Applies to:** robots with the integration's health score; the details for all robots.

The health score is one line, with its trend: ↗ improving, → stable, ↘ declining, or "trend in ~31d" while it is still learning. **Show details** opens the rest:

- battery health
- the coverage of the last mission
- energy use
- mop settings
- the dock's lifetime counters, if you enable those diagnostic sensors in Home Assistant
- dirt correlation
- navigation, each figure with what it means

Without a health score the details are always shown.

## Notes

**Applies to:** all robots. Hidden with `show_alerts: false`.

<img src="../images/care-notes.png" alt="The Care tab with three notes below each other: bin full, navigation quality low, the robot blocked from cleaning three times in a row; To do with Clean wheels; the header's ⚠ says 4" width="420">

At the top of the tab, one below the other and the most important first, things that are not maintenance:

- the robot's error: what happened, what to do, and **iRobot help** for its article where there is one
- a full or missing bin
- cleans that were blocked several times in a row
- navigation that got worse
- weak Wi-Fi somewhere on the last run
- a changed layout
- obstacles the robot photographed for review in the iRobot app

The ⚠ in the header counts each of them. An error or a full bin that To do lists as a check too counts once. A hidden note does not count.

A resolved error stays as a quiet line ("Last error: … · 6 days ago (resolved)").

## Rooms that are due

**Applies to:** Classic Smart Map robots with the iRobot cloud, and Prime robots.

Which rooms are cleaned less often than they usually are, by how much ("Bathroom — 9d since last clean (expected ~5d)"), and how often each room should be cleaned once the integration has learned it. Nothing overdue reads "All rooms in rhythm". **Clean suggested rooms …** opens the clean dialog's suggestions. → [Clean rooms](clean-rooms.md#suggestions)

## Settings

**Applies to:** what your robot has.

<img src="../images/settings.png" alt="The ⚙ tab: Settings with Edge clean On, Always finish Off, Carpet boost and Passes as menus; Card diagnostics" width="420">

The **⚙** tab: **Settings** — edge clean, always finish, gentle mode as switches, carpet boost and passes as menus (in your language). These are the robot's standing settings; the clean dialog's options apply to one run only. The schedule is in the **Plan** tab. → [Plan cleanings](plans.md) A refused change puts the menu back to the robot's value and says why.

At the bottom, **Card diagnostics** lists which entity the card uses for each part of the robot and how it found it. → [Troubleshooting](../TROUBLESHOOTING.md#card-diagnostics)
