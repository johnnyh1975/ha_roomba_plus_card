[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Plan cleanings

# Plan cleanings

**Applies to:** all robots — Classic and Prime. Hidden with `show_schedule: false`.

The **Plan** tab shows when the robot cleans by itself — the schedule it keeps, the same one the iRobot app shows. It reads like the alarm list of a phone: when next, then one line per time with the days it runs. With Roomba+ 4.9 a line opens to change it, and **New plan** makes one.

## When next

**Applies to:** all robots with a schedule; the schedule switch, Classic.

<img src="../images/plan.png" alt="The Plan tab of a Classic robot: the header with the next run; Schedule switched on; plans 8:30 AM on Monday, Wednesday and Friday and 10:00 AM on Saturday, the days as filled dots; New plan" width="420">

The next run stands in the header: *Today*, *Tomorrow* or the weekday, with the time, in Home Assistant's time zone. Where the header has something else to say, such as during a run, the top of the tab names it. While the schedule is paused, no run is named, and the top of the tab says that it is paused.

A **Classic** robot keeps one schedule: **Schedule** switches all of it off and on (the robot then does not start by itself). When the integration pauses it because someone is home (presence pausing, set up in the integration), the card says so and the switch cannot be used here.

## The plans

**Applies to:** all robots with a schedule; a switch per plan, Prime.

<img src="../images/plan-prime.png" alt="The Plan tab of a Prime robot: plans 9:00 AM Monday to Friday for Kitchen and Hallway and 10:00 AM Saturday for Living room and Bedroom, both On; 2:00 PM Office, off and in grey; New plan; quiet hours 10:00 PM to 7:00 AM" width="420">

Each time on its own line, large, with seven dots for the days of the week — the days it runs filled, starting on the first day of the week in your Home Assistant profile. Below: what it cleans and how often, where the integration says so. A screen reader reads the days in words.

A **Classic** robot keeps one run a weekday; runs at the same time are one line (*8:30 · Mon Wed Fri*). On a **Prime** robot each plan has its own switch: **On** / **Off** turns that plan on or off, as in the iRobot app; a plan that is off is grey, with its days only outlined; where it has no switch here, it says *Off*.

The plans are read again when one is switched or the schedule or the quiet hours change. If they cannot be loaded, **Retry** tries again.

## Change a plan

**Applies to:** all robots with a schedule, with Roomba+ 4.9 or later.

<img src="../images/plan-edit.png" alt="A Classic plan opened in the Plan tab: time 8:30 AM, the days Monday, Wednesday, Friday and Saturday picked, the note that a day with a run gets this time instead, the warning that Saturday 10:00 AM is taken from another plan, and the buttons Replace and save, Cancel and Delete" width="420">

Tap a plan to open it: its **Time** and its **Days**, one button per weekday. **Save** sends the change; **Cancel** (or Esc) closes without one. **Delete** asks *Really delete?* first; the second tap deletes. **New plan**, below the plans, opens the same fields for a plan of its own.

A **Classic** robot keeps one run a weekday. The card says so, and when the days you pick include one that another plan has — also a plan that is off — it names that day and its time before you save; the button then reads **Replace and save**, and that day moves to this plan. A Classic robot from the i, s and j series keeps on and off per plan: **Active** switches it here. On a **Prime** robot the plan's own switch in the list does that.

On a Classic robot the time, the days and on/off change here, and on the i, s and j series the [rooms](#rooms-classic-i-s-and-j-series) too. A 900 series or older cleans the whole home with every plan.

After saving or deleting, the card reads the plans again. When the robot stored something other than what you sent, the line above the plans says what it stored; when it has not confirmed the change yet — or still lists a deleted plan — it says that, and the list shows what the robot reports. *Saved* and *Deleted* go after a few seconds; the other lines stay until you open a plan again. A change the integration turns down stays open with its reason in your language.

### Rooms (Classic i, s and j series)

**Applies to:** i, s and j series, with Roomba+ 4.9.3 or later. With an older one, rooms a plan has from the iRobot app show in the list and stay as they are.

<img src="../images/plan-edit-rooms.png" alt="A Classic plan opened in the Plan tab: time, days, Active on, and the rooms Kitchen and Hallway picked as 1 and 2 with the robot's other rooms beside them" width="420">

Tap a room to add it or take it out; the numbers are the order the robot cleans them in. **Without rooms**, the plan cleans the whole home, and the editor says so. That works both ways: a whole-home plan takes rooms, and one whose last room you take out becomes a whole-home plan. A room that stays keeps its own passes and gentle mode.

The rooms offered are those of the robot's active map. A plan with rooms on another map keeps the rooms it has, and the editor says that none can be added here.

### Rooms, how often, wetness and name (Prime)

**Applies to:** Prime, with Roomba+ 4.9 or later.

<img src="../images/plan-edit-prime.png" alt="A Prime plan opened in the Plan tab: time, days, the rooms Kitchen and Hallway picked as 1 and 2 with the robot's other rooms beside them, How often set to Weekly, Pad wetness 2 and the plan's name" width="420">

A Prime plan opened shows more:

- **Rooms** — tap to add or take out; the numbers are the order it cleans them in. A plan keeps at least one room. The editor offers the rooms and zones of the plan's floor: a plan cleans on one map, and Roomba+ refuses a room of another. Among the rooms to add, a name two floors share carries its floor, as *Hall (Upstairs)*. Where the card cannot place the plan's rooms on one floor — a zone without a floor among them, for one — the plan keeps the rooms it has, and the editor says rooms can't be added here. A plan for the whole home stays one: Roomba+ does not turn it into a plan with rooms. After saving changed rooms, the card names the rooms Roomba+ stored. An added room cleans like the plan's first room of its kind — vacuum or mop, suction, passes and wetness. A room or zone of a kind the plan has none of takes the settings it has in another of your plans, where there is one.
- **How often** — weekly, every other week, monthly or once.
- **Pad wetness** — where the plan mops, up to the levels your robot has. Changing the rooms leaves each room's wetness as it is.
- **Name** — as the iRobot app shows it. Left empty, the name stays as it is.

A **new** Prime plan is made by Roomba+ from one of your plans and runs as often as **How often** says (weekly unless you pick otherwise). Pick its rooms in the editor: those of a floor one of your plans has rooms on, and once one is picked, those of its floor. Each room cleans as it does in another of your plans, where there is one. Without rooms picked, it cleans what that plan cleans, with that plan's settings — the editor says so, and after saving the card names the rooms (or says how many, where the integration has no names). A Prime home without any plan yet starts its first one in the iRobot app. While the plans are paused because someone is home, a new Prime plan is not part of that pause; the editor says so.

### Two cleanings on one day (Classic i, s and j series)

**Applies to:** i, s and j series, with Roomba+ 4.9.1 or later. With an older one a day keeps one cleaning, as above.

When a day you pick already has a cleaning, the editor names it and asks: **Keep both** or **Replace**. The two need at least three hours between them. Closer than that, the editor says to which cleaning, and only replacing it is left; a cleaning moved too close to another one of the same day can't be saved until its time changes.

<img src="../images/plan-same-day.png" alt="A new plan for Monday, 3:00 PM: Two cleanings on one day need at least 3 h between them; Already has a cleaning: Mon 8:30 AM; Keep both picked, Replace beside it" width="420">

## Quiet hours

**Applies to:** Prime.

<img src="../images/quiet-hours.png" alt="Quiet hours 10:00 PM to 7:00 AM opened with Change: From, To, Save and Cancel, and the note that they apply to all robots of the iRobot account and that it is not confirmed that a robot keeps to them" width="420">

Below the plans: the daily window, the same one the iRobot app shows. **Change** opens its start and end; **Save** sends them. The line above the plans then says what was sent, and the window shows it. Roomba+ reads the window again within about 15 minutes, and what it then reports is shown. If the account kept the old window, the card notices after 20 minutes at the earliest. Another robot in the same card shows the new window once Roomba+ has read it. A window that is switched off is struck through. The card can change a window, not delete it.

**Do not disturb** starts and stops the quiet mode right now. The robot does not report it, so the switch shows what was last sent from Home Assistant; until then it is a plain **Turn on**.

Two things to know before you rely on them, and the card says them there too:

- They are your iRobot account's: a change applies to all robots on it.
- It is not confirmed that a robot keeps to them. One was seen cleaning during its quiet hours.

## Good times to clean

**Applies to:** robots whose integration works out presence windows.

At the end, quieter: the next likely window while nobody is home, the best window from the robot's history (★), how many of this week's chances it used, and the people in `presence_entities`, at home or away.

## With Roomba+ before 4.9

**Applies to:** all robots with a schedule.

The card reads the plans from the robot's schedule calendar — their days and times — and, on Prime, from the plans' switches, whose names say what they clean. What a plan cleans as a list of rooms and how often it runs show from Roomba+ 4.9 on, which sends the plans as data. Changing plans in the card needs Roomba+ 4.9 too; before, make and change them in the iRobot app.

## Several Prime robots

**Applies to:** Prime robots in one iRobot home, with Roomba+ 4.9 or later.

The iRobot cloud keeps the plans per home, and the Plan tab of each robot shows the plans of the whole home. Where Roomba+ can prove that a plan is another robot's, the plan says so — *Belongs to Upstairs*, where that robot is in Roomba+ too — and is changed and switched only on that robot's card; Roomba+ refuses the change from another, and no longer gives this robot a switch for it. Every other plan — this robot's, the home's, or one Roomba+ cannot place — opens as usual, as Roomba+ allows; a plan on another robot's map is offered no rooms to add. **New plan** shows once one plan is surely this robot's: Roomba+ makes a new plan from one of the robot's own plans where it can, never from another robot's.
