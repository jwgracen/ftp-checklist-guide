// /api/script — serves teaching scripts. Each user only ever receives wordings
// from the preset (1 or 2) an admin assigned them.
// GET  ?topic=<id>[&variant=<1-10>]  -> state, plus that wording's script
// POST { topic, variant }             -> mark a wording as used (called on first copy)
//
// "Used" rules: copying from a wording marks it used and makes it the active one.
// The active wording stays copyable until another is used. Used, non-active
// wordings can't be loaded. When all wordings are used, the cycle restarts.

import { json } from "../lib/auth.js";
import { db, ensureSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";
import presets from "../lib/presets/bundle.js";

const WORDINGS = 10;
const ALL = (1 << WORDINGS) - 1;

function topicInfo(topic, group) {
  const p = presets[topic];
  if (!p) return null;
  const list = p["g" + group] || [];
  // A topic is only "ready" once both presets have all 10 wordings. Until then
  // everyone gets the standard script, unlocked.
  const ready = (p.g1 || []).length >= WORDINGS && (p.g2 || []).length >= WORDINGS;
  return { headings: p.headings, list, ready, standard: p.g1[0] };
}

function usedList(mask) {
  const out = [];
  for (let i = 0; i < WORDINGS; i++) if (mask & (1 << i)) out.push(i + 1);
  return out;
}

function shape(headings, variant) {
  return headings.map((h, i) => ({ heading: h, lines: variant[i] || [] }));
}

async function getState(userId, topic) {
  const rows = await db()`SELECT used, active FROM preset_state WHERE user_id = ${userId} AND topic = ${topic}`;
  return rows[0] || { used: 0, active: null };
}

export async function GET(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const url = new URL(request.url);
    const topic = url.searchParams.get("topic") || "";
    const info = topicInfo(topic, 1);
    if (!info) return json({ error: "Unknown topic." }, 404);

    if (!info.ready) {
      return json({ ready: false, script: shape(info.headings, info.standard) });
    }
    if (!me.preset_group) {
      return json({ ready: true, group: null, error: "You haven't been assigned a preset yet. Ask an admin to assign you one." }, 200);
    }
    const { list, headings } = topicInfo(topic, me.preset_group);
    const st = await getState(me.id, topic);
    const out = { ready: true, group: me.preset_group, total: WORDINGS, used: usedList(st.used), active: st.active };

    const v = parseInt(url.searchParams.get("variant") || "0", 10);
    if (v) {
      if (v < 1 || v > WORDINGS) return json({ error: "That preset doesn't exist." }, 400);
      if (st.used & (1 << (v - 1)) && st.active !== v) {
        return json({ ...out, error: `Preset ${v} has already been used for this topic.` }, 409);
      }
      out.variant = v;
      out.script = shape(headings, list[v - 1]);
    }
    return json(out);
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
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }
    const topic = String(b.topic || "");
    const v = parseInt(b.variant, 10);
    const info = topicInfo(topic, me.preset_group || 1);
    if (!info) return json({ error: "Unknown topic." }, 404);
    if (!info.ready) return json({ ok: true, ready: false });
    if (!me.preset_group) return json({ error: "No preset assigned." }, 403);
    if (!(v >= 1 && v <= WORDINGS)) return json({ error: "That preset doesn't exist." }, 400);

    const st = await getState(me.id, topic);
    const bit = 1 << (v - 1);
    if (st.active === v) return json({ ok: true, used: usedList(st.used), active: v });
    if (st.used & bit) return json({ error: `Preset ${v} has already been used for this topic.`, used: usedList(st.used), active: st.active }, 409);

    let used = st.used | bit;
    let cycled = false;
    if (used === ALL) { used = bit; cycled = true; } // all 10 used: start a fresh cycle, keeping this one in use
    await db()`INSERT INTO preset_state (user_id, topic, used, active, updated_at)
               VALUES (${me.id}, ${topic}, ${used}, ${v}, NOW())
               ON CONFLICT (user_id, topic) DO UPDATE SET used = ${used}, active = ${v}, updated_at = NOW()`;
    return json({ ok: true, used: usedList(used), active: v, cycled });
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
