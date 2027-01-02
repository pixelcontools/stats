# Pixelcon Stats

An interactive web application to visualize and analyze Pixelcon color ownership data.

## Features

The top of the site has two expandable sections. **Pixelcons** holds Top 500, My Top Partners and Rankings. **Global** holds Rankings (all players, `#users`), Guilds and Events.

### 📊 Top 500 Colors
- **Graph View**: Line chart showing the top 500 most common colors by ownership count
- **User View**: Interactive grid displaying which users own which colors

### 🔗 Color Sharing
- Compare your colors with other users
- See who shares the most colors with you
- View who shares the least colors (most different collections)

### 🏆 Rankings
- **Most Colors Owned**: Top PIXELCONS by total color count
- **Most Shared Colors**: Users with the highest cumulative shared colors
- **Most Unique Colors**: Users with the most colors owned by no one else

### 🌐 Global Rankings
- Every GeoPixels player with rank, guild, level, XP, colors owned, join date and public socials, with fuzzy name search and search by Discord, X or Reddit handle or guild (searching PIXELCONS includes past members)
- Click any player for their guild tag. Tags are owner-written HTML, so they are drawn in a sandboxed frame
- Once tracked as a PIXELCONS member, a player stays counted after leaving the guild
- Sort by XP, level, colors owned, join date or ID in either direction, filter by ranges of each and by which socials a player has, 100 players per page
- Ranks count all players and follow the XP, level or colors sort; equal scores share a rank
- Built by `scripts/global_data.py` on every full scan

### 🏰 Guilds
- Every guild, ranked by guild XP, member count or XP per member
- Search by guild name and filter by members, guild XP and XP per member; guilds keep their overall rank while you do
- Click a guild for its rank, XP, member count, join setting, owner, tag and member list. Guild messages are not published
- Built by `scripts/guild_data.py` on every full scan from GeoPixels' public guild search. Guilds left out of that search show their member count only, and GeoPixels publishes no guild creation date

### 🎉 Events
- **Event Leaderboard**: one section per event. Christmas 2026 ended on January 2, 2027 and shows its final standings: the top 100 GeoPixels players by event pixels (all players, IDs 1–25000), PIXELCONS members highlighted
- **Guild ranking**: switch an event to Guilds to see every participant grouped by guild, guilds ordered by their players' combined event pixels. Players count only for the guild they were in when last checked, so past PIXELCONS members do not count for PIXELCONS here
- No event is running: `EVENT_PATH` in `scripts/event_data.py` is `None`, so full scans write no event file and `scripts/fetch_events.py` stops at once
- For a new event, point `EVENT_PATH` at a new `event_<name>.json`, add it to `EVENTS` in `app.js` (and bump `app.js?v=` in `index.html`), then refresh with `python scripts/fetch_events.py`. Earlier tables are kept
- When an event ends, publish its last scores, set `EVENT_PATH` back to `None` and give its `EVENTS` entry an `ended` date

### 👤 User Details
- Click any username to see their profile
- View level, total colors, and guild tag

## Setup Instructions

### 1. Enable GitHub Pages

1. Go to **Settings** → **Pages**
2. Under **Source**, select **GitHub Actions**
3. The site will automatically deploy when you push to the `main` branch

### 2. Deploy

Simply push your code to the `main` branch:

```bash
git add .
git commit -m "Initial commit"
git push origin main
```

The GitHub Actions workflow will automatically:
- Copy userdata.json to the docs folder
- Deploy the site to GitHub Pages
- Make it available at `https://<your-username>.github.io/stats/`

## Local Development

To test locally:

1. Serve the files with a local server:
   ```bash
   python -m http.server 8000
   # or
   npx serve .
   ```
2. Open `http://localhost:8000` in your browser

## File Structure

```
stats/
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Actions workflow
├── docs/                       # Deployed files
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── index.html                  # Main HTML structure
├── styles.css                  # Styling
├── app.js                      # Application logic
├── userdata.json              # User data (committed to repo)
└── README.md                   # This file
```

## License

MIT
