#!/usr/bin/env python3
"""Refresh tests/fixtures/homes/*.json: what the card gets from Roomba+ for recorded robots.

Roomba+ keeps recordings of real robots (ha_roomba_plus,
tests/fixtures/recordings/). This script plays some of them through the
real integration in a test Home Assistant and writes down what a
dashboard card gets there, halfway through the recording and after it:
the states, the entity registry, the answers of the REST endpoints and
of the "plan_clean" action. tests/recorded-homes.test.ts draws the card
with each of them.

Nothing in a file is written by hand or taken from a card run. The
robots' names, rooms and ids are the placeholders of the recordings.

Usage (the environment needs what the integration's own tests need, see
"Recorded robots" in CONTRIBUTING.md):

    python scripts/update_homes.py /path/to/ha_roomba_plus
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

#: One per kind of robot and of run, by the name of its recording.
NAMES = (
    "classic_600_app_no_position",
    "classic_braava_m6_rooms_one_by_one",
    "classic_combo_essential_ha_start_ends_low_battery",
    "classic_i7_plain_dock_recharge_bin_full",
    "classic_i8_clean_base_two_recharges_bin_full",
    "classic_j7_clean_base_rooms_path_blocked_recharge_b4",
    "classic_j7_stuck_then_manual_evac",
    "classic_j9_rooms_one_by_one_with_a_braava",
    "prime_combo_ha_padwash_evac",
    "prime_mini_ha_room_skipped_then_two_passes",
    "prime_x1_app_rooms_evac",
)
#: An i3+ with an iRobot account: a room map and a mission history.
ACCOUNT = "account_i3plus"

#: Not for the card, or new in every run.
LEFT_OUT = {"access_token", "attribution", "entity_picture", "guide", "guide_id", "in_zones",
            "tracking_type", "entry_id"}
#: The robot's own messages once more, for bug reports.
RAW = "_raw_state"

COPY = "test_card_homes_tmp.py"


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    checkout = Path(argv[1]).resolve()
    out = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "homes"
    out.mkdir(parents=True, exist_ok=True)
    copy = checkout / "tests" / COPY
    shutil.copy(__file__, copy)
    try:
        code = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", str(copy)],
            cwd=checkout, env={**os.environ, "CARD_HOMES_OUT": str(out)}, check=False,
        ).returncode
    finally:
        copy.unlink()
    if code == 0:
        kept = {f"{n}.{w}.json" for n in NAMES for w in ("during", "after")} | {f"{ACCOUNT}.after.json"}
        for old in out.glob("*.json"):
            if old.name not in kept:
                old.unlink()
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))

# From here on: the copy that pytest runs inside the integration's checkout.

from datetime import UTC, datetime  # noqa: E402
from types import SimpleNamespace  # noqa: E402
from typing import Any  # noqa: E402

import pytest  # noqa: E402
from homeassistant.helpers import entity_registry as er  # noqa: E402

from custom_components.roomba_plus import api_views as views  # noqa: E402
from tests.entity_values import PRIME_SKUS, enable_every_entity, load_recording  # noqa: E402
from tests.fake_irobot_cloud import i3plus_cloud, idle_on_the_i3plus_map  # noqa: E402
from tests.replay import PrimeReplay, Replay  # noqa: E402

OUT = Path(os.environ["CARD_HOMES_OUT"])
VERSION = json.loads(Path(views.__file__).with_name("manifest.json").read_text("utf-8"))["version"]
PLATFORMS = (
    "binary_sensor", "button", "calendar", "device_tracker", "event", "image", "select", "sensor",
    "switch", "todo", "vacuum",
)
ENTRY = "recorded_entry"


async def _rest(view: Any, hass: Any, query: dict[str, str], *args: str) -> dict[str, Any]:
    request = SimpleNamespace(app={"hass": hass}, query=query, headers={}, method="GET", path="/")
    answer = await view().get(request, *args)
    return {"status": answer.status, "body": json.loads(answer.body)}


def _robot(reported: dict[str, Any], generation: str) -> dict[str, Any]:
    """What the robot says it is: `cap.oMode` has the bits 2 vacuum, 4 mop,
    32 vacuum and mop in one go. Prime recordings have it in a shadow."""
    return {"generation": generation, "sku": str(reported.get("sku") or "")[:1],
            "operating_modes": (reported.get("cap") or {}).get("oMode")}


async def _write(name: str, hass: Any, entry: Any, now: float, robot: dict[str, Any],
                 rooms: list[str]) -> None:
    entities, states = {}, {}
    for e in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id):
        state = hass.states.get(e.entity_id)
        if state is None or e.entity_id.endswith(RAW):
            continue
        entities[e.entity_id] = {"translation_key": e.translation_key, "platform": e.platform}
        states[e.entity_id] = {
            "state": state.state,
            "attributes": {k: v for k, v in state.attributes.items() if k not in LEFT_OUT},
            "last_changed": state.last_changed, "last_updated": state.last_updated,
        }
    eid = entry.entry_id
    rest = {
        "summary": await _rest(views.MissionHistoryView, hass, {"format": "summary", "days": "28"}, eid),
        "records": await _rest(views.MissionHistoryView, hass, {"format": "records", "days": "28"}, eid),
        "hazards": await _rest(views.MissionHistoryView, hass, {"format": "hazards", "days": "90"}, eid),
        "household": await _rest(views.HouseholdSummaryView, hass, {"days": "28"}),
        "schedules": await _rest(views.SchedulesView, hass, {}, eid),
        "explain": {}, "map": {}, "path": {},
    }
    for mission in (rest["records"]["body"] or [])[-3:]:
        mid = str(mission["id"])
        rest["explain"][mid] = await _rest(views.ExplainMissionView, hass, {}, eid, mid)
        rest["map"][mid] = await _rest(views.MissionMapJsonView, hass, {}, eid, mid)
        if (number := mission.get("n_mssn")) is not None:
            rest["path"][str(number)] = await _rest(views.MissionPathView, hass, {}, eid, str(number))
    plan = None
    if rooms:
        vacuum = next(i for i in states if i.startswith("vacuum."))
        plan = await hass.services.async_call(
            "roomba_plus", "plan_clean", {"entity_id": vacuum, "room_name": rooms},
            blocking=True, return_response=True)
    home = {"recording": name.split(".")[0], "integration_version": VERSION, "now": now,
            "robot": robot,
            "states": states, "entities": entities, "rest": rest, "plan_clean": plan}
    text = json.dumps(home, default=lambda v: v.isoformat() if hasattr(v, "isoformat") else str(v),
                      ensure_ascii=False, sort_keys=True).replace(eid, ENTRY)
    # One entity a line: small, and a change still reads as a diff.
    home = json.loads(text)
    lines = []
    for key, value in home.items():
        if key in ("states", "entities"):
            inner = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in value.items())
            lines.append(f' "{key}": {{\n{inner}\n }}')
        else:
            lines.append(f' "{key}": {json.dumps(value, ensure_ascii=False)}')
    (OUT / f"{name}.json").write_text("{\n" + ",\n".join(lines) + "\n}\n", "utf-8")


@pytest.mark.parametrize("name", NAMES)
async def test_recording(name: str, hass: Any, monkeypatch: Any, freezer: Any,
                         enable_custom_integrations: Any) -> None:
    recording = load_recording(f"{name}.json")
    enable_every_entity(monkeypatch)
    freezer.move_to(datetime.fromisoformat(recording["started_at"]).astimezone(UTC))
    messages = recording["messages"]
    half, end = len(messages) // 2, float(messages[-1]["t"])
    kind = _robot({**recording["initial"], "sku": recording["robot"]["sku_prefix"]},
                  recording["robot"]["generation"])
    if recording["robot"]["generation"] == "prime":
        prime = PrimeReplay(hass, monkeypatch)
        sku = PRIME_SKUS[str(recording["robot"]["sku_prefix"]).lower()]
        entry = await prime.setup_from(recording, sku=sku, platforms=PLATFORMS)
        await prime.play({**recording, "messages": messages[:half]}, freezer=freezer)
        await _write(f"{name}.during", hass, entry, prime.clock.time(), kind, [])
        await prime.play(recording, freezer=freezer, start=half)
        await prime.run_timers_until(end + 90, freezer)
        await _write(f"{name}.after", hass, entry, prime.clock.time(), kind, [])
        await prime.unload()
        return
    robot = Replay(hass, monkeypatch)
    entry = await robot.setup_from(recording, platforms=PLATFORMS)
    await robot.play({**recording, "messages": messages[:half]}, freezer=freezer)
    await _write(f"{name}.during", hass, entry, robot.clock.time(), kind, [])
    await robot.play({**recording, "messages": messages[half:]}, freezer=freezer)
    # As tests/entity_values.py plays to the end: some recordings stop
    # before the robot has said a second time that it is done.
    last = [m["reported"]["cleanMissionStatus"] for m in messages
            if "cleanMissionStatus" in m["reported"]][-1]
    for repeat in (1, 2, 3):
        await robot.run_timers_until(end + 30 * repeat, freezer)
        await robot.at(end + 30 * repeat, {"cleanMissionStatus": last})
    await _write(f"{name}.after", hass, entry, robot.clock.time(), kind, [])
    await robot.unload()


async def test_account(hass: Any, monkeypatch: Any, freezer: Any, enable_custom_integrations: Any,
                       aioclient_mock: Any) -> None:
    cloud = i3plus_cloud()
    cloud.install(aioclient_mock)
    enable_every_entity(monkeypatch)
    now = 1787563545
    freezer.move_to(datetime.fromtimestamp(now, UTC))
    robot = Replay(hass, monkeypatch)
    robot.clock.epoch = float(now)
    entry = await robot.setup(idle_on_the_i3plus_map(), cloud=cloud, platforms=PLATFORMS)
    await robot.run_timers_until(120, freezer)
    rooms = next(s.attributes["options"] for s in hass.states.async_all("select")
                 if "_cloud_zone_" in s.entity_id)
    await _write(f"{ACCOUNT}.after", hass, entry, robot.clock.time(), _robot(idle_on_the_i3plus_map(), "classic"), rooms[:2])
    await robot.unload()
