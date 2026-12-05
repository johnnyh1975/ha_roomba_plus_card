[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Known limitations

# Known limitations

What the card does not do yet, or cannot do, and why. Each item says which robots it applies to.

## The map

**No zoom or pan.** **Applies to:** all robots with a room map. The map scales with the card and takes at most 70 % of the screen's height. On a large home and a small phone the labels shorten to icons. → [Labels](../guides/map.md#labels)

**Keep-out zones and learned obstacles are not on the room map.** **Applies to:** Classic robots. The integration publishes them in coordinates the card cannot yet place safely on the room map. Stuck spots are on the map; a keep-out zone shows as a 🚫 pin at its centre in the coverage view, not as its outline.

**Robot and coverage are missing for some Smart Map robots.** **Applies to:** i series on older firmware, S9+, i3. Such a robot does not report its own position; the integration asks for it and gets cloud-map coordinates the card cannot place. → [How the map is drawn](map.md#whose-coordinates)

**Doors and furniture on a 900.** **Applies to:** 900 series. Only once the integration has matched the robot's map to its position data, which does not happen on every 900.

**A room with an alias cannot be tapped on the map.** **Applies to:** Classic robots with integration older than 4.2.20, which names such a room differently on the map and in the room select. Choose it in the clean dialog, or update the integration.

## Cleaning

**Smart scrub on Prime is unconfirmed.** **Applies to:** Prime robots that mop. The card offers it where the integration does; the integration has not yet seen it confirmed on a robot.

**Favorites need the cloud.** **Applies to:** Classic robots. The iRobot-app favorites come from the cloud.

**No estimate before integration 4.6.** **Applies to:** all robots. The clean dialog's "about 28 min" comes from the integration's `plan_clean`.

## History

**The room order of past missions.** **Applies to:** all robots. A day's detail shows the order of the rooms only for the most recent mission. Older missions show each room's coverage, not the order.

**Routes appear a little later.** **Applies to:** Classic robots. The number that ties a mission to its route arrives with the cloud's data, so a mission may get its **Route** button some time after it appears, and never without the cloud.

## The card

**It does not remember the robot you chose.** **Applies to:** cards with several robots. After a reload the card starts with the first robot again. The map layers you switched off are remembered.

**Seven of eight languages are first drafts.** **Applies to:** all robots. → [Languages](../reference/languages.md)

**Bubble Card and Mushroom styles.** **Applies to:** all robots. The card follows a theme's standard variables, not Bubble Card's or Mushroom's own; its buttons keep their own shape. → [Themes](../guides/dashboards.md#themes)
