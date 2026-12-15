// /api/cases?action=...   (signed in, approved users; every case belongs to one officer)
//
// GET  list                      -> { cases: [{ id, title, status, meta, version, createdAt, updatedAt }] }
// GET  get&id=                   -> { case: { id, data, version, createdAt, updatedAt } }
// GET  media&id=[&size=thumb]    -> the image itself (only for its owner)
// POST create { data }           -> { case }
// POST save { id, base, data }   -> { version, updatedAt }   409 if `base` isn't the current version
// POST delete { id }             -> { ok }                    (its photos go with it)
// POST upload { caseId, mime, data, thumb, width, height } -> { id }   base64, compressed in the browser
//
// A case is one JSON document (see cases.js for its shape). The server only checks it's
// plain JSON of a sane size and keeps a short summary (meta) for the case list.
// Photos that no longer appear anywhere in their case are removed on save, once they're
// a few hours old (so a photo added in an editor that's still open is never lost).

import { json } from "../lib/auth.js";
import { db, ensureSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";

const MAX_DOC = 2_000_000; // characters of JSON per case
const MAX_CASES = 300; // per officer
const MAX_STRING = 20000;
const MAX_ARRAY = 2000;
const MAX_IMAGE = 2_200_000; // base64 characters (~1.6 MB image)
const MAX_THUMB = 200_000;
const MAX_USER_MEDIA = 200 * 1024 * 1024; // base64 characters of photos per officer
const MIMES = ["image/jpeg", "image/png", "image/webp"];
const STATUSES = ["active", "closed"];
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

// Plain JSON only: objects, arrays, strings, numbers, booleans, null. Long strings are cut.
function plain(v, depth = 0) {
  if (depth > 8) return null;
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.slice(0, MAX_STRING);
  if (Array.isArray(v)) return v.slice(0, MAX_ARRAY).map((x) => plain(x, depth + 1));
  if (typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).slice(0, 200)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      o[k.slice(0, 60)] = plain(v[k], depth + 1);
    }
    return o;
  }
  return null;
}

const LISTS = ["people", "vehicles", "evidence", "places", "events", "links", "leads"];
const str = (v, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "");

function cleanDoc(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "That case is empty." };
  const d = plain(raw);
  for (const k of LISTS) d[k] = Array.isArray(d[k]) ? d[k].filter((x) => x && typeof x === "object" && !Array.isArray(x)) : [];
  d.title = str(d.title, 120);
  if (!d.title) return { error: "Give the case a title." };
  d.status = STATUSES.includes(d.status) ? d.status : "active";
  const text = JSON.stringify(d);
  if (text.length > MAX_DOC) return { error: "This case is too big to save. Long statements or notes may need trimming." };
  return { doc: d, text };
}

// Short summary for the case list.
function metaOf(d) {
  const people = d.people;
  const role = (r) => people.filter((p) => p.role === r);
  return {
    number: str(d.number, 60),
    type: str(d.type, 60),
    location: str(d.location, 120),
    occurredAt: str(d.occurredAt, 20),
    counts: {
      people: people.length,
      vehicles: d.vehicles.length,
      evidence: d.evidence.length,
      places: d.places.length,
      events: d.events.length,
      leads: d.leads.filter((l) => !l.done).length,
    },
    suspects: role("suspect").length,
    outstanding: people.filter((p) => p.status === "Outstanding").length,
    victims: role("victim").length,
    deceased: people.filter((p) => p.status === "Deceased").length,
  };
}

const iso = (t) => (t ? new Date(t).toISOString() : null);
const rowOut = (r) => ({ id: r.id, title: r.title, status: r.status, meta: r.meta, version: r.version, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) });
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 20);

