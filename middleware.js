// Passcode gate. Runs on Vercel's servers before ANY file is sent,
// so nothing (pages, data/checklist.json, etc.) is reachable without the passcode.
//
// Only the SHA-256 hash of the passcode is stored here, never the passcode itself.
// To change the passcode: python3 -c "import hashlib;print(hashlib.sha256(b'NEWCODE').hexdigest())"
// and paste the result into PASS_HASH. Changing it also logs everyone out.

import { next } from "@vercel/functions";

const PASS_HASH = "088401135f97f24b5f36466a546154f64c81fa565240353039b38cb0f3c766e8";
const COOKIE = "ftp_auth";
const MAX_AGE = 60 * 60 * 24 * 30; // stay unlocked for 30 days on a device

// Files in the repo that should never be served, even when unlocked.
const BLOCKED = ["/middleware.js", "/package.json", "/package-lock.json", "/CLAUDE.md", "/README.md"];

export const config = {
  matcher: "/:path*",
};

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The cookie holds a value derived from the hash, so it can't be turned back into the passcode.
function sessionToken() {
  return sha256(PASS_HASH + ":ftp-session-v1");
}

function getCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

function loginPage(error) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Restricted · LSPD FTP</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z' fill='%23c9a227'/></svg>">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;color:#e6ebf5;
       font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:20px}
  .card{width:100%;max-width:380px;background:#111a2c;border:1px solid #233251;border-radius:12px;padding:32px 28px;text-align:center}
  svg{width:46px;height:46px;fill:#c9a227}
  .sub{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#c9a227;margin-top:14px}
  h1{font-size:20px;margin:4px 0 6px}
  p{color:#9aa8c2;font-size:14px;margin:0 0 22px}
  input{width:100%;padding:11px 14px;border-radius:8px;border:1px solid #233251;background:#0b1220;color:#e6ebf5;
        font:inherit;font-size:15px;letter-spacing:.06em;text-align:center}
  input:focus{outline:2px solid #5b8def;border-color:transparent}
  button{width:100%;margin-top:12px;padding:11px;border:0;border-radius:8px;background:#c9a227;color:#1a1405;
         font:inherit;font-weight:700;cursor:pointer}
  button:hover{filter:brightness(1.08)}
  .err{color:#f08a8a;font-size:13px;margin:12px 0 0}
</style>
</head>
<body>
  <form class="card" method="POST" action="/__unlock">
    <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z"/></svg>
    <div class="sub">LSPD Field Training Program</div>
    <h1>Restricted Access</h1>
    <p>Enter the passcode to view the P1 Checklist Teaching Guide.</p>
    <input name="passcode" type="password" placeholder="Passcode" autocomplete="current-password" autofocus required>
    <button type="submit">Unlock</button>
    ${error ? `<div class="err">${error}</div>` : ""}
  </form>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Passcode form submission
  if (path === "/__unlock" && request.method === "POST") {
    let passcode = "";
    try {
      const form = await request.formData();
      passcode = String(form.get("passcode") || "").trim();
    } catch (e) {
      /* fall through to error */
    }
    if ((await sha256(passcode)) !== PASS_HASH) {
      return loginPage("Incorrect passcode.");
    }
    return new Response(null, {
      status: 303,
      headers: {
        location: "/",
        "cache-control": "no-store",
        "set-cookie": `${COOKIE}=${await sessionToken()}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  // Lock button
  if (path === "/__lock") {
    return new Response(null, {
      status: 303,
      headers: {
        location: "/",
        "cache-control": "no-store",
        "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  if (getCookie(request, COOKIE) !== (await sessionToken())) {
    return loginPage("");
  }

  if (BLOCKED.includes(path)) {
    return new Response("Not found", { status: 404 });
  }

  // Unlocked: serve the site normally, but never let a shared cache keep a copy.
  return next({ headers: { "cache-control": "private, no-store" } });
}
