# LSPD Hub

Static website for LSPD officers on GTA World (a text-based heavy-RP server). It's a hub of department tools behind one sign in. Current tools:
- **FTP Checklist Guide** (live): every item on a probationary officer's (P1) checklist, with a dropdown of exactly what the FTO says in-game, in character, to teach it.
- **Traffic Citation Generator** (live): the owner's desktop citation app, served at `/citations/` and shown in the hub at `#/citations`. See its section below.
- **Leaderboard** (live, `#/leaderboard`): fines issued by every officer, from reports generated in the Citation Generator. See its section below.

The repo is still named `ftp-checklist-guide`.

## Hub shell and adding tools
- Every tool is one entry in `TOOLS` at the top of `app.js` (`id`, `name`, `unit`, `icon`, `status`, `route`, `desc`, optional `planned[]`). The sidebar, the dashboard cards and the router all read from it.
- `status: "soon"` shows an "In development" card and a placeholder page at `#/tool/<id>`. To make a tool live: set `status: "live"` and a `route` (e.g. `#/citations`), add a render function, and add its route to `render()` and `routeKey()` in app.js. Give it its own breadcrumbs with `setCrumbs()`.
- `UPDATES` in app.js is the "Hub updates" list on the dashboard (newest first). Add a line when a tool ships or changes.
- Layout: left sidebar (brand, Dashboard, Tools, Management for admins, user card + sign out at the bottom; it becomes a slide-in drawer under 900px), sticky top bar (breadcrumbs, server clock, search), then `<main id="app">`. The server clock (`#serverClock` in index.html, ticking from the "server clock" block in app.js) shows UTC, the server's time, as `HH:MM:ss` and `DD/MON/YYYY` (the report date format); hovering shows the officer's local time and how far ahead the server is. It's in the hub's top bar, so it's also visible above the Citation Generator.
- Look: one glass theme across every page, the hub, the sign-in page and the Citation Generator. Near-black background (`#07070b`) lit by soft violet, blue and teal pools (`.bg-fx`, and `body::before` in the generator); translucent white surfaces (`rgba(255,255,255,.04)`) with `backdrop-filter` blur, hairline borders and a faint top highlight. Primary actions and selected states use the brand gradient (violet `#8b7cff` to blue `#5ea8ff`, `--grad`); secondary buttons and inputs are glass. Each tool has a signature color, `color` in its `TOOLS` entry (FTP blue, Citation Generator green, Leaderboard amber), passed to the page as `--tc`/`--tc-rgb` and used for its sidebar icon, card icon, headings and highlights. Green, amber and red are signal colors (live/up, attention, errors). Leaderboard medals are gold, silver and bronze; milestone tiers keep their metal colors. One font, Inter. Corners: 14px panels, 10px buttons and inputs.
- The palette lives in the `:root` variables and the "Glass and accent layer" section of `styles.css`, the inline styles of `lib/authpage.js`, and the "LSPD Hub glass theme" block in `citations/index.html`. Change them together so the pages stay identical. Glass (`backdrop-filter`) turns every panel into its own layer, so in the generator a panel with an open dropdown (`:focus-within`, or `:has(.combobox-panel.open)` / `:has(.pk-multi.open)`) is lifted to `z-index: 40`, the top bar sits at 60 above it, and dropdown lists are solid (`#17171f`). Keep that if panels or dropdowns change. The generator block locks its colors and corners with `!important`; its Theme color, Background, Background animation and Corners settings are hidden, and `load()` forces those settings off.

- Live: https://lspdhub.vercel.app (Vercel project renamed from ftp-checklist-guide)
- Hosting: Vercel, auto-deploys every push to `main`. No build step, no framework, no config.
- Access: user accounts. `middleware.js` (Vercel Routing Middleware) runs before every request: no valid session cookie means the sign-in page (`lib/authpage.js`) is served instead, and `data/checklist.json` returns 401. For `/`, `/index.html` and `/data/*` it also checks the database that the account is still approved and the session version matches (so disabling, resetting or deleting an account signs that user out). `/lib/*`, `middleware.js`, package files and this file are never served.
- Database: Neon Postgres via Vercel Storage (env `DATABASE_URL`). One `users` table, created automatically by `ensureSchema()` in `lib/db.js`. Usernames allow letters, numbers, spaces, _ and . (3 to 24 chars); extra spaces are collapsed, and they are unique case-insensitively (`username` lowercase, `display_name` as typed).
- Secrets: `AUTH_SECRET` env var signs session cookies (HMAC). Passwords are PBKDF2-SHA256 with per-user salt (`lib/auth.js`, Web Crypto only so it runs in middleware and functions). Never commit secrets or plain passwords.
- Account flow: anyone can request an account (status `pending`); an admin approves it on `#/admin`. The very first account becomes admin and requires the setup code (only its SHA-256, `SETUP_HASH`, is in code). Admins can approve, deny, make/remove admin, reset password (temporary password, user must change it on next sign-in), disable/enable and delete. The last admin can't be removed or disabled.
- API: `api/auth.js` (`GET ?action=status|me`, `POST ?action=login|register|logout|password|profile`), `api/admin.js` (admins only), `api/script.js` (wording presets) and `api/reports.js` (leaderboard). Both export `GET`/`POST` web handlers. 8 failed logins lock an account for 15 minutes.
- Local testing: there's no Vercel CLI here. Run the middleware and handlers in a small Node server with `globalThis.__TEST_SQL` set to a PGlite-backed tagged-template function (see `db()` in `lib/db.js`).

