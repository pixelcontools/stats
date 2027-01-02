"""Build and write the event leaderboard (top players by eventPixels)."""

import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile

from member_data import PIXELCONS_LEADER_ID


# The running event's table, or None while no event is running. To start the next one,
# set this to Path("event_<name>.json") and add that file to EVENTS in app.js, so earlier
# tables are kept. Christmas 2026 (event_leaderboard.json) ended on January 2, 2027.
EVENT_PATH = None
TOP_N = 100


def rank_participants(profiles):
    """Everyone with event pixels, best first (ties broken by lower ID).

    Profiles with no eventPixels or 0 are left out.
    """
    return sorted(
        (p for p in profiles if (p.get("eventPixels") or 0) > 0),
        key=lambda p: (-p["eventPixels"], p["id"]),
    )


def build_leaderboard(profiles, top_n=TOP_N):
    """The table's rows: the top N participants."""
    return [
        {
            "i": p["id"],
            "n": p.get("name", ""),
            "p": p["eventPixels"],
            "l": p.get("level", 0),
            "g": p.get("guildName") or "",
        }
        for p in rank_participants(profiles)[:top_n]
    ]


def scores_reset(previous, entries, participants):
    """True when the new numbers are so much lower that the event counters were reset."""
    return (
        not entries
        or entries[0]["p"] < previous["entries"][0]["p"] / 2
        or participants < previous["participants"] / 2
    )


def write_leaderboard(profiles, scanned_through, top_n=TOP_N):
    """Write the running event's table.

    Returns None, writing nothing, if no event is running or the scores reset.
    """
    if EVENT_PATH is None:
        print("No event is running, so no event file was written.")
        return None
    entries = build_leaderboard(profiles, top_n)
    ranked = rank_participants(profiles)
    participants = len(ranked)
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
    updated = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data = {
        "lastUpdated": updated,
        # Kept by a refresh of the top players only, which moves lastUpdated
        "playersUpdated": updated,
        "scannedThrough": scanned_through,
        "profilesFound": len(profiles),
        "maxIdFound": max(p["id"] for p in profiles),
        "participants": participants,
        "entries": entries,
        # Every participant as [id, name, event pixels, guild], for the guild ranking
        "players": [
            [p["id"], p.get("name", ""), p["eventPixels"], p.get("guildName") or ""]
            for p in ranked
        ],
        "pixelconsGuild": next(
            (p.get("guildName") or "" for p in profiles if p["id"] == PIXELCONS_LEADER_ID), ""
        ),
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
