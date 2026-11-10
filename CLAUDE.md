# FTP Checklist Guide

Static website for the LSPD Field Training Program on GTA World (a text-based heavy-RP server). It lists every item on a probationary officer's (P1) checklist, with a dropdown of exactly what the FTO says in-game, in character, to teach it.

- Live: https://ftp-checklist-guide.vercel.app
- Hosting: Vercel, auto-deploys every push to `main`. No build step, no framework, no config.
- Access: user accounts. `middleware.js` (Vercel Routing Middleware) runs before every request: no valid session cookie means the sign-in page (`lib/authpage.js`) is served instead, and `data/checklist.json` returns 401. For `/`, `/index.html` and `/data/*` it also checks the database that the account is still approved and the session version matches (so disabling, resetting or deleting an account signs that user out). `/lib/*`, `middleware.js`, package files and this file are never served.
- Database: Neon Postgres via Vercel Storage (env `DATABASE_URL`). One `users` table, created automatically by `ensureSchema()` in `lib/db.js`. Usernames allow letters, numbers, spaces, _ and . (3 to 24 chars); extra spaces are collapsed, and they are unique case-insensitively (`username` lowercase, `display_name` as typed).
- Secrets: `AUTH_SECRET` env var signs session cookies (HMAC). Passwords are PBKDF2-SHA256 with per-user salt (`lib/auth.js`, Web Crypto only so it runs in middleware and functions). Never commit secrets or plain passwords.
- Account flow: anyone can request an account (status `pending`); an admin approves it on `#/admin`. The very first account becomes admin and requires the setup code (only its SHA-256, `SETUP_HASH`, is in code). Admins can approve, deny, make/remove admin, reset password (temporary password, user must change it on next sign-in), disable/enable and delete. The last admin can't be removed or disabled.
- API: `api/auth.js` (`GET ?action=status|me`, `POST ?action=login|register|logout|password`) and `api/admin.js` (admins only). Both export `GET`/`POST` web handlers. 8 failed logins lock an account for 15 minutes.
- Local testing: there's no Vercel CLI here. Run the middleware and handlers in a small Node server with `globalThis.__TEST_SQL` set to a PGlite-backed tagged-template function (see `db()` in `lib/db.js`).

## Files
- `data/checklist.json` holds ALL content. Adding or editing checklist items only touches this file.
- `index.html`, `styles.css`, `app.js` render it. Plain HTML/CSS/JS in the browser; the only npm packages are server side (`@vercel/functions`, `@neondatabase/serverless`).
- UI: hash routing. `#/` is the home grid (hero stats, section filter chips, one compact card per item). `#/item/<id>` is the topic page (requirements and trainer notes on the left, script panel with copy progress on the right, previous/next at the bottom). `#/admin` is account management (admins only), `#/account` is change password. The top bar shows the signed-in user, an Admin link with a pending-request badge, and Sign out.
- Card icons: mapped by item id in `ICON_BY_ID` in app.js, or set `"icon"` on an item to one of the keys in `ICONS` (radio, car, search, belt, scroll, hand, scale, gavel, siren, doc). New items fall back to `doc`; add a fitting icon when adding items.

## Data shape
`sections[]` → `{ id, title, items[] }`
`items[]` → `{ id, title, summary, requirements[], script[], trainerNotes[] }`
- `requirements[]` → `{ heading, text, points[] }`: copy the checklist wording exactly from the owner's screenshot.
- `script[]` → `{ heading, lines[] }`: each line is one in-game chat message. Lines starting with `/b` render as OOC.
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
