"""
Refresh color ownership for all tracked current and former PIXELCONS members.

Reads the existing userdata_pixelcons.json to get the list of known member IDs,
re-fetches each profile from the GeoPixels API, and writes an updated
userdata_pixelcons.json with the latest colors and level for each member.

This is much faster than scanning all user IDs with fetch_users.py.
Use this for routine data refreshes. Use fetch_users.py only when you
need to discover newly joined PIXELCONS members.

Usage:
    python scripts/refresh_members.py

Requires: requests  (pip install requests)
"""
import requests
import concurrent.futures
import time
from typing import Optional, Dict
from global_data import refresh_user_colors, refresh_user_guilds
from member_data import PIXELCONS_LEADER_ID, ROSTER_PATH, load_roster, update_profile, write_roster

API_URL = "https://geopixels.net/GetUserProfile"
BATCH_SIZE = 20
PAUSE_SECONDS = 1

session = requests.Session()
session.headers.update({"Content-Type": "application/json"})


def fetch_user(user_id: int) -> Optional[Dict]:
    try:
        response = session.post(API_URL, json={"targetId": user_id}, timeout=10)
        response.raise_for_status()
        profile = response.json()
        if isinstance(profile, dict) and profile.get("id") == user_id:
            return profile
        print(f"  Warning: invalid profile for user {user_id}")
        return None
    except Exception as e:
        print(f"  Warning: failed to fetch user {user_id}: {e}")
        return None


def main():
    roster = load_roster()
    member_ids = list(roster)

    print(f"Refreshing {len(member_ids)} tracked PIXELCONS members (current and former)...")
    print(f"Batch size: {BATCH_SIZE}, Pause: {PAUSE_SECONDS}s between batches")
    print("-" * 60)

    start_time = time.time()
    failed = []
    fetched = []
    guild_tags = {}

    for batch_start in range(0, len(member_ids), BATCH_SIZE):
        batch = member_ids[batch_start : batch_start + BATCH_SIZE]

        with concurrent.futures.ThreadPoolExecutor(max_workers=BATCH_SIZE) as executor:
            results = list(executor.map(fetch_user, batch))

        for user_id, result in zip(batch, results):
            if result is None:
                failed.append(user_id)
                continue
            fetched.append(result)
            roster[user_id] = update_profile(result, roster[user_id])
            if "guildTag" in result:
                guild_tags[user_id] = result["guildTag"]

        elapsed = time.time() - start_time
        done = min(batch_start + BATCH_SIZE, len(member_ids))
        print(f"  {done:3d}/{len(member_ids)} refreshed | Elapsed: {elapsed:.1f}s")

        if batch_start + BATCH_SIZE < len(member_ids):
            time.sleep(PAUSE_SECONDS)

    if len(failed) == len(roster):
        raise SystemExit("No profiles refreshed. The roster was not updated.")
    write_roster(roster)
    refresh_user_guilds(fetched)  # current guilds and tags of tracked members
    refresh_user_colors(fetched)

    total_time = time.time() - start_time
    print("-" * 60)
    print(f"Done in {total_time:.1f}s")
    print(f"Members refreshed: {len(roster) - len(failed)}/{len(roster)}")
    if failed:
        print(f"Failed (kept old data): {failed}")
    if PIXELCONS_LEADER_ID not in roster:
        leader = fetch_user(PIXELCONS_LEADER_ID)
        if leader:
            guild_tags[PIXELCONS_LEADER_ID] = leader.get("guildTag")
    reference_tag = guild_tags.get(PIXELCONS_LEADER_ID)
    no_tag = [f"{roster[uid]['n']}#{uid}" for uid in roster if uid in guild_tags and not guild_tags[uid]]
    print(f"Tracked profiles with no guild tag ({len(no_tag)}): {', '.join(no_tag)}")
    if reference_tag:
        other_tag = [
            f"{roster[uid]['n']}#{uid}" for uid in roster
            if guild_tags.get(uid) and guild_tags[uid] != reference_tag
        ]
        print(f"Tracked profiles with a different guild tag ({len(other_tag)}): {', '.join(other_tag)}")
    else:
        print(f"Current guild tag comparison unavailable: no tag returned for #{PIXELCONS_LEADER_ID}.")
    print(f"Wrote {ROSTER_PATH}")


if __name__ == "__main__":
    main()
