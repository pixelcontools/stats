"""Build and write the event leaderboard (top players by eventPixels)."""

import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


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


def write_leaderboard(profiles, scanned_through, top_n=TOP_N):
    entries = build_leaderboard(profiles, top_n)
    if not entries:
        raise SystemExit("No profiles with eventPixels > 0. The leaderboard was not updated.")
    data = {
        "lastUpdated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scannedThrough": scanned_through,
        "profilesFound": len(profiles),
        "maxIdFound": max(p["id"] for p in profiles),
        "participants": sum(1 for p in profiles if (p.get("eventPixels") or 0) > 0),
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
