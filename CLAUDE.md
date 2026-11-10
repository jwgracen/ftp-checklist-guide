# FTP Checklist Guide

Static website for the LSPD Field Training Program on GTA World (a text-based heavy-RP server). It lists every item on a probationary officer's (P1) checklist, with a dropdown of exactly what the FTO says in-game, in character, to teach it.

- Live: https://ftp-checklist-guide.vercel.app
- Hosting: Vercel, auto-deploys every push to `main`. No build step, no framework, no config.
- Access: passcode-gated by `middleware.js` (Vercel Routing Middleware), which runs before every request, including `data/checklist.json`. Only a SHA-256 hash of the passcode is in the code; never commit the passcode itself. Unlock sets a 30-day HttpOnly cookie; `/__lock` clears it. The only dependency is `@vercel/functions` (package.json).

## Files
- `data/checklist.json` holds ALL content. Adding or editing checklist items only touches this file.
- `index.html`, `styles.css`, `app.js` render it. Plain HTML/CSS/JS, no dependencies.
- UI: hash routing. `#/` is the home grid (hero stats, section filter chips, one compact card per item). `#/item/<id>` is the topic page (requirements and trainer notes on the left, script panel with copy progress on the right, previous/next at the bottom).
- Card icons: mapped by item id in `ICON_BY_ID` in app.js, or set `"icon"` on an item to one of the keys in `ICONS` (radio, car, search, belt, scroll, hand, scale, doc). New items fall back to `doc`; add a fitting icon when adding items.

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
