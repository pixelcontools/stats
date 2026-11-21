"""Read and update the permanent roster used by the stats site."""

import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


ROSTER_PATH = Path("userdata_pixelcons.json")
PIXELCONS_LEADER_ID = 1607


def load_roster(*, allow_missing=False):
    if allow_missing and not ROSTER_PATH.exists():
        return {}
    data = json.loads(ROSTER_PATH.read_text(encoding="utf-8"))
    members = data.get("members") if isinstance(data, dict) else data
    if not isinstance(members, list) or not members:
        raise ValueError(f"{ROSTER_PATH} must contain a non-empty compact member list")
    return {member["i"]: member for member in members}


def update_profile(profile, previous):
    return {
        "i": profile["id"],
        "n": profile.get("name", previous.get("n", "")),
        "l": profile.get("level", previous.get("l", 0)),
        "e": profile.get("experience", previous.get("e", 0)),
        "c": profile.get("colors", previous.get("c", "")),
    }


def merge_profiles(roster, profiles):
    reference_tag = next(
        (profile.get("guildTag") for profile in profiles if profile["id"] == PIXELCONS_LEADER_ID),
        None,
    )
    if not reference_tag:
        raise SystemExit(f"Missing the PIXELCONS reference tag from profile #{PIXELCONS_LEADER_ID}.")
    for profile in profiles:
        member_id = profile["id"]
        if member_id in roster or profile.get("guildTag") == reference_tag:
            roster[member_id] = update_profile(profile, roster.get(member_id, {}))


def write_roster(roster):
    data = {
        "lastUpdated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "members": list(roster.values()),
    }
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=ROSTER_PATH.parent, delete=False
    ) as temp:
        temp_path = Path(temp.name)
        try:
            json.dump(data, temp, ensure_ascii=False)
            temp.close()
            temp_path.replace(ROSTER_PATH)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)
