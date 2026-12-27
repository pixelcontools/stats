"""Build and write the event leaderboard (top players by eventPixels)."""

import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


# The current event's table (Christmas 2026). For a new event, point this at a new
# event_<name>.json and add it to EVENTS in app.js, so earlier tables are kept.
EVENT_PATH = Path("event_leaderboard.json")
TOP_N = 100


def build_leaderboard(profiles, top_n=TOP_N):
    """Rank profiles by eventPixels (ties broken by lower ID) and keep the top N.

    Profiles with no eventPixels or 0 are left out.
    """
    ranked = sorted(
        (p for p in profiles if (p.get("eventPixels") or 0) > 0),
        key=lambda p: (-p["eventPixels"], p["id"]),
    )
    return [
        {
            "i": p["id"],
            "n": p.get("name", ""),
            "p": p["eventPixels"],
            "l": p.get("level", 0),
            "g": p.get("guildName") or "",
        }
        for p in ranked[:top_n]
    ]


def scores_reset(previous, entries, participants):
    """True when the new numbers are so much lower that the event counters were reset."""
    return (
        not entries
        or entries[0]["p"] < previous["entries"][0]["p"] / 2
        or participants < previous["participants"] / 2
    )


def write_leaderboard(profiles, scanned_through, top_n=TOP_N):
    """Write the current event's table. Returns None, writing nothing, if scores reset."""
    entries = build_leaderboard(profiles, top_n)
    participants = sum(1 for p in profiles if (p.get("eventPixels") or 0) > 0)
    if EVENT_PATH.exists():
        previous = json.loads(EVENT_PATH.read_text(encoding="utf-8"))
        if previous["entries"] and scores_reset(previous, entries, participants):
            print(
                f"WARNING: {EVENT_PATH} was kept as it is: event scores are far lower than in "
                "it, so that event has ended or a new one has started. For a new event, set "
                "EVENT_PATH to a new file."
            )
            return None
    if not entries:
        raise SystemExit("No profiles with eventPixels > 0. The leaderboard was not updated.")
    data = {
        "lastUpdated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scannedThrough": scanned_through,
        "profilesFound": len(profiles),
        "maxIdFound": max(p["id"] for p in profiles),
        "participants": participants,
        "entries": entries,
    }
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=EVENT_PATH.parent, delete=False
    ) as temp:
        temp_path = Path(temp.name)
        try:
            json.dump(data, temp, ensure_ascii=False)
            temp.close()
            temp_path.replace(EVENT_PATH)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)
    return data
