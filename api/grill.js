// /api/grill?action=...   Blue Line Grill, Scott Hinsley's off-duty food truck (grill.js).
// Every approved user sees and runs the same business (the owner's choice, December 2026).
//
// GET  board                      -> { menu, categories, active, recent, summary, top, owed, serverNow }
// GET  history&q=&from=&to=&status=all|completed|cancelled&page=   -> { tickets, more }
// GET  sales&period=day|week|month|all|custom&offset=&from=&to=     -> { range, items, totals, series, unit }
// GET  expenses&period=...&category=                                -> { range, expenses, byCategory, total }
// POST ticket-create { customer, notes, paid, items: [{ menuItemId, qty }] }        -> { ticket }
// POST quick-sale    { items, paid, customer?, notes? }   (a ticket completed at once) -> { ticket }
// POST ticket-edit   { id, base, customer, notes, paid, items }   409 if base isn't the version
// POST ticket-status { id, status }      open | in_progress | ready | completed | cancelled
// POST ticket-paid   { id, paid }
// POST ticket-tip    { id, tip }      create, quick-sale and edit also take `tip`
// POST ticket-fulfill { itemId, fulfilled }   how many of that line have been handed over
// POST ticket-delete { id }
// POST menu-save { id?, name, category, price, description, image, active, featured }   menu-delete { id }
// POST menu-order { ids }
// POST expense-save { id?, spentAt: "YYYY-MM-DDTHH:MM" (server time), amount, category, description, vendor }
// POST expense-delete { id }     categories-save { categories }
// POST board-save { top, tagline, footBold, footLine, pictures, descriptions }   (menu board text; empty = default)
//
// Money is whole in-game dollars. Server time is UTC. Sales and expenses roll over at 4 AM US
// Eastern like the Leaderboard (owner's choice): days 4 AM to 4 AM, weeks from Monday, months
// from the 1st. A completed ticket counts as sold at completed_at; cancelled ones never count.

import { json } from "../lib/auth.js";
import { db, ensureGrillSchema } from "../lib/db.js";
import { currentUser } from "../lib/session.js";

const STATUSES = ["open", "in_progress", "ready", "completed", "cancelled"];
const ACTIVE = ["open", "in_progress", "ready"];
const MAX_LINES = 30;
const MAX_QTY = 99;
const MAX_PRICE = 100000;
const MAX_EXPENSE = 10000000;
const MAX_TIP = 100000;
// Tips: whole dollars, 0 to MAX_TIP. Blank means no tip; anything else that isn't a number is refused.
function tipOf(v) {
  if (v === undefined || v === null || String(v).trim() === "") return 0;
  return int(v, 0, MAX_TIP);
}
const TIP_ERROR = `The tip must be a whole number of dollars, from 0 to ${MAX_TIP}.`;

// ---------- periods (4 AM US Eastern, same as api/reports.js) ----------
const DAY_TZ = "America/New_York";
const RESET_HOUR = 4;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const tzParts = new Intl.DateTimeFormat("en-US", {
  timeZone: DAY_TZ, hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});
