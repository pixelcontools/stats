---
name: pixelcons-update-stats
description: "Use when the user says 'Update the data for this application' or 'refresh the stats data' or 'fetch fresh color ownership data'. Fetches fresh Pixelcon color ownership data from the GeoPixels API, starts a local server, validates the app works correctly in a browser via Playwright MCP, then provides ready-to-run git commands for deployment. Do NOT push automatically — always present the commands for the user to run."
argument-hint: "Optional: absolute path to an existing raw users.json to skip API fetch"
---

# Update Stats Data

## What This Skill Does

Refreshes the Pixelcon color ownership data, validates the running app in a real browser, and gives you copy-paste git commands to publish the update.

Both update paths preserve every tracked ID, even if the player has left PIXELCONS or is missing from the source. They add newly discovered PIXELCONS members and refresh existing entries from any matching profiles in the source.

The scan and the raw import use the tag on leader dvh's profile (ID 1607) from the same source to identify current members. A scan or dump without that reference tag leaves the roster unchanged.

## Procedure

Follow every step in order. Do not skip steps.

### Step 1 — Fetch Fresh Data

`update_data.py` expects raw API profiles as input. It reads the existing compact `userdata_pixelcons.json` separately to preserve the tracked roster.

**Option A — Full API fetch (default, ~65 minutes, up to 25k IDs):**
Inform the user before starting that this will take about 65 minutes.

Always pass `--save-raw` unless the user explicitly says not to. This saves the full API dump to `scripts/users.json` (gitignored) so future reprocessing can skip the full fetch.

```powershell
$repoRoot = git rev-parse --show-toplevel
cd $repoRoot
python scripts/fetch_users.py --save-raw
```

After the script finishes, confirm `userdata_pixelcons.json` was written at the repo root and report the PIXELCONS member count from the script output.

**Option B — Fast path (re-process an existing raw dump, no API call):**
Use this to reprocess a raw dump such as `scripts/users.json`. Its profile data reflects the time the dump was captured.

```powershell
# If you have a raw dump at scripts/users.json:
python scripts/update_data.py

# Or pass an explicit path to any raw dump:
python scripts/update_data.py <absolute-path-to-raw-users.json>
```

### Step 2 — Start Local Server

Start Python's HTTP server as a background process using `Start-Job` so it does not block the terminal:

```powershell
$repoRoot = git rev-parse --show-toplevel
$job = Start-Job -ScriptBlock { param($r) Set-Location $r; python -m http.server 8000 } -ArgumentList $repoRoot
Start-Sleep -Seconds 2
(Test-NetConnection -ComputerName localhost -Port 8000 -WarningAction SilentlyContinue).TcpTestSucceeded
```

If `TcpTestSucceeded` is `True`, proceed. If `False`, wait another 2 seconds and retry once.

### Step 3 — Validate with Playwright MCP

1. Navigate to `http://localhost:8000` using `mcp_microsoft_pla_browser_navigate`
2. Take a screenshot with `mcp_microsoft_pla_browser_take_screenshot` — save to `.playwright-mcp/update-data-validation.png`
3. Get a snapshot with `mcp_microsoft_pla_browser_snapshot` and verify:
   - Page title is **"Pixelcon Stats"**
   - The nav tabs **Top 500 / My Top Partners / Rankings** are all present
   - A color chart or user grid is rendered (canvas element or color entries are visible)
   - No `div.error` element exists in the DOM
4. Call `mcp_microsoft_pla_browser_console_messages` with `level: "error"` — the only acceptable error is a `favicon.ico` 404
5. Report **PASS** or **FAIL** with a one-line summary

### Step 4 — Stop Local Server

After validation, stop the background job and free port 8000. Use the job variable from Step 2:

```powershell
Stop-Job $job -ErrorAction SilentlyContinue
Remove-Job $job -ErrorAction SilentlyContinue
```

### Step 5 — Provide Git Commands

**Do NOT run these yourself.** Present them to the user as a ready-to-copy block and explain what each does:

```bash
cd <repo-root>
git add userdata_pixelcons.json global_leaderboard.json user_directory.json guild_leaderboard.json user_guilds.json user_colors.json
git commit -m "chore: refresh color ownership data"
git push origin main
```

Event files: add the current event's `event_<name>.json` only while an event is running (`EVENT_PATH` in `scripts/event_data.py` is set). None is running since Christmas 2026 ended on January 2, 2027; `event_leaderboard.json` holds its final standings, so don't change or commit it.

Explain: pushing to `main` triggers the GitHub Actions deploy workflow (`.github/workflows/deploy.yml`) which automatically copies `userdata_pixelcons.json` into `docs/` and redeploys the GitHub Pages site.
