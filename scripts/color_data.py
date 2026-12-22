"""Build color_leaderboard.json (top 100 of all players by colors owned).

fetch_users.py and update_data.py write this file automatically. To rebuild it
from an existing raw dump, with no API calls:
    python scripts/color_data.py [path-to-users.json]
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


COLOR_PATH = Path("color_leaderboard.json")
DEFAULT_RAW = "scripts/users.json"
TOP_N = 100


def count_colors(profile):
    """Count distinct colors; a few profiles list the same color twice."""
    return len({c.strip() for c in (profile.get("colors") or "").split(",") if c.strip()})


def dump_time(path):
    """When a raw dump was captured (its modification time)."""
    return datetime.fromtimestamp(Path(path).stat().st_mtime, timezone.utc)


def write_color_leaderboard(profiles, captured_at=None, top_n=TOP_N):
    """Rank by colors owned (ties broken by lower ID) and write the top N."""
    ranked = sorted(
        ((count_colors(p), p) for p in profiles),
        key=lambda item: (-item[0], item[1]["id"]),
    )
    entries = [
        {
            "i": p["id"],
            "n": p.get("name", ""),
            "c": count,
            "l": p.get("level", 0),
            "g": p.get("guildName") or "",
        }
        for count, p in ranked[:top_n]
        if count > 0
    ]
    if not entries:
        raise SystemExit("No profiles with colors. The color leaderboard was not updated.")
    captured_at = captured_at or datetime.now(timezone.utc)
    data = {
        "lastUpdated": captured_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "profilesFound": len(profiles),
        "entries": entries,
    }
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=COLOR_PATH.parent, delete=False
    ) as temp:
        temp_path = Path(temp.name)
        try:
            json.dump(data, temp, ensure_ascii=False)
            temp.close()
            temp_path.replace(COLOR_PATH)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)
    return data


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RAW
    with open(path, encoding="utf-8") as f:
        profiles = json.load(f)
    data = write_color_leaderboard(profiles, dump_time(path))
    print(f"Wrote {COLOR_PATH} ({len(data['entries'])} entries from {len(profiles)} profiles)")


if __name__ == "__main__":
    main()
