// The sign-in / request-account / first-time-setup screen.
// Served by middleware.js to anyone who isn't signed in.

export function authPage(notice = "") {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Sign in · LSPD Hub</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z' fill='%238b7cff'/><path d='M16 9.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z' fill='%23ffffff'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;650;700&display=swap" rel="stylesheet">
<style>
  /* Same glass theme as the hub (styles.css) */
  :root{--bg:#07070b;--card:rgba(255,255,255,.045);--surface:rgba(255,255,255,.05);--line:rgba(255,255,255,.1);--line-2:rgba(255,255,255,.2);
        --text:#f1f1f4;--text-2:#a9a9b6;--muted:#777785;--grad:linear-gradient(135deg,#8b7cff 0%,#5ea8ff 100%);
        --blur:blur(20px) saturate(150%);--font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;color:var(--text);font-family:var(--font);-webkit-font-smoothing:antialiased;
    background:
      radial-gradient(46vw 46vw at 12% 0%,rgba(139,124,255,.26),transparent 62%),
      radial-gradient(40vw 40vw at 92% 14%,rgba(94,168,255,.18),transparent 62%),
      radial-gradient(48vw 40vw at 60% 104%,rgba(52,211,153,.12),transparent 62%),
      var(--bg)}
  ::selection{background:rgba(139,124,255,.35)}
  .card{width:100%;max-width:400px;padding:32px 30px 28px;border-radius:18px;border:1px solid var(--line);background:var(--card);
    backdrop-filter:var(--blur);-webkit-backdrop-filter:var(--blur);box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 24px 60px rgba(0,0,0,.4)}
  .head{text-align:center;margin-bottom:24px}
  .badge{width:54px;height:54px;margin:0 auto 16px;display:grid;place-items:center;border-radius:15px;background:var(--grad);box-shadow:0 8px 26px rgba(139,124,255,.4)}
  .badge svg{width:28px;height:28px}
  .badge .s{fill:#fff} .badge .t{fill:#6d5ff0}
  .sub{font-size:12px;font-weight:500;color:var(--text-2)}
  h1{font-size:24px;font-weight:650;letter-spacing:-.025em;line-height:1.2;margin:4px 0 6px}
  .lead{color:var(--text-2);font-size:14px;margin:0}
  .tabs{display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;margin-bottom:20px;border-radius:11px;border:1px solid var(--line);background:var(--surface)}
  .tab{height:34px;border:0;border-radius:8px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;transition:color .15s}
  .tab:hover{color:var(--text)}
  .tab.active{background:var(--grad);color:#fff;box-shadow:0 4px 14px rgba(139,124,255,.3)}
  label{display:block;font-size:12.5px;font-weight:500;color:var(--text-2);margin:14px 0 6px}
  label small{color:var(--muted);font-weight:400}
  input{width:100%;height:42px;padding:0 13px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--text);font:inherit;font-size:14.5px;transition:border-color .15s,box-shadow .15s}
  input::placeholder{color:#5f5f6b}
  input:hover{border-color:var(--line-2)}
  input:focus{outline:0;border-color:rgba(139,124,255,.65);box-shadow:0 0 0 4px rgba(139,124,255,.15)}
  button.go{width:100%;height:42px;margin-top:22px;border:0;border-radius:10px;cursor:pointer;font:inherit;font-weight:600;font-size:14.5px;color:#fff;background:var(--grad);
    box-shadow:0 8px 22px rgba(139,124,255,.32),inset 0 1px 0 rgba(255,255,255,.2);transition:filter .15s}
  button.go:hover{filter:brightness(1.08)} button.go:disabled{opacity:.6;cursor:wait}
  .msg{margin-top:16px;padding:10px 13px;border-radius:10px;font-size:13.5px;display:none}
  .msg.err{display:block;color:#fca5a5;background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.3)}
  .msg.ok{display:block;color:#a7f3d0;background:rgba(52,211,153,.08);border:1px solid rgba(52,211,153,.3)}
  .foot{margin-top:20px;text-align:center;font-size:12.5px;color:var(--muted)}
  form{display:none} form.show{display:block}
  [hidden]{display:none!important}
</style>
</head>
<body>
  <main class="card">
    <div class="head">
      <div class="badge"><svg viewBox="0 0 32 32" aria-hidden="true"><path class="s" d="M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z"/><path class="t" d="M16 9.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg></div>
      <div class="sub">Los Santos Police Department</div>
      <h1 id="title">LSPD Hub</h1>
      <p class="lead" id="lead">Sign in to open your department tools.</p>
    </div>

    <div class="tabs" id="tabs">
      <button class="tab active" data-tab="signin" type="button">Sign in</button>
      <button class="tab" data-tab="request" type="button">Request account</button>
    </div>

    <form id="signin" class="show" autocomplete="on">
      <label for="si-user">Username</label>
      <input id="si-user" name="username" autocomplete="username" required>
      <label for="si-pass">Password</label>
      <input id="si-pass" name="password" type="password" autocomplete="current-password" required>
      <button class="go" type="submit">Sign in</button>
    </form>

    <form id="request">
      <label for="rq-user">Username <small>(3 to 24 letters, numbers, spaces, _ or .)</small></label>
      <input id="rq-user" name="username" autocomplete="username" required>
      <label for="rq-note">Who are you? <small>(rank and name, so the admin knows)</small></label>
      <input id="rq-note" name="note" placeholder="e.g. PO III John Doe, Traffic" maxlength="120">
      <label for="rq-pass">Password <small>(8+ characters)</small></label>
      <input id="rq-pass" name="password" type="password" autocomplete="new-password" required>
      <label for="rq-conf">Confirm password</label>
      <input id="rq-conf" name="confirm" type="password" autocomplete="new-password" required>
      <label for="rq-code" id="code-label" hidden>Setup code</label>
      <input id="rq-code" name="setupCode" type="password" hidden>
      <button class="go" type="submit" id="rq-btn">Request account</button>
    </form>

    <div class="msg" id="msg"></div>
    <div class="foot" id="foot">New accounts are approved by a hub admin.</div>
  </main>

<script>
(function(){
  var msg = document.getElementById("msg");
  var initialNotice = ${JSON.stringify(notice)};
  function show(text, ok){ msg.textContent = text; msg.className = "msg " + (ok ? "ok" : "err"); }
  function clear(){ msg.className = "msg"; }
  if (initialNotice) show(initialNotice, false);

  function tab(name){
    document.querySelectorAll(".tab").forEach(function(t){ t.classList.toggle("active", t.dataset.tab === name); });
    document.getElementById("signin").classList.toggle("show", name === "signin");
    document.getElementById("request").classList.toggle("show", name === "request");
    clear();
  }
  document.getElementById("tabs").addEventListener("click", function(e){
    var t = e.target.closest(".tab"); if (t) tab(t.dataset.tab);
  });

  // First time ever: no accounts exist, so this form creates the admin.
  fetch("/api/auth?action=status").then(function(r){ return r.json(); }).then(function(d){
    if (d && d.hasUsers === false) {
      document.getElementById("tabs").hidden = true;
      document.getElementById("title").textContent = "First time setup";
      document.getElementById("lead").textContent = "Create the admin account. You'll approve everyone else from inside the site.";
      document.getElementById("code-label").hidden = false;
      var code = document.getElementById("rq-code"); code.hidden = false; code.required = true;
      document.getElementById("rq-btn").textContent = "Create admin account";
      document.getElementById("foot").textContent = "The setup code is only needed for this first account.";
      tab("request");
    }
  }).catch(function(){});

  function post(action, data){
    return fetch("/api/auth?action=" + action, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data)
    }).then(function(r){ return r.json().catch(function(){ return { error: "Server error." }; }); });
  }
  function formData(form){
    var o = {}; new FormData(form).forEach(function(v, k){ o[k] = v; }); return o;
  }

  document.getElementById("signin").addEventListener("submit", function(e){
    e.preventDefault();
    var btn = this.querySelector("button"); btn.disabled = true; clear();
    post("login", formData(this)).then(function(d){
      if (d.ok) { location.href = d.mustChange ? "/#/account" : (location.pathname + location.hash); location.reload(); }
      else { show(d.error || "Couldn't sign in."); btn.disabled = false; }
    });
  });

  document.getElementById("request").addEventListener("submit", function(e){
    e.preventDefault();
    var form = this, btn = form.querySelector("button"); btn.disabled = true; clear();
    post("register", formData(form)).then(function(d){
      btn.disabled = false;
      if (d.ok && d.admin) { location.href = "/"; return; }
      if (d.ok) {
        form.reset();
        show("Request sent. You'll be able to sign in once an admin approves your account.", true);
        return;
      }
      show(d.error || "Couldn't create the account.");
    });
  });
})();
</script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });
}