function zoned(date) {
  const p = {};
  tzParts.formatToParts(date).forEach((x) => { if (x.type !== "literal") p[x.type] = +x.value; });
  return { y: p.year, mo: p.month - 1, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}
function zonedReset(y, mo, d) {
  const wall = Date.UTC(y, mo, d, RESET_HOUR);
  const offsetAt = (t) => { const z = zoned(new Date(t)); return Date.UTC(z.y, z.mo, z.d, z.h, z.mi, z.s) - Math.floor(t / 1000) * 1000; };
  let t = wall - offsetAt(wall);
  t = wall - offsetAt(t);
  return new Date(t);
}
const dayLabel = (x) => `${String(x.getUTCDate()).padStart(2, "0")}/${MONTHS[x.getUTCMonth()]}/${x.getUTCFullYear()}`;
const ymd = (x) => x.toISOString().slice(0, 10);

// The business day right now (before 4 AM Eastern it's still yesterday), as a UTC-midnight Date.
function businessToday() {
  const et = zoned(new Date());
  return new Date(Date.UTC(et.y, et.mo, et.d - (et.h < RESET_HOUR ? 1 : 0)));
}

function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// [start, end) plus labels. For "custom", from/to are business days (inclusive).
function periodRange(period, offset, from, to) {
  offset = Math.min(0, Math.max(-520, parseInt(offset, 10) || 0));
  const today = businessToday();
  const y = today.getUTCFullYear(), mo = today.getUTCMonth(), d = today.getUTCDate();
  if (period === "day") {
    const s = zonedReset(y, mo, d + offset), e = zonedReset(y, mo, d + offset + 1);
    return { start: s, end: e, label: offset === 0 ? "Today" : offset === -1 ? "Yesterday" : dayLabel(s), range: dayLabel(s), offset };
  }
  if (period === "week") {
    const dow = (today.getUTCDay() + 6) % 7;
    const s = zonedReset(y, mo, d - dow + 7 * offset), e = zonedReset(y, mo, d - dow + 7 * offset + 7);
    return { start: s, end: e, label: offset === 0 ? "This week" : offset === -1 ? "Last week" : `Week of ${dayLabel(s)}`, range: `${dayLabel(s)} to ${dayLabel(new Date(e.getTime() - 86400e3))}`, offset };
  }
  if (period === "month") {
    const s = zonedReset(y, mo + offset, 1), e = zonedReset(y, mo + offset + 1, 1);
    const name = s.toLocaleString("en-US", { month: "long", timeZone: "UTC" }) + " " + s.getUTCFullYear();
    return { start: s, end: e, label: offset === 0 ? "This month" : offset === -1 ? "Last month" : name, range: name, offset };
  }
  if (period === "custom") {
    let a = parseDay(from) || today, b = parseDay(to) || a;
    if (b < a) [a, b] = [b, a];
    const s = zonedReset(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
    const e = zonedReset(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() + 1);
    const same = ymd(a) === ymd(b);
    return { start: s, end: e, label: same ? dayLabel(a) : "Custom range", range: same ? dayLabel(a) : `${dayLabel(a)} to ${dayLabel(b)}`, from: ymd(a), to: ymd(b), offset: 0 };
  }
  return { start: new Date(Date.UTC(2000, 0, 1)), end: new Date(Date.UTC(2100, 0, 1)), label: "All time", range: "Everything on record", offset: 0 };
}

// ---------- cleaning ----------
const str = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const text = (v, n) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, n) : "");
const int = (v, min, max) => {
  const n = Math.round(Number(String(v ?? "").replace(/[$,\s]/g, "")));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const iso = (t) => (t ? new Date(t).toISOString() : null);

// Server-time "YYYY-MM-DDTHH:MM" -> Date (it's UTC, the server's clock).
function parseStamp(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(s || ""));
  if (!m || +m[4] > 23 || +m[5] > 59) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// [{ menuItemId, qty }] -> lines priced from the menu, merging repeats of the same item.
async function priceLines(sql, raw, { allowInactive = [] } = {}) {
  if (!Array.isArray(raw)) return { error: "Add at least one item." };
  const want = new Map();
  for (const l of raw.slice(0, MAX_LINES * 2)) {
    const id = int(l && l.menuItemId, 1, 2147483647);
    const qty = int(l && l.qty, 0, MAX_QTY);
    if (!id || !qty) continue;
    want.set(id, Math.min(MAX_QTY, (want.get(id) || 0) + qty));
  }
  if (!want.size) return { error: "Add at least one item." };
  if (want.size > MAX_LINES) return { error: `A ticket can have up to ${MAX_LINES} different items.` };
  const menu = await sql`SELECT id, name, price, active FROM grill_menu_items WHERE id = ANY(${[...want.keys()]})`;
  const byId = new Map(menu.map((m) => [m.id, m]));
  const lines = [];
  for (const [id, qty] of want) {
    const m = byId.get(id);
    if (!m) return { error: "One of those items isn't on the menu anymore. Refresh and try again." };
    if (!m.active && !allowInactive.includes(id)) return { error: `${m.name} is switched off on the menu.` };
    lines.push({ menuItemId: id, name: m.name, price: m.price, qty });
  }
  return { lines };
}

async function insertLines(sql, ticketId, lines, fulfilledAll) {
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    await sql`INSERT INTO grill_ticket_items (ticket_id, menu_item_id, item_name_snapshot, unit_price_snapshot, quantity, fulfilled, sort_order)
      VALUES (${ticketId}, ${l.menuItemId}, ${l.name}, ${l.price}, ${l.qty}, ${fulfilledAll ? l.qty : Math.min(l.fulfilled || 0, l.qty)}, ${i})`;
  }
}

