// /api/narratives   (signed in, approved users)
//
// GET            -> { templates, defaults, edits }
//                   templates: every narrative template the Citation Generator uses ("<infraction>.<part>"
//                   -> text), with admins' edits applied. defaults: the built-in wording.
//                   edits: { key: { updatedAt, updatedBy } } for templates an admin has changed.
// POST save      -> admins only: { key, text, base } changes one template. `base` is the text the editor
//                   started from; if someone else changed it in the meantime the save is refused (409).
//                   Saving the built-in wording removes the edit.
// POST reset     -> admins only: { key, base } goes back to the built-in wording.
//
// Tokens like {last} are filled in by the generator (see lib/narrative-defaults.js).

import { json } from "../lib/auth.js";
import { db, ensureSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";
import { NARRATIVE_DEFAULTS } from "../lib/narrative-defaults.js";

const MAX = 2000;
const TOKENS = ["time", "date", "vehicle", "plate", "name", "last", "last's", "street", "street1", "street2", "mph", "days", "connector"];

// One paragraph: line breaks and tabs become spaces, runs of spaces collapse.
const clean = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s{2,}/g, " ").trim();

async function load(sql) {
  const rows = await sql`SELECT key, text, updated_at, updated_by FROM narrative_templates`;
  const templates = Object.assign({}, NARRATIVE_DEFAULTS);
  const edits = {};
  rows.forEach((r) => {
    if (!(r.key in NARRATIVE_DEFAULTS)) return;
    templates[r.key] = r.text;
    edits[r.key] = { updatedAt: new Date(r.updated_at).toISOString(), updatedBy: r.updated_by };
  });
  return { templates, defaults: NARRATIVE_DEFAULTS, edits };
}

export async function GET(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    return json(await load(db()));
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}

export async function POST(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    if (me.role !== "admin") return json({ error: "Only admins can edit narratives." }, 403);
    const action = new URL(request.url).searchParams.get("action");
    const sql = db();
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }

    const key = String(b.key || "");
    if (!(key in NARRATIVE_DEFAULTS)) return json({ error: "Unknown narrative." }, 400);

    const cur = await load(sql);
    if (clean(b.base) !== clean(cur.templates[key])) {
      const who = (cur.edits[key] && cur.edits[key].updatedBy) || "Another admin";
      return json({ error: `${who} changed this narrative while you were editing. Reload to see it, then make your edit again.`, conflict: true }, 409);
    }

    if (action === "reset") {
      await sql`DELETE FROM narrative_templates WHERE key = ${key}`;
      return json(Object.assign(await load(sql), { ok: true }));
    }
    if (action === "save") {
      const text = clean(b.text);
      if (text.length > MAX) return json({ error: `Keep it under ${MAX} characters.` }, 400);
      const unknown = (text.match(/\{[^{}]*\}/g) || []).map((t) => t.slice(1, -1)).filter((t) => !TOKENS.includes(t));
      if (unknown.length) return json({ error: `Unknown placeholder: {${unknown[0]}}.` }, 400);
      if (text === clean(NARRATIVE_DEFAULTS[key])) {
        await sql`DELETE FROM narrative_templates WHERE key = ${key}`;
      } else {
        await sql`
          INSERT INTO narrative_templates (key, text, updated_at, updated_by)
          VALUES (${key}, ${text}, NOW(), ${me.display_name})
          ON CONFLICT (key) DO UPDATE SET text = EXCLUDED.text, updated_at = NOW(), updated_by = EXCLUDED.updated_by`;
      }
      return json(Object.assign(await load(sql), { ok: true }));
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
