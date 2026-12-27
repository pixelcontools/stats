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
from member_data import ROSTER_PATH, load_roster, merge_profiles, write_roster
from event_data import EVENT_PATH, write_leaderboard
from fetch_events import fetch_user
from global_data import DIRECTORY_PATH, GLOBAL_PATH, USER_COLORS_PATH, USER_GUILDS_PATH, write_global
from guild_data import GUILD_PATH, write_guilds

TOTAL_USERS = 25000
BATCH_SIZE = 50  # Concurrent requests per batch
PAUSE_SECONDS = 6  # Pause between batches to be API-courteous
# Stop early after this many consecutive confirmed-missing IDs. The largest gap
# between real players was 32 IDs in December 2026.
EMPTY_STOP = 1000

session = requests.Session()
session.headers.update({"Content-Type": "application/json"})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--save-raw",
        action="store_true",
        help="Save the full raw API dump to scripts/users.json before filtering",
    )
    args = parser.parse_args()

    all_users = []
    failed = []
    last_seen = 0  # highest ID that was a player or a failed request
    start_time = time.time()

    print(f"Fetching {TOTAL_USERS} user profiles...")
    print(f"Batch size: {BATCH_SIZE}, Pause: {PAUSE_SECONDS}s between batches")
    print("-" * 60)

    for batch_start in range(1, TOTAL_USERS + 1, BATCH_SIZE):
        batch_end = min(batch_start + BATCH_SIZE - 1, TOTAL_USERS)
        user_ids = list(range(batch_start, batch_end + 1))

        with concurrent.futures.ThreadPoolExecutor(max_workers=BATCH_SIZE) as executor:
            results = list(executor.map(lambda uid: fetch_user(session, uid), user_ids))

        for user_id, result in zip(user_ids, results):
            if result == "FAILED":
                failed.append(user_id)
                last_seen = user_id
            elif result:
                all_users.append(result)
                last_seen = user_id

        elapsed = time.time() - start_time
        progress = batch_end / TOTAL_USERS * 100
        print(
            f"Progress: {batch_end:5d}/{TOTAL_USERS} ({progress:5.1f}%) | "
            f"Valid: {len(all_users):5d} | Failed: {len(failed)} | Elapsed: {elapsed:.0f}s",
            flush=True,
        )

        if batch_end - last_seen >= EMPTY_STOP:
            print(f"No players in the last {batch_end - last_seen} IDs; stopping at {batch_end}.", flush=True)
            break
        if batch_end < TOTAL_USERS:
            time.sleep(PAUSE_SECONDS)

    # Slower second pass so a bad batch doesn't silently drop real players.
    if failed:
        print(f"Retrying {len(failed)} failed IDs...", flush=True)
        still_failed = []
        for user_id in failed:
            result = fetch_user(session, user_id, retries=3)
            if result == "FAILED":
                still_failed.append(user_id)
            elif result:
                all_users.append(result)
            time.sleep(0.2)
        failed = still_failed
        all_users.sort(key=lambda user: user["id"])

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
    events = write_leaderboard(all_users, batch_end)
    write_global(all_users)
    # Last, so a guild search problem can't cost the rest of the scan.
    try:
        guilds = write_guilds(all_users)
    except Exception as error:
        guilds = None
        print(f"WARNING: {GUILD_PATH} was not updated: {error}")

    total_time = time.time() - start_time
    print("-" * 60)
    print(f"Total users fetched: {len(all_users)}")
    print(f"New PIXELCONS members tracked: {len(roster) - previous_count}")
    print(f"Wrote {ROSTER_PATH} ({len(roster)} tracked users)")
    if events:
        print(f"Wrote {EVENT_PATH} ({len(events['entries'])} entries, highest ID {events['maxIdFound']})")
    print(f"Wrote {GLOBAL_PATH}, {DIRECTORY_PATH}, {USER_COLORS_PATH} and {USER_GUILDS_PATH} ({len(all_users)} players)")
    if guilds:
        print(f"Wrote {GUILD_PATH} ({len(guilds)} guilds)")
    if failed:
        print(f"WARNING: {len(failed)} IDs failed after retries: {failed[:50]}")
    print(f"Total time: {total_time:.1f}s ({total_time / 60:.1f} minutes)")


if __name__ == "__main__":
    main()
