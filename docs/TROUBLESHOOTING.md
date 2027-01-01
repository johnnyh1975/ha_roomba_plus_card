[Roomba+ Card](../README.md) › [Documentation](README.md) › Troubleshooting

# Troubleshooting

**Applies to:** all robots, unless a section says otherwise.

## Card diagnostics

**⚙ → Card diagnostics** shows the versions of the card, Home Assistant and the integration, and for each thing the card needs — battery, phase, error, room map, rooms select and so on — which entity fills it and how the card found it:

| Found by | Means |
|---|---|
| key | The entity registry, by the integration's internal key — the normal case |
| alias | The registry, by an older key the integration used before |
| device class | The registry, by what the entity measures (the battery) |
| id fallback | By the default entity id, because the registry was not available to the card |
| missing | Not found — what depends on it is not shown |

**REST API** is the version of the integration's interface for history and map details, as the integration last answered (Roomba+ 4.6 and later; `?` before). If it is newer than the card reads, a warning says so: history and map details can then be missing or wrong until you update the card.

**Copy for issue** puts all of this on your clipboard, without addresses or passwords, ready to paste into an issue.

## A tab, a section or a button is missing

The card shows only what the integration gives it. Open **Card diagnostics** and look for *missing*:

- The integration is not fully loaded yet, or the robot has not reported since Home Assistant started — wait a minute.
- The entity is disabled in Home Assistant. Several of the integration's diagnostic sensors start disabled: the anomaly banner (`consecutive_mission_anomalies`), navigation health (`nav_panics`, `nav_landmark_quality`, `nav_good_landmarks`), the dirt counters in History and the dock counters in Care. Enable them under *Settings → Devices & services → Roomba+ → your robot*.
- The robot does not have it. → [Robots](reference/robots.md)
- An option hides it: `show_history`, `show_health`, `show_rooms`, `show_schedule`, `show_alerts`, `mode: companion`. → [Options](reference/options.md)

## I renamed my entities

That is fine. The card finds entities by device and key, not by their id. If diagnostics says *id fallback*, the registry was not available to the card; reload the dashboard.

## "Choose …" is missing

It is shown when the robot has rooms or favorites. With `mode: companion` it needs version 3.6 of the card. Rooms on Classic robots need the iRobot cloud set up in the integration.

## The map is a dark square on a light theme

Update the integration to 4.7. Older versions draw their own dark background into the picture; from 4.7 it is transparent and the map lies on your card's colour.

## The robot or the coverage is missing on the map

**Applies to:** Classic robots.

- The map is not matched to the robot's position yet: the tab says so and shows the coverage view below. It resolves after a few missions.
- The robot does not report its own position (i series on older firmware, S9+, i3), and the integration is older than 4.8 or has not matched the map yet. → [How the map is drawn](explanations/map.md#whose-coordinates)
- You switched the layer off: the chips below the map switch it back on.

## Areas in the wrong unit

`area_unit: auto` follows Home Assistant's unit system. Set `area_unit: m2` or `area_unit: sqft` to choose; the map, the clean dialog, History and Care all follow it.

## "History isn't available for this robot yet"

The integration answered that it has no history for this robot. Restart Home Assistant once after updating the integration; if it stays, open an issue with **Card diagnostics → Copy for issue**. Any other failure says "History temporarily unavailable" and resolves on its own.

## Care says it needs the maintenance status

The Care tab reads the integration's **Maintenance status** sensor (Roomba+ 4.5 or later). If you disabled it, enable it again under *Settings → Devices & services → Roomba+ → your robot*.

## A part shows "soon" earlier or later than I expect

The integration decides that, not the card: by default from 80 % of the part's life. Change it under *Configure → Maintenance → Maintenance settings* in the integration.

## "Calibrating… (needs more mission history)"

The health score needs at least 20 missions in the last 30 days and three of its five signals. A new robot, or one whose history was reset, gets there with normal use.

## No time estimate in the clean dialog

The estimate comes from the integration's `plan_clean`, from version 4.6. Rooms the integration has not timed yet are named below the estimate.

## A notice at the top of the card

"Roomba+ Card needs …" — Home Assistant or the integration is older than the card needs. Some texts will be wrong until you update. → [Robots](reference/robots.md#integration-versions)

## A command fails

The reason appears under the button, from the integration, in your language. "Still waiting for the robot…" is not a failure: Prime robots answer through the iRobot cloud and can take several seconds.

## Still stuck

Open an issue with **Card diagnostics → Copy for issue**, your robot's model, and what you expected to see.
