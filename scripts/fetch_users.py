"""
Fetch user profiles from GeoPixels API and produce userdata_pixelcons.json for the stats site.

Scans user IDs 1–25000, adds current PIXELCONS members, and refreshes
previously tracked members even after they leave the guild.

Usage:
    python scripts/fetch_users.py            # fetch + filter only
    python scripts/fetch_users.py --save-raw # also save raw dump to scripts/users.json

The raw dump (scripts/users.json) is gitignored. Use it with update_data.py to
reprocess PIXELCONS membership without re-fetching from the API.

Requires: requests  (pip install requests)
"""
import argparse
import requests
import json
import time
import concurrent.futures
from typing import Optional, Dict
from member_data import ROSTER_PATH, load_roster, merge_profiles, write_roster
from event_data import EVENT_PATH, write_leaderboard

API_URL = "https://geopixels.net/GetUserProfile"
TOTAL_USERS = 25000
BATCH_SIZE = 50  # Concurrent requests per batch
PAUSE_SECONDS = 6  # Pause between batches to be API-courteous

session = requests.Session()
session.headers.update({"Content-Type": "application/json"})


def fetch_user(user_id: int, retries: int = 2) -> Optional[Dict]:
    """Fetch a single user profile from the API.

    Retries on transient failures (timeouts, connection resets) so a brief
    hiccup during a long run doesn't silently drop a real member from the
    output — a single bad batch previously caused confirmed PIXELCONS
    members to disappear from the compact file entirely.
    """
    for attempt in range(retries + 1):
        try:
            response = session.post(API_URL, json={"targetId": user_id}, timeout=10)
            response.raise_for_status()
            profile = response.json()
            if isinstance(profile, dict) and profile.get("id") == user_id:
                return profile
            return None
        except Exception:
            if attempt < retries:
                time.sleep(1)
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--save-raw",
        action="store_true",
        help="Save the full raw API dump to scripts/users.json before filtering",
    )
    args = parser.parse_args()

    all_users = []
    start_time = time.time()

    print(f"Fetching {TOTAL_USERS} user profiles...")
    print(f"Batch size: {BATCH_SIZE}, Pause: {PAUSE_SECONDS}s between batches")
    print("-" * 60)

    for batch_start in range(1, TOTAL_USERS + 1, BATCH_SIZE):
        batch_end = min(batch_start + BATCH_SIZE - 1, TOTAL_USERS)
        user_ids = list(range(batch_start, batch_end + 1))

        with concurrent.futures.ThreadPoolExecutor(max_workers=BATCH_SIZE) as executor:
            results = list(executor.map(fetch_user, user_ids))

        for result in results:
            if result:
                all_users.append(result)

        elapsed = time.time() - start_time
        progress = batch_end / TOTAL_USERS * 100
        print(
            f"Progress: {batch_end:5d}/{TOTAL_USERS} ({progress:5.1f}%) | "
            f"Valid: {len(all_users):5d} | Elapsed: {elapsed:.0f}s"
        )

        if batch_end < TOTAL_USERS:
            time.sleep(PAUSE_SECONDS)

    # Optionally save the full raw dump before filtering
    if args.save_raw:
        raw_output = "scripts/users.json"
        with open(raw_output, "w", encoding="utf-8") as f:
            json.dump(all_users, f, ensure_ascii=False)
        print(f"Raw dump saved to {raw_output} ({len(all_users)} users)")

    if not all_users:
        raise SystemExit("No profiles fetched. The roster was not updated.")
    roster = load_roster(allow_missing=True)
    previous_count = len(roster)
    merge_profiles(roster, all_users)
    write_roster(roster)
    events = write_leaderboard(all_users, TOTAL_USERS)

    total_time = time.time() - start_time
    print("-" * 60)
    print(f"Total users fetched: {len(all_users)}")
    print(f"New PIXELCONS members tracked: {len(roster) - previous_count}")
    print(f"Wrote {ROSTER_PATH} ({len(roster)} tracked users)")
    print(f"Wrote {EVENT_PATH} ({len(events['entries'])} entries, highest ID {events['maxIdFound']})")
    print(f"Total time: {total_time:.1f}s ({total_time / 60:.1f} minutes)")


if __name__ == "__main__":
    main()
