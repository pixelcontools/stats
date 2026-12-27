"""Build the all-player files for the stats site.

- global_leaderboard.json: top 100 by colors owned and by XP (no page shows it now)
- user_directory.json: every player with public socials (Global Rankings page)
- user_colors.json: every player's number of colors owned (Global Rankings page)
- user_guilds.json: every player's current guild and each guild's tag (Global
  Rankings page and the player popup)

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
USER_GUILDS_PATH = Path("user_guilds.json")
USER_COLORS_PATH = Path("user_colors.json")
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


def write_user_colors(counts, updated):
    """counts is {player ID: number of colors owned}."""
    write_json(
        USER_COLORS_PATH,
        {"lastUpdated": updated, "counts": {str(i): n for i, n in sorted(counts.items())}},
    )


def refresh_user_colors(profiles):
    """Update user_colors.json from a partial fetch; other players are kept."""
    if not USER_COLORS_PATH.exists():
        return
    data = json.loads(USER_COLORS_PATH.read_text(encoding="utf-8"))
    counts = {int(i): n for i, n in data["counts"].items()}
    counts.update((p["id"], count_colors(p)) for p in profiles)
    write_user_colors(counts, data["lastUpdated"])


def write_user_guilds(members, tags, updated):
    """members is {player ID: guild name}; tags is {guild name: tag HTML}.

    A tag is whatever HTML the guild's owner wrote. It is stored as is, so
    anything that shows it has to isolate it (see guildTagFrame in app.js).
    """
    names = sorted(set(members.values()), key=str.casefold)
    index = {name: i for i, name in enumerate(names)}
    write_json(
        USER_GUILDS_PATH,
        {
            "lastUpdated": updated,
            "guilds": [{"n": name, "t": tags.get(name, "")} for name in names],
            "users": {str(i): index[name] for i, name in sorted(members.items())},
        },
    )


def apply_guilds(members, tags, profiles):
    """Set each fetched player's current guild, or none, and that guild's tag."""
    for p in profiles:
        name = p.get("guildName")
        if name:
            members[p["id"]] = name
            tags[name] = p.get("guildTag") or ""
        else:
            members.pop(p["id"], None)


def refresh_user_guilds(profiles):
    """Update user_guilds.json from a partial fetch; other players are kept."""
    if not USER_GUILDS_PATH.exists():
        return
    data = json.loads(USER_GUILDS_PATH.read_text(encoding="utf-8"))
    tags = {guild["n"]: guild["t"] for guild in data["guilds"]}
    members = {int(i): data["guilds"][g]["n"] for i, g in data["users"].items()}
    apply_guilds(members, tags, profiles)
    write_user_guilds(members, tags, data["lastUpdated"])


def write_global(profiles, captured_at=None):
    """Write the four files. Call only with a full scan of all players."""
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
    write_user_colors({p["id"]: count_colors(p) for p in profiles}, updated)
    members, tags = {}, {}
    apply_guilds(members, tags, profiles)
    write_user_guilds(members, tags, updated)


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RAW
    with open(path, encoding="utf-8") as f:
        profiles = json.load(f)
    write_global(profiles, dump_time(path))
    print(f"Wrote {GLOBAL_PATH}, {DIRECTORY_PATH}, {USER_COLORS_PATH} and {USER_GUILDS_PATH} ({len(profiles)} players)")


if __name__ == "__main__":
    main()
