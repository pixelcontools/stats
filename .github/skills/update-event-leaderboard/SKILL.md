---
name: update-event-leaderboard
description: "Use when the user asks to update, refresh, or rescan the event leaderboard / event pixels / Events tab on pixelcontools.github.io/stats, or to start or end an event. No event is running since Christmas 2026 ended on 2027-01-02, and its final table must not be rebuilt. While an event runs, it scans GeoPixels user IDs 1–25000 for eventPixels, rebuilds that event's file (top 100), validates locally in the browser, commits and pushes to main, waits for the Pages deploy, and confirms the live site serves the new data."
argument-hint: "Optional: --max-id N to scan past 25000"
---

# Update Event Leaderboard

## Check first: is an event running?

`EVENT_PATH` in `scripts/event_data.py` says so. While it is `None`, no event is running:
don't scan, and don't change `event_leaderboard.json` (the final Christmas 2026 standings,
ended January 2, 2027). Tell the user that no event is running. If a new one has started,
follow "Starting a new event" first.

## What This Skill Does

Refreshes the **Events** tab (`#events`) of https://pixelcontools.github.io/stats/ end to end:
scan → rebuild `event_<name>.json` → local check → commit + push → deploy → live check.

The user asked for this skill to push without a separate confirmation. Pushing is part of the job.

## Facts

- Repo: `$HOME\Documents\GitHub\stats` → `github.com/pixelcontools/stats`, branch `main`.
- Endpoint: `POST https://geopixels.net/GetUserProfile`, body `{"targetId": <id>}`, header
  `Content-Type: application/json`. No auth needed. Missing IDs return HTTP 404 `Target user not found.`
- Field: `eventPixels` (int). Also used: `name`, `level`, `guildName`.
- Event file shape:
  `{lastUpdated, scannedThrough, profilesFound, maxIdFound, participants, entries:[{i,n,p,l,g}], players:[[id,name,eventPixels,guild]], playersUpdated, pixelconsGuild}`
  (i=id, n=name, p=eventPixels, l=level, g=guildName). Ranked by eventPixels desc, ID asc on ties;
  players with 0 are left out. `players` lists every participant; the site groups it into the guild
  ranking, so keep it when rewriting the file.
- Scripts: `scripts/fetch_events.py` (scan, ~75 min for 25k IDs at 50/batch + 6s pause) and
  `scripts/event_data.py` (shared builder). `scripts/fetch_users.py` (full PIXELCONS scan, also 25k)
  writes the same leaderboard as a by-product, so after a full stats scan the event data is already fresh.
- Deploy: `.github/workflows/deploy.yml` copies every `event_*.json` into `docs/` on every push to `main`.
- `app.js` loads each file in `EVENTS` with `cache: 'no-cache'` (an entry with `ended` shows as final standings); PIXELCONS members in the top 100
  are highlighted and clickable.

## Starting a new event

Each event keeps its own file, so finished tables stay on the page. `event_leaderboard.json` is
Christmas 2026. Before the first scan of a new event:

1. In `scripts/event_data.py`, set `EVENT_PATH = Path("event_<name>.json")`.
2. In `app.js`, add `{ name: '<Event name>', file: 'event_<name>.json' }` at the top of `EVENTS`,
   and bump the `app.js?v=` number in `index.html`.
3. Commit the new file with those changes. The deploy copies every `event_*.json`.

Use the new file name wherever the steps below say `event_<name>.json`. If a scan's scores are
far lower than the current file's (a reset or a new event), nothing is written and a warning says so.

## Ending an event

1. Publish the last scores with the steps below (`--known` is enough after a recent full scan).
2. In `scripts/event_data.py`, set `EVENT_PATH = None`.
3. In `app.js`, give the event's `EVENTS` entry `ended: '<Month day, year>'`, and bump `app.js?v=`.
4. Commit and push, then check the live Events tab says "final standings".

## Procedure

Follow every step in order.

### Step 1 — Sync the repo

```powershell
cd "$HOME\Documents\GitHub\stats"
git fetch origin
git merge --ff-only origin/main
```

If the fast-forward fails, stop and tell the user (someone else pushed conflicting work).

### Step 2 — Scan

Tell the user the scan takes about 75 minutes, then run it in the background (Bash `run_in_background`)
and wait for the completion notice. Do not poll.

