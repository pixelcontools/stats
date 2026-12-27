"""
Transform a raw API dump (users.json) into the compact userdata_pixelcons.json
consumed by the stats site.

Useful when you already have a raw dump and want to reprocess PIXELCONS
membership without re-fetching from the API.

Generate the raw dump first with:
    python scripts/fetch_users.py --save-raw

Then run this script (defaults to scripts/users.json):
    python scripts/update_data.py
    python scripts/update_data.py <path-to-users.json>   # custom path
"""
import json
import sys
import os
from global_data import DIRECTORY_PATH, GLOBAL_PATH, USER_COLORS_PATH, USER_GUILDS_PATH, dump_time, write_global
from member_data import ROSTER_PATH, load_roster, merge_profiles, write_roster


DEFAULT_RAW = "scripts/users.json"


def main():
    input_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_RAW

    if not os.path.exists(input_path):
        print(f"Error: {input_path} not found")
        if input_path == DEFAULT_RAW:
            print("Run 'python scripts/fetch_users.py --save-raw' to generate it.")
        sys.exit(1)

    with open(input_path, "r", encoding="utf-8") as f:
        users = json.load(f)

    if not isinstance(users, list) or not users or any(
        not isinstance(user, dict) or "id" not in user for user in users
    ):
        raise SystemExit("Expected a non-empty list of raw GeoPixels profiles.")
    roster = load_roster(allow_missing=True)
    previous_count = len(roster)
    merge_profiles(roster, users)
    write_roster(roster)
    write_global(users, dump_time(input_path))

    print(f"Total users in source: {len(users)}")
    print(f"New PIXELCONS members tracked: {len(roster) - previous_count}")
    print(f"Wrote {ROSTER_PATH} ({len(roster)} tracked users)")
    print(f"Wrote {GLOBAL_PATH}, {DIRECTORY_PATH}, {USER_COLORS_PATH} and {USER_GUILDS_PATH}")


if __name__ == "__main__":
    main()