const ticketOut = (t, items) => ({
  id: t.id, number: t.ticket_number, customer: t.customer_name, status: t.status, paid: t.paid, notes: t.notes,
  total: t.total, tip: t.tip || 0, walkup: t.walkup, createdBy: t.created_by, createdAt: iso(t.created_at), updatedAt: iso(t.updated_at),
  completedAt: iso(t.completed_at), version: t.version,
  // Tickets paid before paid_at existed fall back to when they were completed or last changed.
  paidAt: t.paid ? iso(t.paid_at || t.completed_at || t.updated_at) : null,
  items: (items || []).map((i) => ({ id: i.id, menuItemId: i.menu_item_id, name: i.item_name_snapshot, price: i.unit_price_snapshot, qty: i.quantity, fulfilled: i.fulfilled })),
});

async function withItems(sql, rows) {
  if (!rows.length) return [];
  const items = await sql`SELECT * FROM grill_ticket_items WHERE ticket_id = ANY(${rows.map((r) => r.id)}) ORDER BY sort_order, id`;
  const by = new Map();
  items.forEach((i) => { if (!by.has(i.ticket_id)) by.set(i.ticket_id, []); by.get(i.ticket_id).push(i); });
  return rows.map((r) => ticketOut(r, by.get(r.id)));
}

async function getTicket(sql, id) {
  const rows = await sql`SELECT * FROM grill_tickets WHERE id = ${id}`;
  return rows.length ? (await withItems(sql, rows))[0] : null;
}

const menuOut = (m) => ({ id: m.id, name: m.name, category: m.category, price: m.price, description: m.description, image: m.image, active: m.active, featured: !!m.featured, sortOrder: m.sort_order });

// The menu board's own text and options. Items and prices always come from the menu.
const BOARD_DEFAULTS = { top: "LOS SANTOS · EST. 2026", tagline: "Proudly serving those who serve.", footBold: "HOT FOOD · FAST RESPONSE", footLine: "Ask about our daily specials", pictures: true, descriptions: true };
function cleanBoard(v) {
  const o = v && typeof v === "object" ? v : {};
  return {
    top: str(o.top, 40), tagline: str(o.tagline, 70), footBold: str(o.footBold, 40), footLine: str(o.footLine, 60),
    pictures: o.pictures !== false, descriptions: o.descriptions !== false,
  };
}
async function boardSettings(sql) {
  const r = await sql`SELECT value FROM grill_settings WHERE key = 'menu_board'`;
  return cleanBoard(r.length ? r[0].value : {});
}

async function categories(sql) {
  const r = await sql`SELECT value FROM grill_settings WHERE key = 'expense_categories'`;
  return r.length && Array.isArray(r[0].value) ? r[0].value : [];
}

const who = (me) => me.officer_name || me.display_name;