```bash
cd "$HOME/Documents/GitHub/stats"
PYTHONIOENCODING=utf-8 python -u scripts/fetch_events.py
```

For a quick refresh, add `--known` (~2 min): it rechecks only players who had event pixels
in `scripts/users.json`. New participants appear after the next full scan, so say so in the report.

Exit codes:
- `0` — done.
- `2` — a valid user ID was found within 1000 of the scan limit: the site has grown. Rerun with
  `--max-id` raised by 5000, and bump `DEFAULT_MAX_ID` in `fetch_events.py` and `TOTAL_USERS` in
  `fetch_users.py` to match, then include those script changes in the commit.
- other — read the log; nothing is written when no profiles come back.

If the output ends with `WARNING: N IDs failed after retries`, and N is more than ~1% of the profiles
found, rerun the scan; a few failures are acceptable.

To rebuild from an existing raw dump instead of the API (no network):
`python scripts/fetch_events.py --from-raw scripts/users.json`

### Step 3 — Sanity-check against the published data

```bash
PYTHONIOENCODING=utf-8 python - <<'EOF'
import json, subprocess
new = json.load(open("event_<name>.json", encoding="utf-8"))
try:
    old = json.loads(subprocess.check_output(["git", "show", "HEAD:event_<name>.json"]).decode("utf-8"))
except subprocess.CalledProcessError:
    old = {"entries": [], "participants": 0}
oldp = {e["i"]: e["p"] for e in old["entries"]}
print("entries", len(new["entries"]), "participants", old.get("participants"), "->", new["participants"])
print("highest id", new["maxIdFound"], "scanned through", new["scannedThrough"])
for r, e in enumerate(new["entries"][:10], 1):
    print(r, f'{e["n"]}#{e["i"]}', e["p"], f'(+{e["p"] - oldp[e["i"]]})' if e["i"] in oldp else "(new)")
EOF
```

Expect: 100 entries (fewer only if fewer players have event pixels), participants not dropping sharply,
top scores mostly equal or higher. A large drop usually means a failed scan — rerun before publishing.
(A new event resetting `eventPixels` is the exception; confirm with the user if scores dropped across the board.)

### Step 4 — Validate locally

Start a server in the background:

```bash
cd "$HOME/Documents/GitHub/stats" && python -m http.server 8000
```

With the built-in browser (`mcp__Claude_Browser__*`):
1. Navigate to `http://localhost:8000/#events`.
2. `get_page_text` / `read_page`: the Events tab is active, the current event's section shows the
   new date, its table has the expected row count, row 1 matches Step 3.
3. `read_console_messages` with `onlyErrors: true`: no errors except a possible `favicon.ico` 404.
4. Quick check that `#rankings` still renders.

Stop the server afterwards (TaskStop on the background task). Report PASS/FAIL; on FAIL stop here.

### Step 5 — Commit and push

Stage only what this update changed — never `git add -A` (the repo has unrelated untracked files).

```bash
cd "$HOME/Documents/GitHub/stats"
git add event_<name>.json                 # plus any script changes from Step 2
git commit -m "chore: refresh event leaderboard (<YYYY-MM-DD>)"
git push origin main
```

End the commit message with the attribution line from the session's system reminder, if any.

### Step 6 — Wait for the deploy

```bash
gh run list --repo pixelcontools/stats --workflow "Deploy to GitHub Pages" --limit 1 --json databaseId,headSha,status
gh run watch <databaseId> --repo pixelcontools/stats --exit-status
```

Confirm `headSha` equals the pushed commit (`git rev-parse HEAD`). Deploys take ~25 s.

### Step 7 — Verify the live site

```bash
curl -s "https://pixelcontools.github.io/stats/event_<name>.json?nocache=$(date +%s)" \
  | python -c "import sys,json; d=json.load(sys.stdin); print(d['lastUpdated'], len(d['entries']), d['entries'][0])"
```

`lastUpdated` must equal the local file's. Pages CDN can lag a minute or two; retry a few times
before calling it a failure. Then open `https://pixelcontools.github.io/stats/#events` in the built-in
browser and confirm the meta line date and row 1.

### Step 8 — Report

Give the user: scan stats (profiles found, highest ID, participants, failures), the top 5, notable
movers/new entries, the commit SHA, and PASS for local + live checks.
