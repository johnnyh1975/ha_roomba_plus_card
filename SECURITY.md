# Security

## Report a vulnerability privately

Please do **not** open a public issue for a security problem. Report it
privately instead:
[Security → Report a vulnerability](https://github.com/johnnyh1975/ha_roomba_plus_card/security/advisories/new).

You get an answer within 7 days. Please give the card version, the Home
Assistant version and what someone could do with the problem.

## Supported versions

Fixes go into the newest release only (and the current beta, if there is
one). Update the card through HACS to get them.

## What the card talks to

The card runs in your browser, inside Home Assistant's frontend.

- **Home Assistant only.** It reads states through the frontend's
  connection and calls Roomba+ actions there. Its history and map details
  come from Roomba+'s own endpoints on your Home Assistant
  (`/api/roomba_plus/…`), and before Roomba+ 4.9 the plans from Roomba+'s
  schedule calendar (`/api/calendars/…`), with the login you already have.
  With the option `robot_selector_helper` it also sets the helper you name
  there to the robot shown.
- **Nothing from the internet.** It loads no scripts, fonts or images from
  other servers; its icons and texts are in the one file HACS installs.
- **Links only when you tap them**: Roomba+'s care guide (served by your
  Home Assistant) and, for a robot error or a care entry, iRobot's help
  article.
- **In your browser** (`localStorage`) it keeps, per robot, which map layers you
  switched off and the part of each map you last zoomed to, and the robot
  you last chose on a card with several. Nothing else, and nothing leaves
  the browser.

The same in machine-readable form: [`disclosure.yaml`](disclosure.yaml)
([Barkley's format](https://ha-barkley.github.io/disclosure/)).

Your robot's password, iRobot account and tokens are Roomba+'s business;
the card never sees them. Card diagnostics (⚙ → Copy for issue) contain no
addresses, passwords or coordinates.

## Releases

Each release's `roomba-plus-card.js` is built by GitHub Actions from the
tagged commit, after the full test run, with a signed build provenance. A
stable release is built only from a commit on `main`, and from 3.4.1 on,
published releases are immutable: their tag and file can't be changed.
To check a file:

```bash
gh attestation verify roomba-plus-card.js -R johnnyh1975/ha_roomba_plus_card
```

For the integration, see
[Roomba+'s security page](https://github.com/johnnyh1975/ha_roomba_plus/security).