// ---------- money for a period ----------
async function totals(sql, range) {
  // Revenue is what customers paid: items plus tips. `tips` is shown on its own as well.
  const [rev] = await sql`SELECT COALESCE(SUM(total + tip), 0)::int AS revenue, COALESCE(SUM(tip), 0)::int AS tips, COUNT(*)::int AS orders
    FROM grill_tickets WHERE status = 'completed' AND completed_at >= ${range.start} AND completed_at < ${range.end}`;
  const [units] = await sql`SELECT COALESCE(SUM(i.quantity), 0)::int AS units FROM grill_ticket_items i JOIN grill_tickets t ON t.id = i.ticket_id
    WHERE t.status = 'completed' AND t.completed_at >= ${range.start} AND t.completed_at < ${range.end}`;
  const [exp] = await sql`SELECT COALESCE(SUM(amount), 0)::int AS expenses FROM grill_expenses
    WHERE spent_at >= ${range.start} AND spent_at < ${range.end}`;
  return { revenue: rev.revenue, tips: rev.tips, orders: rev.orders, units: units.units, expenses: exp.expenses, profit: rev.revenue - exp.expenses };
}

async function itemSales(sql, range) {
  // Grouped by menu item, so a renamed item keeps its history. Items deleted from the menu
  // are grouped by the name they were sold under.
  const rows = await sql`SELECT COALESCE(m.name, MAX(i.item_name_snapshot)) AS name, i.menu_item_id AS id, MAX(m.category) AS category,
      SUM(i.quantity)::int AS units, SUM(i.quantity * i.unit_price_snapshot)::int AS revenue
    FROM grill_ticket_items i JOIN grill_tickets t ON t.id = i.ticket_id LEFT JOIN grill_menu_items m ON m.id = i.menu_item_id
    WHERE t.status = 'completed' AND t.completed_at >= ${range.start} AND t.completed_at < ${range.end}
    GROUP BY i.menu_item_id, m.name, CASE WHEN i.menu_item_id IS NULL THEN i.item_name_snapshot END
    ORDER BY units DESC, revenue DESC`;
  return rows.map((r) => ({ id: r.id, name: r.name, category: r.category || "", units: r.units, revenue: r.revenue }));
}

