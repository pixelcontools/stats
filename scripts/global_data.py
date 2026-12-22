"""Build the all-player files for the stats site.

- global_leaderboard.json: top 100 by colors owned and by XP (Global tab)
- user_directory.json: every player with public socials (Users tab)

fetch_users.py and update_data.py write these automatically. To rebuild them
from an existing raw dump, with no API calls:
    python scripts/global_data.py [path-to-users.json]
"""

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


GLOBAL_PATH = Path("global_leaderboard.json")
DIRECTORY_PATH = Path("user_directory.json")
DEFAULT_RAW = "scripts/users.json"
TOP_N = 100
# Column order of each user_directory.json row; app.js reads rows by these names.
DIRECTORY_FIELDS = {
    "id": "id",
    "name": "name",
    "level": "level",
    "xp": "experience",
    "joined": "firstSeen",
    "discord": "discordUser",
    "x": "xUser",
    "reddit": "redditUser",
}


def count_colors(profile):
    """Count distinct colors; a few profiles list the same color twice."""
    return len({c.strip() for c in (profile.get("colors") or "").split(",") if c.strip()})


def dump_time(path):
    """When a raw dump was captured (its modification time)."""
    return datetime.fromtimestamp(Path(path).stat().st_mtime, timezone.utc)


def rank(profiles, score, key, top_n=TOP_N):
    """Top N by score, ties broken by lower ID, players with 0 left out."""
    scored = sorted(((score(p), p) for p in profiles), key=lambda s: (-s[0], s[1]["id"]))
    return [
        {
            "i": p["id"],
            "n": p.get("name") or "",
            key: value,
            "l": p.get("level", 0),
            "g": p.get("guildName") or "",
        }
        for value, p in scored[:top_n]
        if value > 0
    ]


def clean(value):
    """Trim text, and drop email addresses typed into a social field."""
    if not isinstance(value, str):
        return value or 0
    value = value.strip()
    return "" if re.search(r"[^\s@]+@[^\s@]+\.[^\s@]+", value) else value


def write_json(path, data):
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temp:
        temp_path = Path(temp.name)
        try:
            json.dump(data, temp, ensure_ascii=False, separators=(",", ":"))
            temp.close()
            temp_path.replace(path)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)


def write_global(profiles, captured_at=None):
    """Write both files. Call only with a full scan of all players."""
    colors = rank(profiles, count_colors, "c")
    xp = rank(profiles, lambda p: p.get("experience") or 0, "e")
    if not colors or not xp:
        raise SystemExit("No profiles with colors or XP. The global files were not updated.")
    updated = (captured_at or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")
    write_json(
        GLOBAL_PATH,
        {"lastUpdated": updated, "profilesFound": len(profiles), "colors": colors, "xp": xp},
    )
    ordered = sorted(profiles, key=lambda p: (-(p.get("experience") or 0), p["id"]))
    rows = []
    for p in ordered:
        rows.append([clean(p.get(source)) for source in DIRECTORY_FIELDS.values()])
    write_json(
        DIRECTORY_PATH,
        {"lastUpdated": updated, "fields": list(DIRECTORY_FIELDS), "users": rows},
    )


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RAW
    with open(path, encoding="utf-8") as f:
        profiles = json.load(f)
    write_global(profiles, dump_time(path))
    print(f"Wrote {GLOBAL_PATH} and {DIRECTORY_PATH} ({len(profiles)} players)")


if __name__ == "__main__":
    main()