## Traffic Citation Generator (`citations/index.html`)
- One self-contained file (~950 KB, inline CSS/JS and images) copied from the owner's desktop (Electron) app. In the hub: citations, parking tickets, impound reports, records and statistics, shifts, arrests, penalty cheat sheet.
- Turned off at the owner's request: MDC, Streamable, Patrol Map, Activity Report, Career and Milestones. Their tabs, start cards, the Start Activity Report button, the "Milestone unlocked" pop-up (`#ms-toast`) and the shift recap's "Milestones unlocked this shift" section (`.sh-unlocks`) are hidden with CSS (the scripts still look the elements up, so don't delete them), `HUB_REMOVED_PAGES` sends any attempt to open them to the start screen, `pmFocusOn()` returns early, and the "Show on Map" buttons in the Records and Arrest detail windows were removed. Their code and localStorage data are left in place.
- The hub loads it in an iframe (`frame` in its `TOOLS` entry). The iframe is created once and only hidden when you leave, so a half-filled form survives moving around the hub. `middleware.js` gives `/citations` the full account check.
- Rules from the owner: the generated report HTML (citation, impound, parking tables) has a FIXED forum format. Never change its markup, wording or styling unless asked. Keep the app's look and behaviour as-is unless asked. Don't rename its localStorage keys (`lspd-citation-ui-settings-v1`, `lspd-citation-history-v1`, `lspd-shift-*`, `lspd-arrests-v1`, `lspd-activity-report-v1`, `lspd-career-v1`, `lspd-patrol-map-v1`) or the saved record shapes without migrating data.
- Data is in the browser's localStorage, per browser. Records > Export backup / Import backup moves it between the desktop app and the site.
- Server time is UTC. Every date/time autofill and server-time display goes through `lspdServerNow()` (top of the file), so daylight saving changes need no edits. Don't reintroduce fixed "+4/+5 hours" offsets. The owner's local time is US Eastern (server is +5 in winter, +4 in summer).
- Fine amounts on reports never have a thousands comma (`$5000`, not `$5,000`). Every place a fine is written into a report (live citation table, citation rebuilt from Records, parking ticket) goes through `lspdReportFine()`. The form dropdowns and saved records may keep commas; don't rely on them.
- The parking ticket matches the server's official generator character for character: the photo is `<img src="..." style="max-width: 100%; max-height: 200px;" /><br/>` and the label is `MAKE & MODEL` (raw `&`). The one intended difference: the official one writes `Bank\'s` (a stray backslash bug); ours writes `Bank's`.
- Changes made for the hub: the officer fields (`in-callsign`, `in-officer-name/rank/badge`, the `pk-` versions), the dash camera text, the header chips and the start screen line no longer hard-code one officer. The "LSPD Hub officer profile bridge" script at the end of the file fills them from `/api/auth?action=me` on load, after Clear Form, and when the hub posts `{type: "lspdhub:profile"}`. It only fills fields that are empty or still hold the previous profile value. Badge shows as `#<number>`, dash camera as `** <CALLSIGN>'s DICV is attached. ** `.
- When the owner sends a newer version of the app: copy it over `citations/index.html`, then redo every hub change listed here: blank the officer defaults, re-append the bridge and leaderboard sync scripts, `lspdServerNow()` for all server times, `lspdReportFine()` for report fines, and the removed pages.

## Leaderboard
- Table `reports` (created in `ensureSchema()`): one row per citation or parking ticket, keyed by `(user_id, client_id)` where `client_id` is the report's id in the generator's own history. Stores `kind`, `stop_at` (the stop's date and time, server time = UTC), `fines_count`, `fines_total`, `charges` (jsonb `[{code, fine}]`), `impound`, `sig`, `excluded`. No names, plates or narratives.
- Sync: the "LSPD Hub leaderboard sync" script at the end of `citations/index.html` watches the generator's writes to `lspd-citation-history-v1` (by wrapping `Storage.prototype.setItem`), diffs against `GET /api/reports?action=mine` by `sig`, and sends changes to `POST /api/reports?action=sync` in batches of 200 (one SQL statement per batch). It runs on load too, so older or imported reports count. A report is deleted on the server only if this browser synced it before (`lspdhub:synced:<username>` in localStorage) and it's gone from the history now, so a new browser never wipes anyone's board. After a sync it posts `lspdhub:reports-synced` to the hub, which refreshes the board.
- Server-side checks: up to 6 charges per report, 100000 max per fine, stop date no more than 36 hours ahead.
- `GET /api/reports?action=leaderboard&period=day|week|month|all&offset=0|-1..&metric=total|fines`. Periods are UTC: days midnight to midnight, weeks Monday to Sunday, calendar months. Every approved user is listed; officers with no reports in the period come back in `idle`. Ties share a position. Each row has `prevPos` (position in the period before) for the movement arrows, and the officer's most cited charge.
- Admins can "Clear leaderboard" for a user on `#/admin`. It sets `excluded = TRUE` on their reports instead of deleting them, so the generator doesn't upload them again; re-syncing never clears the flag. Only new reports count afterwards.
- Page: period tabs, previous/next period, rank by total dollars or number of fines (choice saved in localStorage), totals with change vs the period before, "your standing", a top 3 podium, the standings table and a "No reports" list. It refreshes every 60 seconds while open.
- Money on the leaderboard uses thousands commas (`$12,000`); the no-comma rule is only for the forum reports.

## Officer profile
- Columns `officer_name`, `officer_rank`, `officer_badge` (stored without `#`), `officer_callsign` (uppercase) on `users`. Returned as `user.profile` by `GET /api/auth?action=me`; saved with `POST /api/auth?action=profile`. Edited on `#/account`. The dashboard and the generator show a reminder until all four are set.

## Wording presets
- Teaching scripts are NOT in `data/checklist.json` (it only has `lineCount`). They live in `lib/presets/src/<topic>.g1.json` and `.g2.json`, bundled by `python3 tools/build_presets.py` into `lib/presets/bundle.js` (generated; never edit it by hand). Always rerun the build after editing a source file and commit both.
- Each source file: `{ topic, headings, variants }`. `variants` is a list of 10 wordings; each wording is a list of line arrays, one per heading, same headings in both presets. Preset 1 wording 1 is the original script.
- An admin assigns each user Preset 1 or 2 (`users.preset_group`). `api/script.js` only ever returns wordings from the user's own preset.
- A topic is "ready" only when both presets have all 10 wordings; until then everyone gets the standard script with no locking.
- Locking (`preset_state` table, bitmask per user and topic): the first copy from a wording claims it (POST `/api/script`) and makes it the active one. It stays copyable until another wording is claimed; then it's grayed out and copying is refused. When all 10 are used the cycle restarts. Admins can "Reset presets" for a user; changing someone's preset also resets them.
- Writing wordings: every wording must carry exactly the same information as the original, in all the same sections, but be reworded throughout (not light synonym swaps), so wordings within a preset and across presets don't sound alike. Vary example details (streets, vehicles, callsigns) while keeping policy-given radio formats correct. The build script fails if two wordings of a topic are too similar.

## Files
- `data/checklist.json` holds requirements, trainer notes and metadata for every topic (scripts live in the presets, see above).
- `index.html`, `styles.css`, `app.js` render it. Plain HTML/CSS/JS in the browser; the only npm packages are server side (`@vercel/functions`, `@neondatabase/serverless`).
- UI: hash routing. `#/` is the hub dashboard (greeting, tool cards, recently opened FTP topics kept in localStorage, hub updates). `#/ftp` is the FTP topic grid (hero stats, section filter chips, one compact card per item). `#/ftp/item/<id>` is the topic page (requirements and trainer notes on the left, script panel with copy progress on the right, previous/next at the bottom); old `#/item/<id>` links redirect there. `#/tool/<id>` is a placeholder for tools not built yet. `#/citations` is the Traffic Citation Generator. `#/admin` is account management (admins only), `#/account` is the officer profile and change password. Search filters the dashboard (tools and checklist topics) or the FTP grid.
- Card icons: mapped by item id in `ICON_BY_ID` in app.js, or set `"icon"` on an item to one of the keys in `ICONS` (radio, car, search, belt, scroll, hand, scale, gavel, siren, doc). New items fall back to `doc`; add a fitting icon when adding items.

## Data shape
`sections[]` → `{ id, title, items[] }`
`items[]` → `{ id, title, summary, requirements[], trainerNotes[], lineCount }`
- `requirements[]` → `{ heading, text, points[] }`: copy the checklist wording exactly from the owner's screenshot.
- Scripts: each line is one in-game chat message. Lines starting with `/b` render as OOC. See Wording presets.
- `trainerNotes[]`: answers to the check-for-understanding questions and tips for the FTO. Not said in-game.
- `id` values are kebab-case and unique; they are used as URL anchors.

## Writing teaching scripts
- In character as an FTO talking to a P1: relaxed, natural, human. Contractions, plain words.
- Avoid dashes of any kind (em, en, or hyphen used as a pause). Use commas and periods.
- Keep each line short enough to send as one chat message (around 250 characters max).
- Cover every requirement on the checklist item, give realistic radio/example phrasing, and end with a "Check for understanding" part. Put the answers in `trainerNotes`.
- Commands the character wouldn't say out loud go in a `/b` OOC line.

## Before pushing
Validate the JSON (`python3 -m json.tool data/checklist.json > /dev/null`) and serve locally to check it renders.