export async function GET(request) {
  try {
    await ensureGrillSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const sql = db();
    const q = new URL(request.url).searchParams;
    const action = q.get("action");

    if (action === "board") {
      // Featured items (the Chef's Special) always come first.
      const menu = await sql`SELECT * FROM grill_menu_items ORDER BY featured DESC, sort_order, id`;
      const activeRows = await sql`SELECT * FROM grill_tickets WHERE status = ANY(${ACTIVE}) ORDER BY created_at`;
      const recentT = await sql`SELECT * FROM grill_tickets ORDER BY updated_at DESC LIMIT 8`;
      const recentE = await sql`SELECT * FROM grill_expenses ORDER BY created_at DESC LIMIT 6`;
      const summary = {};
      for (const p of ["day", "week", "month", "all"]) summary[p] = await totals(sql, periodRange(p));
      const monthTop = (await itemSales(sql, periodRange("month")))[0] || null;
      const allTop = (await itemSales(sql, periodRange("all")))[0] || null;
      const [owed] = await sql`SELECT COALESCE(SUM(total + tip), 0)::int AS total, COUNT(*)::int AS n FROM grill_tickets
        WHERE status = 'completed' AND NOT paid`;
      return json({
        menu: menu.map(menuOut),
        categories: await categories(sql),
        boardText: await boardSettings(sql), boardDefaults: BOARD_DEFAULTS,
        active: await withItems(sql, activeRows),
        recent: { tickets: await withItems(sql, recentT), expenses: recentE.map(expenseOut) },
        summary, top: { month: monthTop, all: allTop }, owed,
        serverNow: new Date().toISOString(),
        businessDay: ymd(businessToday()),
      });
    }

    if (action === "history") {
      const status = ["completed", "cancelled"].includes(q.get("status")) ? [q.get("status")] : ["completed", "cancelled"];
      const term = str(q.get("q"), 60).toLowerCase();
      const like = "%" + term.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
      const hasRange = q.get("from") || q.get("to");
      const r = hasRange ? periodRange("custom", 0, q.get("from") || q.get("to"), q.get("to") || q.get("from")) : periodRange("all");
      const page = Math.max(0, Math.min(1000, parseInt(q.get("page"), 10) || 0));
      const rows = await sql`SELECT * FROM grill_tickets WHERE status = ANY(${status})
        AND COALESCE(completed_at, updated_at) >= ${r.start} AND COALESCE(completed_at, updated_at) < ${r.end}
        AND (${term} = '' OR LOWER(customer_name) LIKE ${like} OR ticket_number::text = ${term.replace(/^#0*/, "")})
        ORDER BY COALESCE(completed_at, updated_at) DESC LIMIT 51 OFFSET ${page * 50}`;
      return json({ tickets: await withItems(sql, rows.slice(0, 50)), more: rows.length > 50, range: { label: r.label, range: r.range } });
    }

    if (action === "sales") {
      const period = ["day", "week", "month", "all", "custom"].includes(q.get("period")) ? q.get("period") : "day";
      const r = periodRange(period, q.get("offset"), q.get("from"), q.get("to"));
      const items = await itemSales(sql, r);
      const t = await totals(sql, r);
      // Revenue over time: by hour for one day, by business day up to ~2 months, by month beyond.
      let start = r.start;
      if (period === "all") {
        const [first] = await sql`SELECT MIN(completed_at) AS t FROM grill_tickets WHERE status = 'completed'`;
        start = first.t ? new Date(first.t) : new Date();
      }
      const spanDays = (Math.min(r.end.getTime(), Date.now() + 86400e3) - start.getTime()) / 86400e3;
      const unit = spanDays <= 1.05 ? "hour" : spanDays <= 62 ? "day" : "month";
      const fmt = unit === "hour" ? "HH24" : unit === "day" ? "YYYY-MM-DD" : "YYYY-MM";
      // Hours are server time (UTC); days and months are business days (4 AM Eastern).
      const series = unit === "hour"
        ? await sql`SELECT to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24') AS k, SUM(total + tip)::int AS revenue, COUNT(*)::int AS orders
            FROM grill_tickets WHERE status = 'completed' AND completed_at >= ${r.start} AND completed_at < ${r.end} GROUP BY k ORDER BY k`
        : await sql`SELECT to_char((completed_at AT TIME ZONE ${DAY_TZ}) - INTERVAL '4 hours', ${fmt}) AS k, SUM(total + tip)::int AS revenue, COUNT(*)::int AS orders
            FROM grill_tickets WHERE status = 'completed' AND completed_at >= ${r.start} AND completed_at < ${r.end} GROUP BY k ORDER BY k`;
      return json({
        range: { label: r.label, range: r.range, offset: r.offset, from: r.from || ymd(new Date(start.getTime())), to: r.to || null, start: iso(start), end: iso(r.end) },
        items, totals: t, series, unit,
      });
    }

    if (action === "expenses") {
      const period = ["day", "week", "month", "all", "custom"].includes(q.get("period")) ? q.get("period") : "month";
      const r = periodRange(period, q.get("offset"), q.get("from"), q.get("to"));
      const cat = str(q.get("category"), 60);
      const rows = await sql`SELECT * FROM grill_expenses WHERE spent_at >= ${r.start} AND spent_at < ${r.end}
        AND (${cat} = '' OR category = ${cat}) ORDER BY spent_at DESC, id DESC LIMIT 500`;
      const byCat = await sql`SELECT category, SUM(amount)::int AS total, COUNT(*)::int AS n FROM grill_expenses
        WHERE spent_at >= ${r.start} AND spent_at < ${r.end} GROUP BY category ORDER BY total DESC`;
      const total = byCat.reduce((s, c) => s + (cat && c.category !== cat ? 0 : c.total), 0);
      return json({ range: { label: r.label, range: r.range, offset: r.offset, from: r.from || null, to: r.to || null }, expenses: rows.map(expenseOut), byCategory: byCat, total, categories: await categories(sql) });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}

function expenseOut(e) {
  return { id: e.id, spentAt: iso(e.spent_at), amount: e.amount, category: e.category, description: e.description, vendor: e.vendor, createdBy: e.created_by, createdAt: iso(e.created_at) };
}

export async function POST(request) {
  try {
    await ensureGrillSchema();
    const me = await currentUser(request);
    if (!me) return json({ error: "Not signed in." }, 401);
    const sql = db();
    const action = new URL(request.url).searchParams.get("action");
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }
    const id = int(b.id, 1, 2147483647);

    // ----- tickets -----
    if (action === "ticket-create" || action === "quick-sale") {
      const quick = action === "quick-sale";
      const customer = str(b.customer, 60) || (quick ? "Walk-up" : "");
      if (!customer) return json({ error: "Type the customer's name." }, 400);
      const p = await priceLines(sql, b.items);
      if (p.error) return json({ error: p.error }, 400);
      const total = p.lines.reduce((s, l) => s + l.price * l.qty, 0);
      const tip = tipOf(b.tip);
      if (tip === null) return json({ error: TIP_ERROR }, 400);
      const paid = quick ? b.paid !== false : !!b.paid;
      const [t] = quick
        ? await sql`INSERT INTO grill_tickets (customer_name, status, paid, paid_at, notes, total, tip, walkup, created_by, completed_at)
            VALUES (${customer}, 'completed', ${paid}, ${paid ? new Date() : null}, ${text(b.notes, 500)}, ${total}, ${tip}, TRUE, ${who(me)}, NOW()) RETURNING id`
        : await sql`INSERT INTO grill_tickets (customer_name, status, paid, paid_at, notes, total, tip, created_by)
            VALUES (${customer}, 'open', ${paid}, ${paid ? new Date() : null}, ${text(b.notes, 500)}, ${total}, ${tip}, ${who(me)}) RETURNING id`;
      await insertLines(sql, t.id, p.lines, quick);
      return json({ ok: true, ticket: await getTicket(sql, t.id) });
    }

    if (action === "ticket-edit") {
      const cur = id && await getTicket(sql, id);
      if (!cur) return json({ error: "That ticket doesn't exist anymore." }, 404);
      if (Number(b.base) !== cur.version) return json({ error: "This ticket was changed by someone else while you were editing. Your changes weren't saved.", conflict: true, ticket: cur }, 409);
      const customer = str(b.customer, 60);
      if (!customer) return json({ error: "Type the customer's name." }, 400);
      // Lines already on the ticket keep the price and name charged at the time.
      const old = new Map(cur.items.filter((i) => i.menuItemId).map((i) => [i.menuItemId, i]));
      const p = await priceLines(sql, b.items, { allowInactive: [...old.keys()] });
      if (p.error) return json({ error: p.error }, 400);
      const lines = p.lines.map((l) => {
        const o = old.get(l.menuItemId);
        return o ? { ...l, name: o.name, price: o.price, fulfilled: o.fulfilled } : l;
      });
      const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const tip = b.tip === undefined ? cur.tip : tipOf(b.tip);
      if (tip === null) return json({ error: TIP_ERROR }, 400);
      const done = cur.status === "completed";
      // A ticket that was already paid keeps its payment time.
      const rows = await sql`UPDATE grill_tickets SET customer_name = ${customer}, notes = ${text(b.notes, 500)}, paid = ${!!b.paid},
          paid_at = CASE WHEN ${!!b.paid} THEN COALESCE(CASE WHEN paid THEN paid_at END, NOW()) ELSE NULL END,
          total = ${total}, tip = ${tip}, updated_at = NOW(), version = version + 1
        WHERE id = ${id} AND version = ${cur.version} RETURNING id`;
      if (!rows.length) return json({ error: "This ticket was changed by someone else while you were editing. Your changes weren't saved.", conflict: true }, 409);
      await sql`DELETE FROM grill_ticket_items WHERE ticket_id = ${id}`;
      await insertLines(sql, id, lines, done);
      return json({ ok: true, ticket: await getTicket(sql, id) });
    }

    if (action === "ticket-status") {
      const status = STATUSES.includes(b.status) ? b.status : null;
      if (!id || !status) return json({ error: "Unknown status." }, 400);
      const rows = status === "completed"
        ? await sql`UPDATE grill_tickets SET status = 'completed', completed_at = COALESCE(completed_at, NOW()), updated_at = NOW(), version = version + 1
            WHERE id = ${id} RETURNING id`
        : await sql`UPDATE grill_tickets SET status = ${status}, completed_at = NULL, updated_at = NOW(), version = version + 1
            WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That ticket doesn't exist anymore." }, 404);
      // Completing a ticket means everything was handed over.
      if (status === "completed") await sql`UPDATE grill_ticket_items SET fulfilled = quantity WHERE ticket_id = ${id}`;
      return json({ ok: true, ticket: await getTicket(sql, id) });
    }

    if (action === "ticket-tip") {
      const tip = tipOf(b.tip);
      if (tip === null) return json({ error: TIP_ERROR }, 400);
      const rows = await sql`UPDATE grill_tickets SET tip = ${tip}, updated_at = NOW(), version = version + 1 WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That ticket doesn't exist anymore." }, 404);
      return json({ ok: true, ticket: await getTicket(sql, id) });
    }

    if (action === "ticket-paid") {
      const rows = await sql`UPDATE grill_tickets SET paid = ${!!b.paid},
          paid_at = CASE WHEN ${!!b.paid} THEN COALESCE(CASE WHEN paid THEN paid_at END, NOW()) ELSE NULL END,
          updated_at = NOW(), version = version + 1 WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That ticket doesn't exist anymore." }, 404);
      return json({ ok: true, ticket: await getTicket(sql, id) });
    }

    if (action === "ticket-fulfill") {
      const itemId = int(b.itemId, 1, 2147483647);
      const n = int(b.fulfilled, 0, MAX_QTY);
      if (!itemId || n === null) return json({ error: "Couldn't tick that off." }, 400);
      const rows = await sql`UPDATE grill_ticket_items SET fulfilled = LEAST(${n}, quantity) WHERE id = ${itemId} RETURNING ticket_id`;
      if (!rows.length) return json({ error: "That item isn't on the ticket anymore. Refresh the page." }, 404);
      await sql`UPDATE grill_tickets SET updated_at = NOW(), version = version + 1 WHERE id = ${rows[0].ticket_id}`;
      return json({ ok: true, ticket: await getTicket(sql, rows[0].ticket_id) });
    }

    if (action === "ticket-delete") {
      const rows = await sql`DELETE FROM grill_tickets WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That ticket doesn't exist anymore." }, 404);
      return json({ ok: true });
    }

    // ----- menu -----
    if (action === "menu-save") {
      const name = str(b.name, 40);
      const price = int(b.price, 0, MAX_PRICE);
      const category = b.category === "drink" ? "drink" : "food";
      const image = str(b.image, 400);
      if (!name) return json({ error: "Give the item a name." }, 400);
      if (price === null) return json({ error: `The price must be a whole number from 0 to ${MAX_PRICE}.` }, 400);
      if (image && !/^(\/grill\/img\/[\w-]+\.(webp|png|jpe?g)|https:\/\/\S+)$/i.test(image)) return json({ error: "The picture must be one of the built-in pictures or an https:// link." }, 400);
      const dupe = await sql`SELECT 1 FROM grill_menu_items WHERE LOWER(name) = ${name.toLowerCase()} AND id <> ${id || 0}`;
      if (dupe.length) return json({ error: `There's already an item called ${name}.` }, 400);
      const active = b.active !== false;
      const featured = !!b.featured;
      const rows = id
        ? await sql`UPDATE grill_menu_items SET name = ${name}, category = ${category}, price = ${price}, description = ${str(b.description, 120)},
            image = ${image}, active = ${active}, featured = ${featured} WHERE id = ${id} RETURNING *`
        : await sql`INSERT INTO grill_menu_items (name, category, price, description, image, active, featured, sort_order)
            VALUES (${name}, ${category}, ${price}, ${str(b.description, 120)}, ${image}, ${active}, ${featured},
              (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM grill_menu_items)) RETURNING *`;
      if (!rows.length) return json({ error: "That item doesn't exist anymore." }, 404);
      return json({ ok: true, item: menuOut(rows[0]) });
    }

    if (action === "menu-delete") {
      // Old tickets keep the item's name and price (snapshots), so deleting is safe.
      const rows = await sql`DELETE FROM grill_menu_items WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That item doesn't exist anymore." }, 404);
      return json({ ok: true });
    }

    if (action === "menu-order") {
      const ids = Array.isArray(b.ids) ? b.ids.map((x) => int(x, 1, 2147483647)).filter(Boolean).slice(0, 200) : [];
      for (let i = 0; i < ids.length; i++) await sql`UPDATE grill_menu_items SET sort_order = ${i} WHERE id = ${ids[i]}`;
      return json({ ok: true });
    }

    // ----- expenses -----
    if (action === "expense-save") {
      const at = parseStamp(b.spentAt);
      const amount = int(b.amount, 1, MAX_EXPENSE);
      const category = str(b.category, 60);
      if (!at) return json({ error: "Pick the date and a 24 hour time (HH:MM)." }, 400);
      if (at.getTime() > Date.now() + 36 * 3600e3) return json({ error: "That date is in the future." }, 400);
      if (amount === null) return json({ error: "The amount must be a whole number of dollars." }, 400);
      if (!category) return json({ error: "Pick a category." }, 400);
      const rows = id
        ? await sql`UPDATE grill_expenses SET spent_at = ${at}, amount = ${amount}, category = ${category},
            description = ${str(b.description, 200)}, vendor = ${str(b.vendor, 80)} WHERE id = ${id} RETURNING *`
        : await sql`INSERT INTO grill_expenses (spent_at, amount, category, description, vendor, created_by)
            VALUES (${at}, ${amount}, ${category}, ${str(b.description, 200)}, ${str(b.vendor, 80)}, ${who(me)}) RETURNING *`;
      if (!rows.length) return json({ error: "That expense doesn't exist anymore." }, 404);
      return json({ ok: true, expense: expenseOut(rows[0]) });
    }

    if (action === "expense-delete") {
      const rows = await sql`DELETE FROM grill_expenses WHERE id = ${id} RETURNING id`;
      if (!rows.length) return json({ error: "That expense doesn't exist anymore." }, 404);
      return json({ ok: true });
    }

    if (action === "board-save") {
      const board = cleanBoard(b);
      await sql`INSERT INTO grill_settings (key, value, updated_at) VALUES ('menu_board', ${JSON.stringify(board)}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`;
      return json({ ok: true, boardText: board });
    }

    if (action === "categories-save") {
      const seen = new Set();
      const list = (Array.isArray(b.categories) ? b.categories : []).map((c) => str(c, 40)).filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase())).slice(0, 30);
      if (!list.length) return json({ error: "Keep at least one category." }, 400);
      await sql`INSERT INTO grill_settings (key, value, updated_at) VALUES ('expense_categories', ${JSON.stringify(list)}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`;
      return json({ ok: true, categories: list });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
