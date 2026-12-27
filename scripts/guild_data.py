"""Build guild_leaderboard.json for the stats site's Guilds tab.

GeoPixels' public guild search (one request, no sign-in) gives each listed
guild's XP, member count and member limit. Guilds it leaves out of search still
show on player profiles, so their member counts come from the raw profile dump
and their XP is left empty. GeoPixels publishes no creation date for guilds.

fetch_users.py runs this at the end of a full scan. To refresh guilds on their
own, using the profiles from the last scan:
    python scripts/guild_data.py [path-to-users.json]

Requires: requests  (pip install requests)
"""

import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from global_data import DEFAULT_RAW, write_json
from member_data import PIXELCONS_LEADER_ID


GUILD_PATH = Path("guild_leaderboard.json")
SEARCH_URL = "https://geopixels.net/SearchGuilds"


def fetch_guilds():
    """All guilds GeoPixels lists in guild search (an empty filter matches all)."""
    import requests

    response = requests.post(SEARCH_URL, json={"filter": ""}, timeout=30)
    response.raise_for_status()
    return response.json()


def build_guilds(listed, profiles):
    """One row per guild: n=name, m=members, c=member limit, x=guild XP, j=join
    setting (0 closed, 1 apply, 2 open), o=owner IDs, p=PIXELCONS. Guild messages
    are free text written by owners and are deliberately not published.

    Unlisted guilds have c and x set to None and no j. Rows are ordered by XP,
    then members.
    """
    rows = [
        {
            "n": guild["Name"],
            "m": int(guild["MemberCount"]),
            "c": int(guild["MaxMembers"]),
            "x": int(guild["Experience"]),
            "j": int(guild["Acceptance"]),
        }
        for guild in listed
    ]
    names = {row["n"] for row in rows}
    counts = Counter(p["guildName"] for p in profiles if p.get("guildName"))
    rows += [{"n": n, "m": m, "c": None, "x": None} for n, m in counts.items() if n not in names]
    ours = next((p.get("guildName") for p in profiles if p["id"] == PIXELCONS_LEADER_ID), None)
    owners = {}
    for p in profiles:
        if p.get("isGuildOwner") and p.get("guildName"):
            owners.setdefault(p["guildName"], []).append(p["id"])
    for row in rows:
        if row["n"] in owners:
            row["o"] = sorted(owners[row["n"]])
        if row["n"] == ours:
            row["p"] = True
    rows.sort(key=lambda r: (r["x"] is None, -(r["x"] or 0), -r["m"], r["n"].casefold()))
    return rows


def write_guilds(profiles):
    """Fetch the guild list and write the file. Raises without writing if it looks wrong."""
    listed = fetch_guilds()
    previous = 0
    if GUILD_PATH.exists():
        old = json.loads(GUILD_PATH.read_text(encoding="utf-8"))
        previous = sum(row["x"] is not None for row in old["guilds"])
    if not isinstance(listed, list) or not listed or len(listed) < previous / 2:
        found = len(listed) if isinstance(listed, list) else 0
        raise ValueError(f"guild search returned {found} guilds, expected about {previous}")
    rows = build_guilds(listed, profiles)
    updated = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    write_json(GUILD_PATH, {"lastUpdated": updated, "guilds": rows})
    return rows


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RAW
    with open(path, encoding="utf-8") as f:
        profiles = json.load(f)
    rows = write_guilds(profiles)
    unlisted = sum(row["x"] is None for row in rows)
    print(f"Wrote {GUILD_PATH} ({len(rows)} guilds, {unlisted} without XP)")


if __name__ == "__main__":
    main()