function bytesFrom(b64) {
  if (typeof Buffer !== "undefined") return Buffer.from(b64, "base64");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function GET(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const sql = db();
    const q = new URL(request.url).searchParams;
    const action = q.get("action");

    if (action === "list") {
      const rows = await sql`SELECT id, title, status, meta, version, created_at, updated_at FROM cases WHERE user_id = ${me.id} ORDER BY updated_at DESC`;
      return json({ cases: rows.map(rowOut) });
    }
    if (action === "get") {
      const rows = await sql`SELECT * FROM cases WHERE id = ${String(q.get("id") || "")} AND user_id = ${me.id}`;
      if (!rows.length) return json({ error: "That case doesn't exist, or it isn't yours." }, 404);
      return json({ case: Object.assign(rowOut(rows[0]), { data: rows[0].data }) });
    }
    if (action === "media") {
      const thumb = q.get("size") === "thumb";
      const rows = await sql`SELECT mime, data, thumb FROM case_media WHERE id = ${String(q.get("id") || "")} AND user_id = ${me.id}`;
      if (!rows.length) return new Response("Not found", { status: 404 });
      const r = rows[0];
      const b64 = thumb && r.thumb ? r.thumb : r.data;
      return new Response(bytesFrom(b64), {
        headers: {
          "content-type": thumb && r.thumb ? "image/jpeg" : r.mime,
          // The id never changes content, so the browser can keep it. Private: never a shared cache.
          "cache-control": "private, max-age=31536000, immutable",
        },
      });
    }
    return json({ error: "Unknown action." }, 400);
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
    const sql = db();
    const action = new URL(request.url).searchParams.get("action");
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }

    if (action === "create") {
      const r = cleanDoc(b.data);
      if (r.error) return json({ error: r.error }, 400);
      const n = await sql`SELECT COUNT(*)::int AS n FROM cases WHERE user_id = ${me.id}`;
      if (n[0].n >= MAX_CASES) return json({ error: `You can keep up to ${MAX_CASES} cases. Delete an old one first.` }, 400);
      const id = newId();
      const rows = await sql`
        INSERT INTO cases (id, user_id, title, status, data, meta)
        VALUES (${id}, ${me.id}, ${r.doc.title}, ${r.doc.status}, ${r.text}::jsonb, ${JSON.stringify(metaOf(r.doc))}::jsonb)
        RETURNING *`;
      return json({ case: Object.assign(rowOut(rows[0]), { data: rows[0].data }) });
    }

    if (action === "save") {
      const id = String(b.id || "");
      const r = cleanDoc(b.data);
      if (r.error) return json({ error: r.error }, 400);
      const rows = await sql`
        UPDATE cases SET data = ${r.text}::jsonb, meta = ${JSON.stringify(metaOf(r.doc))}::jsonb,
          title = ${r.doc.title}, status = ${r.doc.status}, version = version + 1, updated_at = NOW()
        WHERE id = ${id} AND user_id = ${me.id} AND version = ${Number(b.base) || 0}
        RETURNING version, updated_at`;
      if (!rows.length) {
        const exists = await sql`SELECT 1 FROM cases WHERE id = ${id} AND user_id = ${me.id}`;
        if (!exists.length) return json({ error: "That case doesn't exist anymore." }, 404);
        return json({ error: "This case was changed in another tab or window.", conflict: true }, 409);
      }
      // Tidy up photos that were removed from the case a while ago.
      await sql`DELETE FROM case_media WHERE case_id = ${id} AND user_id = ${me.id}
        AND created_at < NOW() - INTERVAL '6 hours' AND POSITION(id IN ${r.text}) = 0`;
      return json({ ok: true, version: rows[0].version, updatedAt: iso(rows[0].updated_at) });
    }

    if (action === "delete") {
      const rows = await sql`DELETE FROM cases WHERE id = ${String(b.id || "")} AND user_id = ${me.id} RETURNING id`;
      if (!rows.length) return json({ error: "That case doesn't exist." }, 404);
      return json({ ok: true });
    }

    if (action === "upload") {
      const caseId = String(b.caseId || "");
      const mime = MIMES.includes(b.mime) ? b.mime : null;
      const data = typeof b.data === "string" ? b.data : "";
      const thumb = typeof b.thumb === "string" && b.thumb.length <= MAX_THUMB && B64.test(b.thumb) ? b.thumb : null;
      if (!mime) return json({ error: "Only JPG, PNG or WebP images." }, 400);
      if (!data || !B64.test(data)) return json({ error: "That image couldn't be read." }, 400);
      if (data.length > MAX_IMAGE) return json({ error: "That image is too big, even after shrinking it." }, 400);
      const owns = await sql`SELECT 1 FROM cases WHERE id = ${caseId} AND user_id = ${me.id}`;
      if (!owns.length) return json({ error: "That case doesn't exist." }, 404);
      const used = await sql`SELECT COALESCE(SUM(bytes), 0)::bigint AS n FROM case_media WHERE user_id = ${me.id}`;
      if (Number(used[0].n) + data.length > MAX_USER_MEDIA) {
        return json({ error: "You've used all your photo space. Delete old cases, or use image links (like imgur) instead." }, 400);
      }
      const id = "m" + newId();
      const w = Math.max(0, Math.min(20000, parseInt(b.width, 10) || 0)) || null;
      const h = Math.max(0, Math.min(20000, parseInt(b.height, 10) || 0)) || null;
      await sql`INSERT INTO case_media (id, case_id, user_id, mime, data, thumb, bytes, width, height)
        VALUES (${id}, ${caseId}, ${me.id}, ${mime}, ${data}, ${thumb}, ${data.length}, ${w}, ${h})`;
      return json({ ok: true, id });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
