// /api/reports?action=...   (signed in, approved users)
//
// The Citation Generator keeps every report in the officer's own browser. To build a
// department leaderboard, it also sends a small summary of each citation and parking
// ticket here (date, charges and fines; no names or plates), and of each logged written
// warning (kind "warning": date and time only, never any charges or fines).
//
// GET  mine                    -> { reports: [{ cid, sig }] }   what the server has for me
// POST sync { upserts, deletes } -> { ok, saved, deleted, skipped }
// GET  leaderboard?period=day|week|month|all&offset=0|-1|...&metric=total|fines|warnings
//
// Every board resets at 4 AM US Eastern (see DAY_TZ and RESET_HOUR): days run 4 AM to
// 4 AM, weeks Monday 4 AM to the next Monday 4 AM, months the 1st at 4 AM to the next
// 1st at 4 AM. Reports themselves keep their server time (UTC) stop_at.

import { json } from "../lib/auth.js";
import { db, ensureSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";

const MAX_PER_SYNC = 500;
const MAX_CHARGES = 6;
const MAX_FINE = 100000; // per charge; anything bigger is a typo, not a real fine
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const PERIODS = ["day", "week", "month", "all"];

// "25/NOV/2026" + "07:34" (server time, which is UTC) -> Date
function stopAt(date, time, fallbackMs) {
  const m = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{4})$/.exec(String(date || "").trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(String(time || "").trim());
  if (m) {
    const mi = MONTHS.indexOf(m[2].toUpperCase());
    if (mi >= 0) {
      const d = new Date(Date.UTC(+m[3], mi, +m[1], t ? Math.min(+t[1], 23) : 0, t ? Math.min(+t[2], 59) : 0));
      if (!isNaN(d)) return d;
    }
  }
  const f = new Date(Number(fallbackMs) || Date.now());
  return isNaN(f) ? new Date() : f;
}

// Validates one report summary from the generator. Returns a clean row or null.
function cleanReport(r) {
  if (!r || typeof r !== "object") return null;
  const cid = String(r.cid || "").slice(0, 64);
  if (!/^[A-Za-z0-9_.:-]{1,64}$/.test(cid)) return null;
  const kind = r.kind === "parking" ? "parking" : r.kind === "warning" ? "warning" : "citation";
  // A written warning never carries charges or fines, whatever was sent.
  const charges = (kind === "warning" || !Array.isArray(r.charges) ? [] : r.charges).slice(0, MAX_CHARGES).map((c) => ({
    code: String((c && c.code) || "").replace(/\s+/g, " ").trim().slice(0, 80),
    fine: Math.max(0, Math.min(MAX_FINE, Math.round(Number(c && c.fine) || 0))),
  })).filter((c) => c.code);
  const at = stopAt(r.date, r.time, r.createdAt);
  // A stop can't be more than a day in the future (time zones), or before the server existed.
  if (at.getTime() > Date.now() + 36 * 3600e3 || at.getUTCFullYear() < 2015) return null;
  return {
    cid, kind, charges,
    at: at.toISOString(),
    count: charges.length,
    total: charges.reduce((s, c) => s + c.fine, 0),
    impound: kind !== "warning" && !!r.impound,
    sig: String(r.sig || "").slice(0, 200),
  };
}

// The daily board follows the real-life day in US Eastern time, not server time, so a
// stop written after midnight server time (7 or 8 PM Eastern) still counts for "today".
// Uses the IANA zone, so it's EST in winter and EDT in summer with no edits.
const DAY_TZ = "America/New_York";
const RESET_HOUR = 4; // boards roll over at 4 AM Eastern, not midnight
const tzParts = new Intl.DateTimeFormat("en-US", {
  timeZone: DAY_TZ, hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

// Wall-clock fields of an instant in DAY_TZ.
function zoned(date) {
  const p = {};
  tzParts.formatToParts(date).forEach((x) => { if (x.type !== "literal") p[x.type] = +x.value; });
  return { y: p.year, mo: p.month - 1, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}

// The instant DAY_TZ's clock reads RESET_HOUR on y/mo/d (overflowing days are fine).
function zonedReset(y, mo, d) {
  const wall = Date.UTC(y, mo, d, RESET_HOUR);
  const offsetAt = (t) => { const z = zoned(new Date(t)); return Date.UTC(z.y, z.mo, z.d, z.h, z.mi, z.s) - Math.floor(t / 1000) * 1000; };
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t); // second pass in case the offset differs at the real instant (DST)
  return new Date(t);
}

// [start, end) for a period, plus a readable label. All in US Eastern, rolling over at
// RESET_HOUR, so 1 AM Eastern still belongs to the day (and week, month) before.
function periodRange(period, offset) {
  const now = new Date();
  const et = zoned(now);
  // The board's current date: before 4 AM it's still yesterday.
  const today = new Date(Date.UTC(et.y, et.mo, et.d - (et.h < RESET_HOUR ? 1 : 0)));
  const y = today.getUTCFullYear(), mo = today.getUTCMonth(), d = today.getUTCDate();
  // A 4 AM Eastern instant is 08:00 or 09:00 UTC, so its UTC date is the Eastern date.
  const fmt = (x) => `${String(x.getUTCDate()).padStart(2, "0")} ${MONTHS[x.getUTCMonth()].charAt(0)}${MONTHS[x.getUTCMonth()].slice(1).toLowerCase()} ${x.getUTCFullYear()}`;
  if (period === "day") {
    const s = zonedReset(y, mo, d + offset);
    const e = zonedReset(y, mo, d + offset + 1);
    const label = offset === 0 ? "Today" : offset === -1 ? "Yesterday" : fmt(s);
    return { start: s, end: e, label, range: fmt(s) + " (4 AM Eastern)" };
  }
  if (period === "week") {
    const dow = (today.getUTCDay() + 6) % 7; // Monday = 0
    const s = zonedReset(y, mo, d - dow + 7 * offset);
    const e = zonedReset(y, mo, d - dow + 7 * offset + 7);
    const last = new Date(e.getTime() - 86400e3);
    const label = offset === 0 ? "This week" : offset === -1 ? "Last week" : `Week of ${fmt(s).replace(/ \d{4}$/, "")}`;
    return { start: s, end: e, label, range: `${fmt(s)} to ${fmt(last)}` };
  }
  if (period === "month") {
    const s = zonedReset(y, mo + offset, 1);
    const e = zonedReset(y, mo + offset + 1, 1);
    const name = s.toLocaleString("en-US", { month: "long", timeZone: "UTC" }) + " " + s.getUTCFullYear();
    const label = offset === 0 ? "This month" : offset === -1 ? "Last month" : name;
    return { start: s, end: e, label, range: name };
  }
  return { start: new Date(Date.UTC(2000, 0, 1)), end: new Date(Date.UTC(2100, 0, 1)), label: "All time", range: "Every report on record" };
}

function previousRange(period, offset) {
  return period === "all" ? null : periodRange(period, offset - 1);
}

async function standings(sql, range) {
  const s = range.start.toISOString(), e = range.end.toISOString();
  const rows = await sql`
    SELECT u.id, u.username, u.display_name, u.officer_name, u.officer_rank, u.officer_callsign,
           COALESCE(u.alltime_carryover, 0)::float8 AS carry,
           COALESCE(SUM(r.fines_count), 0)::int AS fines,
           COALESCE(SUM(r.fines_total), 0)::float8 AS total,
           COALESCE(SUM(r.fines_total) FILTER (WHERE u.alltime_carryover_at IS NULL OR r.stop_at > u.alltime_carryover_at), 0)::float8 AS total_after,
           COUNT(r.id) FILTER (WHERE r.kind <> 'warning')::int AS reports,
           COUNT(r.id) FILTER (WHERE r.kind = 'warning')::int AS warnings,
           COUNT(r.id) FILTER (WHERE r.kind = 'citation')::int AS citations,
           COUNT(r.id) FILTER (WHERE r.kind = 'parking')::int AS parking,
           COUNT(r.id) FILTER (WHERE r.impound)::int AS impounds,
           MAX(r.stop_at) AS last_at
    FROM users u
    LEFT JOIN reports r ON r.user_id = u.id AND NOT r.excluded AND r.stop_at >= ${s}::timestamptz AND r.stop_at < ${e}::timestamptz
    WHERE u.status = 'approved'
    GROUP BY u.id`;
  return rows;
}

// Ranks by total dollars, number of fines, or written warnings. The warnings board only
// lists officers who issued at least one; the fines boards only officers with reports.
function rankRows(rows, metric) {
  const key = metric === "fines" ? "fines" : metric === "warnings" ? "warnings" : "total";
  const other = key === "fines" ? "total" : key === "total" ? "fines" : "warnings";
  const active = rows.filter((r) => (key === "warnings" ? r.warnings > 0 : r.reports > 0 || r.carry > 0));
  active.sort((a, b) => b[key] - a[key] || b[other] - a[other] || b.reports - a.reports || String(a.display_name).localeCompare(String(b.display_name)));
  // Ties share a position (1, 2, 2, 4).
  let pos = 0;
  active.forEach((r, i) => {
    if (i === 0 || r[key] !== active[i - 1][key] || r[other] !== active[i - 1][other]) pos = i + 1;
    r.pos = pos;
  });
  return active;
}

export async function GET(request) {
  try {
    await ensureSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    const sql = db();

    if (action === "mine") {
      const rows = await sql`SELECT client_id, sig FROM reports WHERE user_id = ${me.id}`;
      return json({ reports: rows.map((r) => ({ cid: r.client_id, sig: r.sig })) });
    }

    if (action === "leaderboard") {
      const period = PERIODS.includes(url.searchParams.get("period")) ? url.searchParams.get("period") : "week";
      const metric = ["fines", "warnings"].includes(url.searchParams.get("metric")) ? url.searchParams.get("metric") : "total";
      const offset = period === "all" ? 0 : Math.max(-520, Math.min(0, parseInt(url.searchParams.get("offset"), 10) || 0));
      const range = periodRange(period, offset);
      const prev = previousRange(period, offset);

      const [cur, before] = await Promise.all([standings(sql, range), prev ? standings(sql, prev) : Promise.resolve(null)]);
      // The all-time carry-over (dollars from before the hub) only counts on the All time board.
      cur.forEach((r) => {
        r.reportTotal = r.total;
        // The carry-over already holds every report up to its cutoff, so add only later ones.
        if (period === "all" && r.carry > 0) r.total = r.carry + r.total_after; else r.carry = 0;
      });
      if (before) before.forEach((r) => { r.reportTotal = r.total; r.carry = 0; });
      const ranked = rankRows(cur, metric);
      const prevPos = new Map();
      if (before) rankRows(before, metric).forEach((r) => prevPos.set(r.id, r.pos));

      // Each officer's most cited charge in the period
      const s = range.start.toISOString(), e = range.end.toISOString();
      const top = await sql`
        SELECT r.user_id, c->>'code' AS code, COUNT(*)::int AS n
        FROM reports r, jsonb_array_elements(r.charges) AS c
        WHERE NOT r.excluded AND r.stop_at >= ${s}::timestamptz AND r.stop_at < ${e}::timestamptz
        GROUP BY r.user_id, c->>'code'`;
      const topCharge = new Map();
      top.forEach((t) => {
        const cur2 = topCharge.get(t.user_id);
        if (!cur2 || t.n > cur2.n) topCharge.set(t.user_id, { code: t.code, n: t.n });
      });

      const shape = (r) => ({
        me: r.id === me.id,
        username: r.display_name,
        name: r.officer_name || r.display_name,
        rank: r.officer_rank || "",
        callsign: r.officer_callsign || "",
        fines: r.fines,
        total: r.total,
        reports: r.reports,
        parking: r.parking,
        impounds: r.impounds,
        warnings: r.warnings,
        citations: r.citations,
        // Share of traffic stops (citations + warnings) that ended in a warning.
        discretion: r.warnings + r.citations ? Math.round((r.warnings / (r.warnings + r.citations)) * 100) : null,
        avg: r.fines ? Math.round(r.reportTotal / r.fines) : 0,
        carry: r.carry || 0,
        topCharge: topCharge.get(r.id) || null,
        lastAt: r.last_at,
        pos: r.pos || null,
        prevPos: prevPos.get(r.id) || null,
      });

      const rows = ranked.map(shape);
      const onBoard = new Set(ranked.map((r) => r.id));
      const idle = cur.filter((r) => !onBoard.has(r.id))
        .sort((a, b) => String(a.officer_name || a.display_name).localeCompare(String(b.officer_name || b.display_name)))
        .map(shape);
      // Totals cover every officer, not just the ones ranked on this board.
      const totals = cur.reduce((t, r) => ({ fines: t.fines + r.fines, total: t.total + r.total, reportTotal: t.reportTotal + r.reportTotal, carry: t.carry + r.carry, reports: t.reports + r.reports, warnings: t.warnings + r.warnings, citations: t.citations + r.citations }), { fines: 0, total: 0, reportTotal: 0, carry: 0, reports: 0, warnings: 0, citations: 0 });
      totals.officers = ranked.length;
      totals.roster = cur.length;
      let prevTotals = null;
      if (before) {
        prevTotals = before.reduce((t, r) => ({ fines: t.fines + r.fines, total: t.total + r.total, reports: t.reports + r.reports, warnings: t.warnings + r.warnings }), { fines: 0, total: 0, reports: 0, warnings: 0 });
      }

      return json({
        period, offset, metric,
        label: range.label, range: range.range,
        start: range.start.toISOString(), end: range.end.toISOString(),
        isCurrent: offset === 0,
        rows, idle, totals, prevTotals,
        generatedAt: new Date().toISOString(),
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
    const action = new URL(request.url).searchParams.get("action");
    if (action !== "sync") return json({ error: "Unknown action." }, 400);

    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }
    const upserts = Array.isArray(b.upserts) ? b.upserts.slice(0, MAX_PER_SYNC) : [];
    const deletes = Array.isArray(b.deletes) ? b.deletes.slice(0, MAX_PER_SYNC).map((x) => String(x).slice(0, 64)) : [];
    const sql = db();

    // Clean and de-duplicate (the last copy of a report wins), then write the whole batch at once.
    const byCid = new Map();
    let skipped = 0;
    for (const raw of upserts) {
      const r = cleanReport(raw);
      if (r) byCid.set(r.cid, r); else skipped++;
    }
    const rows = [...byCid.values()].map((r) => ({
      cid: r.cid, kind: r.kind, at: r.at, count: r.count, total: r.total, charges: r.charges, impound: r.impound, sig: r.sig,
    }));
    let saved = 0, deleted = 0;
    if (rows.length) {
      const res = await sql`
        INSERT INTO reports (user_id, client_id, kind, stop_at, fines_count, fines_total, charges, impound, sig)
        SELECT ${me.id}, x.cid, x.kind, x.at, x.count, x.total, x.charges, x.impound, x.sig
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          AS x(cid text, kind text, at timestamptz, count int, total int, charges jsonb, impound boolean, sig text)
        ON CONFLICT (user_id, client_id) DO UPDATE SET
          kind = EXCLUDED.kind, stop_at = EXCLUDED.stop_at, fines_count = EXCLUDED.fines_count,
          fines_total = EXCLUDED.fines_total, charges = EXCLUDED.charges, impound = EXCLUDED.impound,
          sig = EXCLUDED.sig, updated_at = NOW()
        RETURNING id`;
      saved = res.length;
    }
    const del = deletes.filter((x) => /^[A-Za-z0-9_.:-]{1,64}$/.test(x));
    if (del.length) {
      const res = await sql`DELETE FROM reports WHERE user_id = ${me.id} AND client_id = ANY(${del}::text[]) RETURNING id`;
      deleted = res.length;
    }
    return json({ ok: true, saved, deleted, skipped });
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
