// /api/quickcopy   (signed in, approved users)
//
// GET            -> { library, isDefault, updatedAt, updatedBy }
// POST save      -> admins only: { library, base } replaces the shared library.
//                   `base` is the updatedAt the editor started from; if someone else saved
//                   in the meantime the save is refused (409) so nobody's edits are lost.
// POST reset     -> admins only: back to the built-in defaults (lib/quickcopy-defaults.js).
//
// The library is one JSON document: { version, categories: [{ id, name, icon, uses, sections:
// [{ title, lines: [text] }] }] }. Tokens like {name} are filled in by the browser.

import { json } from "../lib/auth.js";
import { db, ensureSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";
import { QC_DEFAULTS } from "../lib/quickcopy-defaults.js";

const ICONS = ["car", "search", "hand", "fingerprint", "radio", "siren", "doc", "scroll", "belt", "gavel", "scale", "users", "chat"];
const USES = ["name", "vehicle", "plate"];
// A section shown only for one Upper Body / Lower Body pick (see lib/quickcopy-defaults.js).
const OUTFIT_WHEN = ["shirt", "hoodie", "pants", "shorts"];
const LIMITS = { categories: 24, sections: 40, lines: 80, line: 300, title: 60 };

const clean = (v, max) => String(v == null ? "" : v).replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, max);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "category";

// Validates and tidies a library from the editor. Returns { library } or { error }.
function cleanLibrary(lib) {
  if (!lib || !Array.isArray(lib.categories)) return { error: "The library is missing its categories." };
  if (lib.categories.length > LIMITS.categories) return { error: `Up to ${LIMITS.categories} categories.` };
  const seen = new Set();
  const categories = [];
  for (const c of lib.categories) {
    const name = clean(c && c.name, LIMITS.title);
    if (!name) return { error: "Every category needs a name." };
    let id = slug((c && c.id) || name);
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const sections = (Array.isArray(c.sections) ? c.sections : []).slice(0, LIMITS.sections).map((s) => ({
      title: clean(s && s.title, LIMITS.title) || "Untitled",
      lines: (Array.isArray(s && s.lines) ? s.lines : []).map((l) => clean(l, LIMITS.line)).filter(Boolean).slice(0, LIMITS.lines),
      ...(s && OUTFIT_WHEN.includes(s.when) ? { when: s.when } : {}),
    }));
    categories.push({
      id,
      name,
      icon: ICONS.includes(c.icon) ? c.icon : "chat",
      uses: (Array.isArray(c.uses) ? c.uses : []).filter((u) => USES.includes(u)),
      sections,
    });
  }
  return { library: { version: 1, categories } };
}

async function load(sql) {
  const rows = await sql`SELECT data, updated_at, updated_by FROM quickcopy_library WHERE id = 'library'`;
  if (!rows.length) return { library: QC_DEFAULTS, isDefault: true, updatedAt: null, updatedBy: null };
  return { library: rows[0].data, isDefault: false, updatedAt: new Date(rows[0].updated_at).toISOString(), updatedBy: rows[0].updated_by };
}

export async function GET(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const r = await load(db());
    return json(Object.assign(r, { defaults: QC_DEFAULTS }));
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
    if (me.role !== "admin") return json({ error: "Only admins can edit Quick Copy lines." }, 403);
    const action = new URL(request.url).searchParams.get("action");
    const sql = db();
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }

    const cur = await load(sql);
    if ((b.base || null) !== cur.updatedAt) {
      return json({ error: `${cur.updatedBy || "Another admin"} saved changes to Quick Copy while you were editing. Reload to see them, then make your edit again.`, conflict: true }, 409);
    }

    if (action === "reset") {
      await sql`DELETE FROM quickcopy_library WHERE id = 'library'`;
      return json(Object.assign(await load(sql), { ok: true }));
    }
    if (action === "save") {
      const r = cleanLibrary(b.library);
      if (r.error) return json({ error: r.error }, 400);
      await sql`
        INSERT INTO quickcopy_library (id, data, updated_at, updated_by)
        VALUES ('library', ${JSON.stringify(r.library)}::jsonb, NOW(), ${me.display_name})
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW(), updated_by = EXCLUDED.updated_by`;
      return json(Object.assign(await load(sql), { ok: true }));
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
