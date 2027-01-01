[Roomba+ Card](../README.md) › [Documentation](README.md) › Upgrading

# Upgrading

**Applies to:** all robots.

What you need to know, or do, when you update the card. Everything that changed is in the [release notes](../release-notes/).

Update the card through HACS, then reload the browser (on a phone: close and reopen the app). A card that still looks old is cached; a second reload fixes it.

## To 3.7

**Nothing to configure.** Switches, the next run and the health score say **Unavailable** when the robot or Roomba+ cannot be asked, instead of Off, None planned or Calibrating.

**Rooms in plans on the i, s and j series** can be changed in the **Plan** tab with Roomba+ 4.9.3 or later. → [Rooms](guides/plans.md#rooms-classic-i-s-and-j-series)

## To 3.6

**Nothing to configure.** The map zooms: two fingers, the buttons below it, or Ctrl + wheel. One finger scrolls the page as before. → [Zoom](guides/map.md#zoom)

**With `mode: companion`** the header now has **Choose …** as well. It opens the clean dialog beside your map card. → [A separate map card](guides/dashboards.md#a-separate-map-card)

The **Care** tab may show more notes than before, one below the other, and the number at **⚠** in the header can change with it: it now counts exactly what the tab shows. `show_alerts: false` hides the notes as before, and they no longer count.

## To 3.5

**Nothing to configure.** The History tab now starts with the last run; the calendar is below it. Wi-Fi and map matching of a mission are under **Details**.

**On a card with several robots** a bar replaces the menu (up to four robots), *Household summary* is now **All robots**, and the card opens with the view you chose last in this browser. → [Several robots](guides/several-robots.md)

**Three things need Roomba+ 4.9.1 or later:** skipping a room on a Classic robot, cleaning the rooms the last run left out, and two cleanings on one day. The card shows them once Roomba+ is updated.

## To 3.4

**Nothing to configure.** The schedule, the pause and presence moved from the ⚙ tab to the new **Plan** tab; `show_schedule: false` now hides that tab. `default_tab: plan` opens it first.

**To change plans in the card, update Roomba+ to 4.9 or later.** With an older Roomba+ the Plan tab shows the plans; you change them in the iRobot app as before. With several Prime robots in Home Assistant, every plan opens except one Roomba+ shows as another robot's. → [Plan cleanings](guides/plans.md#change-a-plan)

## To 3.3

**Update the integration to Roomba+ 4.5 or later first.** The Care tab now shows the integration's maintenance model, and older versions don't have it. The card says so at the top if it finds an older one.

**Care looks different.** What changed for you:

| Up to 3.2 | From 3.3 |
|---|---|
| Bars coloured by the card's own rule (amber below 50 %) | Coloured by the integration's level: soon, due, overdue, written next to the bar too |
| "Reset via Developer Tools → Actions" for wheels, contacts, bin, battery | **Replaced** / **Cleaned** in Care, a second tap to confirm |
| A "Maintenance due" note and wear-rate notes | **To do** at the top of Care; the ⚠ chip counts it |
| Bars hidden behind the health score's **Show details** | Parts always shown; **Show details** opens the details only |
| Battery charge as a bar in Care | In the header only |

The integration decides when a part counts as soon (default 80 %). → [Look after the robot](guides/care.md)

**In a Bubble Card or Mushroom theme the card takes their look**: grey pills or thin-rimmed chips instead of outlined buttons, the robot's icon in a circle. For outlined buttons and chips as before, set `look: ha` (**Display › Look**). → [Themes](guides/dashboards.md#themes)

## To 3.2

**Nothing to configure.** Your configuration keeps working.

**Needed with Roomba+ 4.8 or later.** Its passes setting takes new values; 3.1 and older set the old ones, Home Assistant refuses them, and a room picked with ×1 or ×2 is not cleaned.

**Every clean starts in one place now**, the clean dialog. Where you find what used to be elsewhere:

| Up to 3.1 | From 3.2 |
|---|---|
| **Rooms…** and **Clean N rooms** in the header | **Choose …** in the header opens the clean dialog |
| The room list in the ⚙ tab | The clean dialog, tab *Rooms* |
| The favorites row in the ⚙ tab | The clean dialog, tab *Favorites* |
| Rooms picked on the map start a clean | Rooms picked on the map get numbers; **Clean …** below the map opens the dialog with them |
| **Clean overdue** and **Auto-clean** in Care | **Clean suggested rooms …** in Care opens the dialog's *Suggestions* |
| The passes chips (they changed the robot's setting) | **Two passes** in the dialog, for this run only; the robot's setting is the **Passes** menu in the ⚙ settings |

Rooms are cleaned in the order you pick them.

**Recommended: integration 4.6** for the time estimate before a start and the room order while the robot cleans, **4.7** for maps on your theme's background.

## To 3.1

Nothing to configure. The header shows a problem before "Docked", the battery in every state, and a ⚠ chip that opens Care. Texts follow the words the integration uses.

## To 3.0

Nothing to configure; renamed entities are found from now on. `default_tab: health` still opens the tab, which is now called **Care**. **Prime robots** get the whole card. Needs integration **4.2** and Home Assistant **2025.5**.

## From 1.x to 2.0 or later

- If you use xiaomi-vacuum-map-card beside this card, add `mode: companion`. → [Dashboards](guides/dashboards.md#a-separate-map-card)
- `show_settings: false` still hides the settings panel in the ⚙ tab. It does not hand rooms and the map to another card; `mode: companion` does.
