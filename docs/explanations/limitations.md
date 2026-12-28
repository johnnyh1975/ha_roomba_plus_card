[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Known limitations

# Known limitations

What the card does not do yet, or cannot do, and why. Each item says which robots it applies to.

## The map

**Zoomed in, the picture gets soft.** **Applies to:** all robots with a map. The integration's room map has 600 × 600 pixels, its coverage picture 400 × 400, so the map stops at four times its size. The rooms' outlines and labels stay sharp. → [Zoom](../guides/map.md#zoom)

**Keep-out zones and learned obstacles are not on the room map.** **Applies to:** Classic robots. The integration publishes them in coordinates the card cannot yet place safely on the room map. Stuck spots are on the map; a keep-out zone shows as a 🚫 pin at its centre in the coverage view, not as its outline.

**Robot and coverage are missing for some Smart Map robots.** **Applies to:** i series on older firmware, S9+, i3 — with Roomba+ before 4.8, or before the map is matched. Such a robot does not report its own position; the integration asks for it, and until the map is matched the answer is in the cloud map's coordinates. → [How the map is drawn](map.md#whose-coordinates)

**Doors and furniture on a 900.** **Applies to:** 900 series. Only once the integration has matched the robot's map to its position data, which does not happen on every 900.

## Cleaning

**Smart scrub on Prime is unconfirmed.** **Applies to:** Prime robots that mop. The card offers it where the integration does; the integration has not yet seen it confirmed on a robot.

**Favorites need the cloud.** **Applies to:** Classic robots. The iRobot-app favorites come from the cloud.

**No estimate before integration 4.6.** **Applies to:** all robots. The clean dialog's "about 28 min" comes from the integration's `plan_clean`.

## History

**The room order of past missions.** **Applies to:** all robots. A day's detail shows the order of the rooms only for the most recent mission. Older missions show each room's coverage, not the order.

**Routes appear a little later.** **Applies to:** Classic robots. The number that ties a mission to its route arrives with the cloud's data, so a mission may get its **Route** button some time after it appears, and never without the cloud.

## The card

**It remembers the robot you chose in this browser only.** **Applies to:** cards with several robots. Your phone and your desktop each open with their own last choice, and a private window with the first robot. With `robot_selector_helper` the helper decides instead.

**Seven of eight languages are first drafts.** **Applies to:** all robots. → [Languages](../reference/languages.md)

**Bubble Card and Mushroom styles.** **Applies to:** all robots. In their look (`look`) the card takes their buttons, chips and icon circles, not their fonts, spacing or animations, and it stays one card with tabs — it does not become a Bubble Card pop-up or Mushroom cards. `auto` recognises their look only by a theme's variables. With card-mod you set the card's own variables; other selectors depend on its inner structure. → [Themes](../guides/dashboards.md#themes)
