# Roomba+ Card

[![HACS](https://img.shields.io/badge/HACS-Custom-orange.svg)](https://github.com/hacs/integration)
[![Version](https://img.shields.io/badge/version-3.6-blue.svg)](https://github.com/johnnyh1975/ha_roomba_plus_card/releases)
[![Open in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=johnnyh1975&repository=ha_roomba_plus_card&category=plugin)

A dashboard card for iRobot robots in Home Assistant, made for the [Roomba+ integration](https://github.com/johnnyh1975/ha_roomba_plus). It says in one sentence how the robot is, cleans the rooms you tap in the order you tap them, and keeps the map, the history and the robot's care one tap away.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-picked-dark.png">
  <img src="docs/images/map-picked-light.png" alt="The card on a phone: the robot is docked, Kitchen and Hallway are picked on the map as 1 and 2, the bar below the map offers to clean them" width="420">
</picture>

## What it does

- **Says how the robot is** — a problem first, then a start that would not go (bin full, a blocked start), then what it is doing; battery, next run and what needs care beside it. → [The header](docs/reference/header.md)
- **Cleans rooms in your order** — tap rooms on the map or in the clean dialog; they are cleaned in that order, with options for this run only and an estimate of how long it takes. Favorites and the integration's suggestions are in the same place. A room can be skipped while the robot cleans. → [Clean rooms](docs/guides/clean-rooms.md)
- **Shows the home** — the integration's room map with coverage, stuck spots, doors and the robot, on your theme's colours, with labels that fit, and zoom for a closer look. → [The map](docs/guides/map.md)
- **Keeps track** — what the last run did, with a button for the rooms it left out, and four weeks of missions in a calendar, each day with its runs, routes and coverage. → [History](docs/guides/history.md)
- **Keeps the robot in shape** — what is due, from the integration's maintenance model, marked done with two taps; parts, care tasks, the station. → [Care](docs/guides/care.md)
- **Plans cleanings** — when the robot cleans by itself, like a phone's alarm list; with Roomba+ 4.9 plans change here — time and days, and on Prime rooms, how often, wetness and name — and new plans are made here. → [Plan cleanings](docs/guides/plans.md)
- **Several robots** — one card with a robot switcher and all robots at a glance. → [Several robots](docs/guides/several-robots.md)

Every iRobot robot the integration supports: Classic robots (600, 900, i, s, j series, Braava jet m6) and Prime robots (Combo 205/405/505, Max 705 and others). The card finds out what your robot can do; there is nothing to set per model. It speaks the language of your Home Assistant profile (eight languages).

## Requirements

- Home Assistant **2025.5** or later
- [Roomba+](https://github.com/johnnyh1975/ha_roomba_plus) **4.5** or later (its maintenance model feeds the Care tab) — **4.6** for the time estimate and the room order while cleaning, **4.7** for maps that take your theme's background, **4.9** to change plans in the Plan tab, **4.9.1** to skip a room on a Classic robot, to clean the rooms the last run left out, and for two cleanings on one day

The card checks both when it loads and says so at the top if one is older.

## Install

**HACS:** HACS → ⋮ → *Custom repositories* → add `https://github.com/johnnyh1975/ha_roomba_plus_card` as *Dashboard* → download → reload the browser.

**By hand:** copy `dist/roomba-plus-card.js` to `config/www/`, then add it under *Settings → Dashboards → ⋮ → Resources* as `/local/roomba-plus-card.js` (JavaScript module).

## Add the card

In a dashboard: *Edit → Add card → Roomba+ Card*. The editor offers only Roomba+ robots. Or in YAML:

```yaml
type: custom:roomba-plus-card
entity: vacuum.downstairs
```

That is all it needs. [Getting started](docs/getting-started.md) walks through the first clean; [Options](docs/reference/options.md) lists everything else.

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Install, add the card, first clean |
| [Documentation index](docs/README.md) | Guides, reference and background, by what you want to do |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Something is missing or looks wrong |
| [Upgrading](docs/UPGRADING.md) | What changed for you in each version |
| [Release notes](release-notes/) | Everything that changed, version by version |

<p>
  <img src="docs/images/dialog-rooms.png" alt="The clean dialog with three rooms in order and the options for this run" width="260">
  <img src="docs/images/care.png" alt="The Care tab with filter, brush, battery and overdue rooms" width="260">
  <img src="docs/images/history-left-out.png" alt="The History tab: the last run with the battery, how much of each room was covered and a button for the room it left out; below, four weeks of missions as a calendar" width="260">
</p>

The pictures are made from the card itself with an invented home (`npm run docs:screenshots`), so they always show the card as it is.

## Contributing

Issues and pull requests are welcome — say which robot you have (model, Classic or Prime) and which versions of the card and the integration. **⚙ → Card diagnostics → Copy for issue** puts the useful part on your clipboard.

```bash
npm install
npm run build             # dist/roomba-plus-card.js
npm test                  # unit and component tests (vitest)
npm run test:e2e          # the built card in Chromium and WebKit (Playwright)
npm run docs:reference    # docs/reference/options.md from the editor
npm run docs:screenshots  # docs/images from the built card
```

The card renders with [lit-html](https://lit.dev). Parts of it come from [Better Xiaomi Vacuum Map Card](https://github.com/Igloczek/lovelace-better-xiaomi-vacuum-map-card) (MIT) — see [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).

## License

MIT
