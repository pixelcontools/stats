"""Build star_leaderboard.json: the fewest stars each player can have collected.

GeoPixels does not publish star counts. A public profile only lists the Holiday
Shop items a player has equipped right now (customizationsSet, one per slot), so
the total price of those items is a lower bound on the stars they collected.
Bought items are kept for good, so items seen in earlier scans stay counted.

The scans write this file. To rebuild it from a raw dump without the API:
    python scripts/star_data.py [path-to-users.json]
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


STAR_PATH = Path("star_leaderboard.json")

# id: (name, price in stars), copied from DECORATIONS in geopixels.net/js/userMenu.js.
# 0 stars: unlocked with event pixels or active event days instead.
ITEMS = {
    1: ("Santa Hat", 15),
    2: ("Elf Hat", 20),
    3: ("Antlers", 20),
    4: ("Holly", 25),
    5: ("Candy Cane Frame", 0),
    6: ("Golden Hat", 60),
    7: ("Wreath", 25),
    8: ("String Lights", 30),
    9: ("Icicles", 30),
    10: ("Candy Cane Border", 0),
    11: ("Golden Wreath", 90),
    12: ("Flurry", 0),
    13: ("Sparkles", 40),
    14: ("Twinkle", 40),
    15: ("Snowfall", 0),
    16: ("Starry Night", 60),
    17: ("Golden Sparkles", 60),
    18: ("Aurora", 80),
}


def build_entries(profiles, previous=()):
    """Merge equipped items into the previous entries, ranked by stars, then ID."""
    entries = {e["i"]: {**e, "items": set(e["items"])} for e in previous}
    for profile in profiles:
        equipped = {int(item) for item in profile.get("customizationsSet") or []}
        entry = entries.get(profile["id"])
        if not equipped and not entry:
            continue
        entry = entries.setdefault(profile["id"], {"i": profile["id"], "items": set()})
        entry["n"] = profile.get("name") or ""
        entry["items"] |= equipped
    for entry in entries.values():
        entry["s"] = sum(ITEMS.get(item, ("", 0))[1] for item in entry["items"])
        entry["items"] = sorted(entry["items"], key=lambda item: (-ITEMS.get(item, ("", 0))[1], item))
    return sorted(entries.values(), key=lambda e: (-e["s"], e["i"]))


def write_stars(profiles, updated=None):
    previous = []
    if STAR_PATH.exists():
        previous = json.loads(STAR_PATH.read_text(encoding="utf-8"))["entries"]
    entries = build_entries(profiles, previous)
    unknown = sorted({item for e in entries for item in e["items"]} - ITEMS.keys())
    if unknown:
        print(f"WARNING: unknown shop items {unknown}. Add them to ITEMS in scripts/star_data.py.")
    data = {
        "lastUpdated": (updated or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "items": {item: {"n": name, "s": stars} for item, (name, stars) in ITEMS.items()},
        "entries": entries,
    }
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=STAR_PATH.parent, delete=False
    ) as temp:
        temp_path = Path(temp.name)
        try:
            json.dump(data, temp, ensure_ascii=False)
            temp.close()
            temp_path.replace(STAR_PATH)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)
    return data


if __name__ == "__main__":
    raw = Path(sys.argv[1] if len(sys.argv) > 1 else "scripts/users.json")
    result = write_stars(
        json.loads(raw.read_text(encoding="utf-8")),
        datetime.fromtimestamp(raw.stat().st_mtime, timezone.utc),
    )
    ranked = sum(1 for e in result["entries"] if e["s"])
    print(f"Wrote {STAR_PATH} ({ranked} players with star items, {len(result['entries'])} with any item)")
