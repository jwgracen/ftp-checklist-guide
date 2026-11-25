// Account gate. Runs on Vercel's servers before ANY file is sent,
// so nothing (pages, data/checklist.json, etc.) is reachable without signing in.
// Login, sign-up and admin actions live in /api (they do their own checks).

import { next } from "@vercel/functions";
import { readSession, getCookie, clearCookie } from "./lib/auth.js";
import { getUser } from "./lib/db.js";
import { authPage } from "./lib/authpage.js";

export const config = {
  matcher: "/:path*",
};

// Repo files that should never be served, even to signed-in users.
const BLOCKED = /^\/(lib\/|node_modules\/|middleware\.js|package(-lock)?\.json|CLAUDE\.md|README\.md|\.git)/;

// Requests that get a full account check (database) rather than just a cookie signature check.
const SENSITIVE = (path) => path === "/" || path === "/index.html" || path.startsWith("/data/") || path.startsWith("/citations");

export default async function middleware(request) {
  const path = new URL(request.url).pathname;

  if (path.startsWith("/api/")) return next();
  if (BLOCKED.test(path)) return new Response("Not found", { status: 404 });

  const session = await readSession(getCookie(request));
  const wantsData = path.startsWith("/data/");

  if (!session) {
    if (wantsData) return new Response(JSON.stringify({ error: "Not signed in." }), { status: 401, headers: { "content-type": "application/json" } });
    return authPage();
  }

  if (SENSITIVE(path)) {
    let user;
    try {
      user = await getUser(session.u);
    } catch (e) {
      console.error(e);
      return authPage("The site can't reach its database right now. Try again in a minute.");
    }
    if (!user || user.status !== "approved" || user.token_version !== session.v) {
      const res = wantsData
        ? new Response(JSON.stringify({ error: "Signed out." }), { status: 401, headers: { "content-type": "application/json" } })
        : authPage(user && user.status === "disabled" ? "This account has been disabled." : "");
      res.headers.append("set-cookie", clearCookie());
      return res;
    }
  }

  // Signed in: serve the site, and never let a shared cache keep a copy.
  return next({ headers: { "cache-control": "private, no-store" } });
}
