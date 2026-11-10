import { readSession, getCookie } from "./auth.js";
import { getUser } from "./db.js";

// Returns the signed-in, approved user row, or null.
export async function currentUser(request) {
  const s = await readSession(getCookie(request));
  if (!s) return null;
  const u = await getUser(s.u);
  if (!u || u.status !== "approved" || u.token_version !== s.v) return null;
  return u;
}
