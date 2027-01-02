"""
Scan GeoPixels user IDs 1–25000 for eventPixels and write event_leaderboard.json
(top 100) for the stats site's Events tab.

Only works while an event is running (EVENT_PATH in event_data.py), and writes
that event's file.

Usage:
    python scripts/fetch_events.py                 # scan 1..25000
    python scripts/fetch_events.py --max-id 30000  # scan further
    python scripts/fetch_events.py --known         # quick: only players already in the event (~2 min)
    python scripts/fetch_events.py --from-raw scripts/users.json  # no API calls

--known rechecks the players in scripts/users.json (from the last
fetch_users.py --save-raw) that had event pixels. Players who
joined the event since then only appear after a full scan.

The scan prints the highest valid ID it found. If that is close to --max-id,
the site has grown past the scan range: raise --max-id (and TOTAL_USERS in
fetch_users.py) and rescan.

Requires: requests  (pip install requests)
"""
import argparse
import concurrent.futures
import json
import sys
import time

from event_data import EVENT_PATH, write_leaderboard

API_URL = "https://geopixels.net/GetUserProfile"
DEFAULT_MAX_ID = 25000
BATCH_SIZE = 50
PAUSE_SECONDS = 6
HEADROOM_WARNING = 1000  # warn if a valid ID is found this close to the scan limit


def fetch_user(session, user_id, retries=2):
    for attempt in range(retries + 1):
        try:
            r = session.post(API_URL, json={"targetId": user_id}, timeout=10)
            if r.status_code == 200 and r.text.startswith("{"):
                profile = r.json()
                if profile.get("id") == user_id:
                    return profile
                return None
            if "not found" in r.text.lower():
                return None
            r.raise_for_status()
        except Exception:
            pass
        if attempt < retries:
            time.sleep(1)
    return "FAILED"


def slim(profile):
    return {k: profile.get(k) for k in ("id", "name", "level", "eventPixels", "guildName")}


def scan(all_ids):
    import requests

    session = requests.Session()
    session.headers.update({"Content-Type": "application/json"})
    profiles, failed = [], []
    start = time.time()
    print(f"Scanning {len(all_ids)} IDs up to {all_ids[-1]} (batch {BATCH_SIZE}, pause {PAUSE_SECONDS}s)", flush=True)
    for batch_start in range(0, len(all_ids), BATCH_SIZE):
        ids = all_ids[batch_start:batch_start + BATCH_SIZE]
        with concurrent.futures.ThreadPoolExecutor(max_workers=BATCH_SIZE) as pool:
            results = list(pool.map(lambda i: fetch_user(session, i), ids))
        for uid, res in zip(ids, results):
            if res == "FAILED":
                failed.append(uid)
            elif res:
                profiles.append(slim(res))
        print(
            f"{ids[-1]:6d}/{all_ids[-1]} | valid {len(profiles):6d} | failed {len(failed)} | "
            f"{time.time() - start:.0f}s",
            flush=True,
        )
        if ids[-1] != all_ids[-1]:
            time.sleep(PAUSE_SECONDS)

    # One slower retry pass so a bad batch doesn't drop real players.
    if failed:
        print(f"Retrying {len(failed)} failed IDs...", flush=True)
        still_failed = []
        for uid in failed:
            res = fetch_user(session, uid, retries=3)
            if res == "FAILED":
                still_failed.append(uid)
            elif res:
                profiles.append(slim(res))
            time.sleep(0.2)
        failed = still_failed
    return profiles, failed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-id", type=int, default=DEFAULT_MAX_ID)
    parser.add_argument("--from-raw", help="Build from a raw profile dump instead of the API")
    parser.add_argument("--known", action="store_true", help="Only recheck known event players")
    args = parser.parse_args()
    if EVENT_PATH is None:
        raise SystemExit("No event is running (EVENT_PATH is None in scripts/event_data.py). Nothing was fetched.")

    if args.from_raw:
        with open(args.from_raw, encoding="utf-8") as f:
            profiles = json.load(f)
        failed = []
        scanned_through = max(p["id"] for p in profiles)
    elif args.known:
        with open("scripts/users.json", encoding="utf-8") as f:
            known = {p["id"]: p for p in json.load(f)}
        ids = sorted(i for i, p in known.items() if p.get("eventPixels"))
        fresh, failed = scan(ids)
        if len(failed) > len(ids) // 100:
            raise SystemExit(f"{len(failed)} of {len(ids)} players failed. The leaderboard was not updated.")
        known.update((p["id"], p) for p in fresh)
        profiles = list(known.values())
        scanned_through = max(known)
    else:
        profiles, failed = scan(list(range(1, args.max_id + 1)))
        scanned_through = args.max_id

    if not profiles:
        raise SystemExit("No profiles fetched. The leaderboard was not updated.")

    data = write_leaderboard(profiles, scanned_through)
    if data is None:
        raise SystemExit(1)
    top = data["entries"][0]
    print("-" * 60)
    print(f"Profiles found: {data['profilesFound']} | highest ID: {data['maxIdFound']}")
    print(f"Players with event pixels: {data['participants']}")
    print(f"#1: {top['n']}#{top['i']} with {top['p']:,} event pixels")
    print(f"Wrote {EVENT_PATH} ({len(data['entries'])} entries)")
    if failed:
        print(f"WARNING: {len(failed)} IDs failed after retries: {failed[:50]}")
    if not (args.from_raw or args.known) and data["maxIdFound"] > scanned_through - HEADROOM_WARNING:
        print(
            f"WARNING: a valid ID ({data['maxIdFound']}) is within {HEADROOM_WARNING} of the "
            f"scan limit ({scanned_through}). Raise --max-id and rescan."
        )
        sys.exit(2)


if __name__ == "__main__":
    main()
