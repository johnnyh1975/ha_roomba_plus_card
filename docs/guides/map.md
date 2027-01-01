[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Use the map

# Use the map

The **Map** tab shows the integration's room map (`image.<robot>_rooms_map`) with the card's own layer of rooms, labels and markers on top. It is hidden with `mode: companion`, where a separate map card does this job. → [Dashboards](dashboards.md#a-separate-map-card)

## Pick rooms

**Applies to:** Classic Smart Map robots with the iRobot cloud, and Prime robots.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/map-picked-dark.png">
  <img src="../images/map-picked-light.png" alt="Kitchen and Hallway picked on the map as 1 and 2; the bar below the map: Selected 1 Kitchen 2 Hallway, × and Clean …" width="420">
</picture>

Tap the rooms in the order they should be cleaned. A picked room becomes a pill with its number; the coverage steps back so the picked rooms stand out. The bar below the map lists them — **×** clears the choice, **Clean …** opens the clean dialog with them, where you can change the order, set this run's options and start. The bar never starts on its own. → [Clean rooms](clean-rooms.md)

Room labels are buttons: with a keyboard, Tab reaches them and Enter picks them.

## Zoom

**Applies to:** all robots with a map.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/map-narrow-dark.png">
  <img src="../images/map-whole-light.png" alt="The whole map on a 320 px phone: the bathroom shows only its icon" width="320">
</picture>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/map-zoomed-dark.png">
  <img src="../images/map-zoomed-light.png" alt="The map of a 320 px phone at a good twice its size: the bathroom, only an icon before, now has its name; below it the buttons for the whole map, − and +" width="320">
</picture>

| | Zoom | Move | Back to the whole map |
|---|---|---|---|
| Phone, tablet | two fingers, or **−** and **+** below the map | two fingers | the button beside **−**, or a double tap beside the rooms |
| Mouse, trackpad | **−** and **+**, or Ctrl + wheel (in most browsers also a pinch on the trackpad) | drag | the button beside **−**, or a double click beside the rooms |
| Keyboard | **−** and **+** | the arrow keys, from a zoom button or a room | the button beside **−** |

One finger scrolls the page, also on a zoomed map. Labels keep their size, so a room that only had its icon shows its name, then its area, once they fit. The map goes up to four times its size; the room map's picture has 600 × 600 pixels, the coverage picture 400 × 400, and neither gets sharper by zooming.

The card remembers the part you looked at in this browser, for each robot and each of its floors. It tells floors apart by their rooms: two floors that have the same number of rooms and no room names share one part.

## Layers

**Applies to:** Classic robots whose map the integration has matched to the robot's own position data. Prime robots draw their live layers into the picture itself.

| Layer | What it shows |
|---|---|
| Coverage | Where the robot has cleaned: brighter blue more often, dark blue rarely |
| Stuck spots | Places the robot got stuck repeatedly (📍); tap one for how often and when |
| Doors & furniture | Doors the robot passes through (🚪) and furniture it may have found; tap one for what is known about it |
| Robot | Where the robot is — a dark disc with a white ring, above everything else |

What you tap is explained in a line below the map; a second tap closes it. The chips below the map switch layers off and on. The card remembers your choice per robot in this browser.

A Smart Map robot that does not report its own position (i series on older firmware, S9+, i3) is asked for it by the integration. From Roomba+ 4.8 the integration says which frame such a position is in, and once the map is matched the card draws the robot and the coverage as for any other robot. Before 4.8 it draws neither, because it cannot place them safely; the coverage is still in History. → [How the map is drawn](../explanations/map.md)

## Labels

**Applies to:** all robots with a room map.

Each label shows as much as fits — name and area, the name alone, or only the room's icon (a dot without one). A short label still names its room on hover and to screen readers. Picked rooms keep their number first; a label at the edge moves inwards instead of being cut off.

<img src="../images/map-narrow-dark.png" alt="The card on a 320 px phone in a dark theme: labels without areas, the bathroom only as its icon" width="320">

`map_room_labels: name` never shows the area; `none` shows no labels at all — the rooms can still be tapped and name themselves on hover. → [Options](../reference/options.md)

## Floors

**Applies to:** Prime robots with more than one map.

A **Floor** menu above the map picks which map is shown — *follow the robot* or a named floor. The clean dialog offers the rooms of the floor the robot is on.

## Without a room map

**Applies to:** Classic robots without the iRobot cloud, the 900 series, robots whose map the integration has not drawn yet.

The tab shows the coverage view instead: the coverage map from the robot's own position data with stuck spots and, once the integration has learned them, room outlines you can tap. A Classic map that is not yet matched to the robot's position shows the room map first and the coverage view below it, with a note.
