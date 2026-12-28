// Database access. Neon Postgres, connected through Vercel Storage
// (Vercel injects DATABASE_URL). Usernames are stored lowercase in `username`
// for uniqueness, with the original capitalization in `display_name`.

import { neon } from "@neondatabase/serverless";

let sql = null;

export function db() {
  if (globalThis.__TEST_SQL) return globalThis.__TEST_SQL; // local tests only
  if (!sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    sql = neon(url);
  }
  return sql;
}

let schemaReady = false;

export async function ensureSchema() {
  if (schemaReady) return;
  const sql = db();
  await sql`CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'pending',
    token_version INTEGER NOT NULL DEFAULT 0,
    must_change BOOLEAN NOT NULL DEFAULT FALSE,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    note TEXT,
    approved_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login TIMESTAMPTZ
  )`;
  // Which wording preset (1 or 2) an admin has assigned. NULL = not assigned yet.
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS preset_group INTEGER`;
  // Per user, per topic: bitmask of used wordings (bit 0 = wording 1) and the wording currently in use.
  await sql`CREATE TABLE IF NOT EXISTS preset_state (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    active INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, topic)
  )`;
  // Officer profile, used by tools like the Traffic Citation Generator to fill in reports.
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS officer_name TEXT`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS officer_rank TEXT`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS officer_badge TEXT`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS officer_callsign TEXT`;
  // Leaderboard: a summary of each report an officer generates in the Citation Generator
  // (no names or plates). client_id is the report's id in the generator's own history.
  await sql`CREATE TABLE IF NOT EXISTS reports (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'citation',
    stop_at TIMESTAMPTZ NOT NULL,
    fines_count INTEGER NOT NULL DEFAULT 0,
    fines_total INTEGER NOT NULL DEFAULT 0,
    charges JSONB NOT NULL DEFAULT '[]'::jsonb,
    impound BOOLEAN NOT NULL DEFAULT FALSE,
    sig TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, client_id)
  )`;
  await sql`CREATE INDEX IF NOT EXISTS reports_stop_at_idx ON reports (stop_at)`;
  // Set when an admin clears an officer's leaderboard. Excluded reports stay stored (so the
  // generator doesn't upload them again) but no longer count. Re-syncing never clears it.
  await sql`ALTER TABLE reports ADD COLUMN IF NOT EXISTS excluded BOOLEAN NOT NULL DEFAULT FALSE`;
  // All-time carry-over: dollars an officer issued before the hub existed, added to their
  // "All time" leaderboard total only (never to day/week/month). Admins set it on #/admin.
  // NULL means never set; 0 means cleared.
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS alltime_carryover INTEGER`;
  // The carry-over is the officer's whole all-time total as of this moment, so reports with a
  // stop date on or before it are already inside it; only later reports add on top.
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS alltime_carryover_at TIMESTAMPTZ`;
  // One-time seed at the owner's request: Scott Hinsley's total since June 2025. Runs only
  // while no carry-over has ever been set, and only if exactly one approved account matches.
  await sql`UPDATE users SET alltime_carryover = 1374000, alltime_carryover_at = '2026-11-28T04:15:00Z'
    WHERE id = (SELECT MIN(id) FROM users WHERE status = 'approved'
                AND (LOWER(TRIM(officer_name)) = 'scott hinsley' OR username = 'scott hinsley')
                HAVING COUNT(*) = 1)
      AND NOT EXISTS (SELECT 1 FROM users WHERE alltime_carryover IS NOT NULL)`;
  // The first version had no cutoff and double counted reports already synced. The owner's
  // $1,374,000 was his total as of 28 Nov 2026 04:15 UTC (11:15 PM Eastern, 27 Nov).
  await sql`UPDATE users SET alltime_carryover_at = '2026-11-28T04:15:00Z'
    WHERE alltime_carryover IS NOT NULL AND alltime_carryover_at IS NULL`;
  // Quick Copy: the shared library of roleplay lines, saved when an admin edits it.
  // One row (id = 'library'); until it exists everyone gets lib/quickcopy-defaults.js.
  await sql`CREATE TABLE IF NOT EXISTS quickcopy_library (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT
  )`;
  // Citation Generator narrative wording edited by admins on #/admin/narratives. One row per
  // edited template ("<infraction>.<part>"); templates without a row use lib/narrative-defaults.js.
  await sql`CREATE TABLE IF NOT EXISTS narrative_templates (
    key TEXT PRIMARY KEY,
    text TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT
  )`;
  // Case Board: each officer's own investigation cases. The whole case (people, vehicles,
  // evidence, places, timeline, connections, leads) is one JSON document in `data`;
  // `meta` is a small summary for the case list. `version` stops two tabs overwriting each other.
  await sql`CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    data JSONB NOT NULL,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS cases_user_idx ON cases (user_id, updated_at DESC)`;
  // Photos uploaded to a case (compressed in the browser), stored as base64 with a thumbnail.
  await sql`CREATE TABLE IF NOT EXISTS case_media (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    data TEXT NOT NULL,
    thumb TEXT,
    bytes INTEGER NOT NULL DEFAULT 0,
    width INTEGER,
    height INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS case_media_case_idx ON case_media (case_id)`;
  schemaReady = true;
}

export async function getUser(username) {
  const rows = await db()`SELECT * FROM users WHERE username = ${String(username).trim().replace(/\s+/g, " ").toLowerCase()}`;
  return rows[0] || null;
}

export async function userCount() {
  const rows = await db()`SELECT COUNT(*)::int AS n FROM users`;
  return rows[0].n;
}

export function publicUser(u) {
  return {
    username: u.display_name,
    role: u.role,
    status: u.status,
    mustChange: u.must_change,
    note: u.note || "",
    createdAt: u.created_at,
    lastLogin: u.last_login,
    approvedBy: u.approved_by || null,
    presetGroup: u.preset_group || null,
    carryover: u.alltime_carryover || 0,
    profile: {
      name: u.officer_name || "",
      rank: u.officer_rank || "",
      badge: u.officer_badge || "",
      callsign: u.officer_callsign || "",
    },
  };
}

// Blue Line Grill (api/grill.js): the food truck business, shared by every approved user.
// Kept out of ensureSchema() so other tools' cold starts don't pay for it.
// Money is whole in-game dollars. Every ticket line keeps the name and price charged at the
// time (snapshots), so editing the menu never changes old tickets or sales.
let grillReady = false;

export const GRILL_SEED_MENU = [
  ["Cheeseburger", "food", 250, "/grill/img/cheeseburger.webp", "Flame-grilled patty, melted cheese, toasted bun"],
  ["French Fries", "food", 125, "/grill/img/french-fries.webp", "Golden, crispy fries with sea salt"],
  ["Baked Potato", "food", 200, "/grill/img/baked-potato.webp", "Oven-baked, butter and seasoning"],
  ["Rice Bowl", "food", 150, "/grill/img/rice-bowl.webp", "Steamed rice, simple and filling"],
  ["Salad", "food", 150, "/grill/img/salad.webp", "Fresh greens, garden vegetables"],
  ["E-Cola", "drink", 100, "", "Ice-cold soda"],
  ["Water", "drink", 100, "", "Bottled, ice-cold"],
];
// The Chef's Special, added once (December 2026) to menus that already exist. It's featured:
// listed first and highlighted on the order screens, the menu and the menu board.
export const GRILL_SPECIAL = ["Watch Commander", "food", 500, "/grill/img/chefs-special.webp",
  "Thick flame-grilled patty, melted cheddar, crisp lettuce, ripe tomato and smoky house sauce"];
// The special's first description, from when its picture was a double cheeseburger.
const GRILL_SPECIAL_OLD_DESC = "Two flame-grilled patties, double cheese, crisp lettuce and our smoky house sauce";
export const GRILL_SEED_CATEGORIES = ["Stock / Supplies", "Fuel", "Truck Maintenance", "Permits / Licensing", "Equipment", "Other"];

export async function ensureGrillSchema() {
  if (grillReady) return;
  await ensureSchema();
  const sql = db();
  await sql`CREATE TABLE IF NOT EXISTS grill_menu_items (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'food',
    price INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE SEQUENCE IF NOT EXISTS grill_ticket_number_seq`;
  await sql`CREATE TABLE IF NOT EXISTS grill_tickets (
    id SERIAL PRIMARY KEY,
    ticket_number INTEGER NOT NULL DEFAULT nextval('grill_ticket_number_seq'),
    customer_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    paid BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT NOT NULL DEFAULT '',
    total INTEGER NOT NULL DEFAULT 0,
    walkup BOOLEAN NOT NULL DEFAULT FALSE,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    version INTEGER NOT NULL DEFAULT 1
  )`;
  // When the ticket was marked paid (the time printed on its receipt). NULL while unpaid.
  await sql`ALTER TABLE grill_tickets ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`;
  // Tip on top of the items. `total` stays the items only (what sales per item add up to);
  // what the customer paid is total + tip.
  await sql`ALTER TABLE grill_tickets ADD COLUMN IF NOT EXISTS tip INTEGER NOT NULL DEFAULT 0`;
  await sql`CREATE INDEX IF NOT EXISTS grill_tickets_status_idx ON grill_tickets (status, completed_at)`;
  await sql`CREATE TABLE IF NOT EXISTS grill_ticket_items (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES grill_tickets(id) ON DELETE CASCADE,
    menu_item_id INTEGER REFERENCES grill_menu_items(id) ON DELETE SET NULL,
    item_name_snapshot TEXT NOT NULL,
    unit_price_snapshot INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    fulfilled INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`;
  await sql`CREATE INDEX IF NOT EXISTS grill_ticket_items_ticket_idx ON grill_ticket_items (ticket_id)`;
  await sql`CREATE TABLE IF NOT EXISTS grill_expenses (
    id SERIAL PRIMARY KEY,
    spent_at TIMESTAMPTZ NOT NULL,
    amount INTEGER NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    vendor TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS grill_expenses_spent_idx ON grill_expenses (spent_at)`;
  // Small settings (expense categories, whether the menu was seeded) as JSON by key.
  await sql`CREATE TABLE IF NOT EXISTS grill_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  // Seed the starting menu and expense categories once. The flag rows mean deleting
  // every item later never brings the defaults back.
  const seeded = await sql`INSERT INTO grill_settings (key, value) VALUES ('menu_seeded', 'true'::jsonb)
    ON CONFLICT (key) DO NOTHING RETURNING key`;
  if (seeded.length) {
    for (let i = 0; i < GRILL_SEED_MENU.length; i++) {
      const [name, category, price, image, description] = GRILL_SEED_MENU[i];
      await sql`INSERT INTO grill_menu_items (name, category, price, image, description, sort_order)
        VALUES (${name}, ${category}, ${price}, ${image}, ${description}, ${i})`;
    }
  }
  await sql`ALTER TABLE grill_menu_items ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE`;
  const special = await sql`INSERT INTO grill_settings (key, value) VALUES ('special_seeded', 'true'::jsonb)
    ON CONFLICT (key) DO NOTHING RETURNING key`;
  if (special.length) {
    const [name, category, price, image, description] = GRILL_SPECIAL;
    const have = await sql`SELECT 1 FROM grill_menu_items WHERE LOWER(name) = ${name.toLowerCase()}`;
    if (!have.length) await sql`INSERT INTO grill_menu_items (name, category, price, image, description, featured, sort_order)
      VALUES (${name}, ${category}, ${price}, ${image}, ${description}, TRUE, (SELECT COALESCE(MIN(sort_order), 0) - 1 FROM grill_menu_items))`;
  }
  // The special's picture changed to a single-patty burger with tomato; bring the description along,
  // but only where nobody has edited it since.
  await sql`UPDATE grill_menu_items SET description = ${GRILL_SPECIAL[4]} WHERE description = ${GRILL_SPECIAL_OLD_DESC}`;
  await sql`INSERT INTO grill_settings (key, value) VALUES ('expense_categories', ${JSON.stringify(GRILL_SEED_CATEGORIES)}::jsonb)
    ON CONFLICT (key) DO NOTHING`;
  grillReady = true;
}
