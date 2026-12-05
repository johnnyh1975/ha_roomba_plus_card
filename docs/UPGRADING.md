[Roomba+ Card](../README.md) › [Documentation](README.md) › Upgrading

# Upgrading

**Applies to:** all robots.

What you need to know, or do, when you update the card. Everything that changed is in the [release notes](../release-notes/).

Update the card through HACS, then reload the browser (on a phone: close and reopen the app). A card that still looks old is cached; a second reload fixes it.

## To 3.2

**Nothing to configure.** Your configuration keeps working.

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
