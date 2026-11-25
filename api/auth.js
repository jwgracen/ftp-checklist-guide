// /api/auth?action=...
// GET  status  -> { hasUsers }             (public; tells the sign-in page whether to show first-time setup)
// GET  me      -> current user             (signed in)
// POST login, register, logout, password, profile

import {
  createSession, sessionCookie, clearCookie, json,
  hashPassword, verifyPassword, sha256Hex, safeEqual,
  normalizeUsername, usernameError, passwordError,
  SETUP_HASH, MAX_FAILED, LOCK_MINUTES,
} from "../lib/auth.js";
import { db, ensureSchema, getUser, userCount, publicUser } from "../lib/db.js";
import { currentUser } from "../lib/session.js";

async function body(request) {
  try { return await request.json(); } catch (e) { return {}; }
}

export async function GET(request) {
  try {
    await ensureSchema();
    const action = new URL(request.url).searchParams.get("action");
    if (action === "status") {
      return json({ hasUsers: (await userCount()) > 0 });
    }
    if (action === "me") {
      const u = await currentUser(request);
      if (!u) return json({ error: "Not signed in." }, 401);
      return json({ user: publicUser(u) });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error. Check the database and AUTH_SECRET settings." }, 500);
  }
}

export async function POST(request) {
  try {
    await ensureSchema();
    const action = new URL(request.url).searchParams.get("action");
    const b = await body(request);
    const sql = db();

    // ----- sign in -----
    if (action === "login") {
      const name = normalizeUsername(b.username);
      const u = name ? await getUser(name) : null;
      const generic = "Wrong username or password.";
      if (!u) {
        await hashPassword("timing-pad"); // keep response time similar for unknown users
        return json({ error: generic }, 401);
      }
      if (u.locked_until && new Date(u.locked_until) > new Date()) {
        return json({ error: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.` }, 429);
      }
      if (!(await verifyPassword(String(b.password || ""), u.password_hash))) {
        const fails = u.failed_attempts + 1;
        if (fails >= MAX_FAILED) {
          await sql`UPDATE users SET failed_attempts = 0, locked_until = NOW() + make_interval(mins => ${LOCK_MINUTES}) WHERE id = ${u.id}`;
          return json({ error: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.` }, 429);
        }
        await sql`UPDATE users SET failed_attempts = ${fails} WHERE id = ${u.id}`;
        return json({ error: generic }, 401);
      }
      if (u.status === "pending") return json({ error: "Your account is still waiting for an admin to approve it." }, 403);
      if (u.status !== "approved") return json({ error: "This account has been disabled." }, 403);

      await sql`UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = ${u.id}`;
      const token = await createSession(u.username, u.token_version);
      return json({ ok: true, mustChange: u.must_change }, 200, { "set-cookie": sessionCookie(token) });
    }

    // ----- request an account (or create the first admin) -----
    if (action === "register") {
      const name = normalizeUsername(b.username);
      const err = usernameError(name) || passwordError(b.password);
      if (err) return json({ error: err }, 400);
      if (b.password !== b.confirm) return json({ error: "The passwords don't match." }, 400);
      const note = String(b.note || "").trim().slice(0, 120);

      const first = (await userCount()) === 0;
      if (first) {
        const code = await sha256Hex(String(b.setupCode || "").trim());
        if (!safeEqual(code, SETUP_HASH)) return json({ error: "That setup code isn't right." }, 403);
      }
      if (await getUser(name)) return json({ error: "That username is already taken." }, 409);

      const hash = await hashPassword(b.password);
      const role = first ? "admin" : "member";
      const status = first ? "approved" : "pending";
      try {
        await sql`INSERT INTO users (username, display_name, password_hash, role, status, note, approved_by, last_login, preset_group)
                  VALUES (${name.toLowerCase()}, ${name}, ${hash}, ${role}, ${status}, ${note || null}, ${first ? "setup" : null}, ${first ? new Date().toISOString() : null}, ${first ? 1 : null})`;
      } catch (e) {
        return json({ error: "That username is already taken." }, 409);
      }
      if (first) {
        const token = await createSession(name.toLowerCase(), 0);
        return json({ ok: true, admin: true }, 200, { "set-cookie": sessionCookie(token) });
      }
      return json({ ok: true, pending: true });
    }

    // ----- sign out -----
    if (action === "logout") {
      return json({ ok: true }, 200, { "set-cookie": clearCookie() });
    }

    // ----- change own password -----
    if (action === "password") {
      const u = await currentUser(request);
      if (!u) return json({ error: "Not signed in." }, 401);
      if (!(await verifyPassword(String(b.current || ""), u.password_hash))) return json({ error: "Your current password is wrong." }, 400);
      const err = passwordError(b.password);
      if (err) return json({ error: err }, 400);
      if (b.password !== b.confirm) return json({ error: "The new passwords don't match." }, 400);
      const hash = await hashPassword(b.password);
      const v = u.token_version + 1; // signs out every other device
      await sql`UPDATE users SET password_hash = ${hash}, must_change = FALSE, token_version = ${v} WHERE id = ${u.id}`;
      const token = await createSession(u.username, v);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
    }

    // ----- officer profile (name, rank, badge, callsign) -----
    if (action === "profile") {
      const u = await currentUser(request);
      if (!u) return json({ error: "Not signed in." }, 401);
      const clean = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
      const name = clean(b.name, 60);
      const rank = clean(b.rank, 60);
      const badge = clean(b.badge, 20).replace(/^#+\s*/, ""); // stored without the #; tools add it
      const callsign = clean(b.callsign, 20).toUpperCase();
      if (badge && !/^[A-Za-z0-9-]+$/.test(badge)) return json({ error: "Badge number can only have letters, numbers and dashes." }, 400);
      if (callsign && !/^[A-Z0-9-]+$/.test(callsign)) return json({ error: "Callsign can only have letters, numbers and dashes." }, 400);
      await sql`UPDATE users SET officer_name = ${name}, officer_rank = ${rank}, officer_badge = ${badge}, officer_callsign = ${callsign} WHERE id = ${u.id}`;
      return json({ ok: true, profile: { name, rank, badge, callsign } });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "Server error. Check the database and AUTH_SECRET settings." }, 500);
  }
}
