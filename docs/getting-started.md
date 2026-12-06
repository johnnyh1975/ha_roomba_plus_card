[Roomba+ Card](../README.md) › [Documentation](README.md) › Getting started

# Getting started

**Applies to:** all robots.

## 1. Before you start

The card shows what the [Roomba+ integration](https://github.com/johnnyh1975/ha_roomba_plus) knows about your robot, so set that up first and let the robot report once (it appears as `vacuum.<name>`). You need Home Assistant 2025.5 or later and Roomba+ 4.5 or later; with Roomba+ 4.6 the card also shows how long a clean will take and which room the robot is in.

## 2. Install the card

- **HACS:** HACS → ⋮ → *Custom repositories* → add `https://github.com/johnnyh1975/ha_roomba_plus_card` as *Dashboard* → download → reload the browser.
- **By hand:** copy `dist/roomba-plus-card.js` from the [latest release](https://github.com/johnnyh1975/ha_roomba_plus_card/releases) to `config/www/` and add `/local/roomba-plus-card.js` as a JavaScript module under *Settings → Dashboards → ⋮ → Resources*.

## 3. Add it to a dashboard

*Edit dashboard → Add card → Roomba+ Card*, pick your robot, save. In YAML:

```yaml
type: custom:roomba-plus-card
entity: vacuum.downstairs
```

The card finds the robot's other entities on its own — also ones you renamed. It opens on the **Map** tab where the integration has a map of your home, otherwise on **History**.

<img src="images/map.png" alt="The card after adding it: header with Docked, next run, Start full clean and Choose; the Map tab with six rooms, coverage and the robot on its dock" width="420">

## 4. Read the header

The top of the card stays in place whatever tab is open. Its sentence says how the robot is — a problem comes before *Docked*, so a full bin or a start that would not go is never hidden behind a green check. Beside the name: the battery and, when the Care tab has something to say, **⚠ 1** (tap it). Below: when it last cleaned and the next scheduled run. → [The header](reference/header.md)

## 5. Clean

- **Start full clean** cleans everything, as the robot's own *Clean* button would.
- **Choose …** opens the clean dialog: tap rooms in the order they should be cleaned, adjust this run's options if you like, and start. You can also tap the rooms on the map first — a bar below the map lists them and opens the dialog.

→ [Clean rooms](guides/clean-rooms.md)

## 6. Next steps

- [Look after the robot](guides/care.md) — filter, brush, station, rooms that are due.
- [Look back](guides/history.md) — what the robot did, day by day.
- [Several robots](guides/several-robots.md) — one card for all of them.
- [Options](reference/options.md) — everything the card can be told.

Something missing? [Troubleshooting](TROUBLESHOOTING.md).
