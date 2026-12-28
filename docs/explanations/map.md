[Roomba+ Card](../../README.md) › [Documentation](../README.md) › How the map is drawn

# How the map is drawn

**Applies to:** all robots with a room map. → [Use the map](../guides/map.md) for what you can do with it.

## Two layers, one frame

The **picture** is the integration's room map (`image.<robot>_rooms_map`): a square of 600 × 600 pixels with the rooms, walls and, on Prime robots, the live layers. The card does not draw rooms itself.

The **card's layer** lies on top: the rooms you can tap, their labels, and on Classic robots the coverage, stuck spots, doors, furniture and the robot. Everything in this layer is placed with one transform, from calibration points the integration publishes with the picture. That way a label sits in its room and the robot on the floor it stands on, however the card is sized.

When you zoom, picture and layer are made larger together, so everything stays where it belongs. The labels are placed anew for the larger map and keep their size.

The square is cut to the rooms with a small margin, so a long, narrow home is not a strip in a large square. The map takes at most 70 % of the screen's height.

## Whose coordinates

A Classic robot measures its way in its own coordinates, starting at the dock. The iRobot cloud's room map uses other coordinates. The integration matches the two after a few missions; until then the room map carries `alignment_pending`.

| The map is | The card draws |
|---|---|
| Prime | Rooms and labels; the picture carries the rest |
| Classic, matched | Rooms, labels, coverage, stuck spots, doors, furniture, robot |
| Classic, not yet matched | Rooms and labels; the coverage view below with a note |

A Smart Map robot that does not report its own position (i series on older firmware, S9+, i3) is asked for it by the integration. From Roomba+ 4.8 every position, the coverage and the room map carry a `frame`: `pose` (the robot's own, the matched map's) or `cloud_map`. The card draws a position only on a map in the same frame. Before the map is matched, the robot and the coverage stay off it. Before 4.8 there is no `frame`; the card then draws only the positions a robot reports itself.

Where something cannot be placed safely, the card leaves it out. A marker in the wrong room is worse than no marker.

## Labels that fit

The card works out, for every label, the richest form that fits: name and area, the name alone, or only the room's icon (a dot without one). A form fits if it is no wider than its room and touches no label placed before it. Picked rooms go first, then larger rooms. A label at the edge moves inwards.

Widths are estimated from the text, without measuring it in the browser, and the estimate errs wide. A label shortened when it would just have fitted costs less than one running off the map. The estimate gives the same result on every update, so labels do not jump.

## Colours

- **The background** is your theme's card colour. From integration 4.7 the picture is transparent outside the rooms, so the map lies on the card; older integrations bring their own dark background in the picture.
- **The coverage** is drawn as it is, at three quarters strength. It steps back while you pick rooms.
- **Picked rooms** take their colours from the theme, chosen so the name and the number read at a contrast of at least 4.5 : 1 on any theme.
- **The robot** is a dark disc with a white ring and a halo, in no colour the coverage uses.
