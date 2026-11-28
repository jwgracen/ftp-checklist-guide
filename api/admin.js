// /api/admin  (admins only)
// GET               -> { users: [...] }
// POST { action, username }
//   approve | deny | disable | enable | make-admin | remove-admin | reset | delete
//   set-preset | reset-presets | reset-leaderboard | set-carryover { amount }

import { json, hashPassword, tempPassword } from "../lib/auth.js";
import { db, ensureSchema, getUser, publicUser } from "../lib/db.js";
import { currentUser } from "../lib/session.js";

async function requireAdmin(request) {
  const me = await currentUser(request);
  if (!me) return [null, json({ error: "Not signed in." }, 401)];
  if (me.role !== "admin") return [null, json({ error: "Admins only." }, 403)];
  return [me, null];
}

export async function GET(request) {
  try {
    await ensureSchema();
    const [, err] = await requireAdmin(request);
    if (err) return err;
    const rows = await db()`SELECT * FROM users ORDER BY (status = 'pending') DESC, (role = 'admin') DESC, display_name`;
    return json({ users: rows.map(publicUser) });
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}

export async function POST(request) {
  try {
    await ensureSchema();
    const [me, err] = await requireAdmin(request);
    if (err) return err;
    let b = {};
    try { b = await request.json(); } catch (e) { /* empty */ }
    const sql = db();
    const target = await getUser(String(b.username || ""));
    if (!target) return json({ error: "That account doesn't exist." }, 404);
    const self = target.id === me.id;

    const admins = (await sql`SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin' AND status = 'approved'`)[0].n;
    const lastAdmin = target.role === "admin" && admins <= 1;

    switch (b.action) {
      case "approve":
        await sql`UPDATE users SET status = 'approved', approved_by = ${me.display_name} WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} approved.` });

      case "deny":
        if (target.status !== "pending") return json({ error: "Only pending requests can be denied." }, 400);
        await sql`DELETE FROM users WHERE id = ${target.id}`;
        return json({ ok: true, message: `Request from ${target.display_name} denied.` });

      case "disable":
        if (self) return json({ error: "You can't disable your own account." }, 400);
        if (lastAdmin) return json({ error: "You can't disable the last admin." }, 400);
        await sql`UPDATE users SET status = 'disabled', token_version = token_version + 1 WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} disabled and signed out.` });

      case "enable":
        await sql`UPDATE users SET status = 'approved' WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} re-enabled.` });

      case "make-admin":
        await sql`UPDATE users SET role = 'admin' WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} is now an admin.` });

      case "remove-admin":
        if (lastAdmin) return json({ error: "There has to be at least one admin." }, 400);
        await sql`UPDATE users SET role = 'member' WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} is no longer an admin.` });

      case "reset": {
        if (self) return json({ error: "Change your own password from the Account page." }, 400);
        const temp = tempPassword();
        const hash = await hashPassword(temp);
        await sql`UPDATE users SET password_hash = ${hash}, must_change = TRUE, failed_attempts = 0, locked_until = NULL,
                  token_version = token_version + 1 WHERE id = ${target.id}`;
        return json({ ok: true, tempPassword: temp, message: `Temporary password for ${target.display_name}: ${temp}` });
      }

      case "set-preset": {
        const g = b.preset === null || b.preset === "" ? null : parseInt(b.preset, 10);
        if (g !== null && g !== 1 && g !== 2) return json({ error: "Presets are 1 or 2." }, 400);
        await sql`UPDATE users SET preset_group = ${g} WHERE id = ${target.id}`;
        // A different preset means a different set of wordings, so start them fresh.
        await sql`DELETE FROM preset_state WHERE user_id = ${target.id}`;
        return json({ ok: true, message: g ? `${target.display_name} is now on Preset ${g}.` : `${target.display_name} no longer has a preset.` });
      }

      case "reset-leaderboard": {
        const r = await sql`UPDATE reports SET excluded = TRUE WHERE user_id = ${target.id} AND NOT excluded RETURNING id`;
        // Clearing the board starts them from zero, so the all-time carry-over goes too.
        await sql`UPDATE users SET alltime_carryover = 0 WHERE id = ${target.id} AND alltime_carryover <> 0`;
        return json({ ok: true, message: `Cleared ${r.length} leaderboard ${r.length === 1 ? "report" : "reports"} for ${target.display_name}. Reports they write from now on will count.` });
      }

      case "set-carryover": {
        const amt = Math.round(Number(String(b.amount ?? "").replace(/[$,\s]/g, "")));
        if (!Number.isFinite(amt) || amt < 0 || amt > 1000000000) return json({ error: "Enter a dollar amount from 0 up." }, 400);
        await sql`UPDATE users SET alltime_carryover = ${amt}, alltime_carryover_at = NOW() WHERE id = ${target.id}`;
        return json({ ok: true, message: amt ? `${target.display_name}'s all-time total is now set to $${amt.toLocaleString("en-US")}.` : `Removed ${target.display_name}'s all-time carry-over.` });
      }

      case "reset-presets":
        await sql`DELETE FROM preset_state WHERE user_id = ${target.id}`;
        return json({ ok: true, message: `All used wordings cleared for ${target.display_name}.` });

      case "delete":
        if (self) return json({ error: "You can't delete your own account." }, 400);
        if (lastAdmin) return json({ error: "You can't delete the last admin." }, 400);
        await sql`DELETE FROM users WHERE id = ${target.id}`;
        return json({ ok: true, message: `${target.display_name} deleted.` });

      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Server error." }, 500);
  }
}
