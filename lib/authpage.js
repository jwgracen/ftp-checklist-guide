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
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z' fill='%23f5f5f5'/><path d='M16 9.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z' fill='%230a0a0a'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;650;700&display=swap" rel="stylesheet">
<style>
  /* Same neutral theme as the hub (styles.css) */
  :root{--bg:#0a0a0a;--card:#111;--surface:#171717;--line:#262626;--line-2:#3a3a3a;--text:#ededed;--text-2:#a3a3a3;--muted:#737373;
        --accent:#f5f5f5;--on-accent:#0a0a0a;--font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;color:var(--text);font-family:var(--font);background:var(--bg);-webkit-font-smoothing:antialiased}
  ::selection{background:rgba(255,255,255,.18)}
  .card{width:100%;max-width:400px;padding:32px 30px 28px;border-radius:16px;border:1px solid var(--line);background:var(--card)}
  .head{text-align:center;margin-bottom:24px}
  .badge{width:52px;height:52px;margin:0 auto 16px;display:grid;place-items:center;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
  .badge svg{width:28px;height:28px}
  .badge .s{fill:var(--accent)} .badge .t{fill:var(--bg)}
  .sub{font-size:12px;font-weight:500;color:var(--muted)}
  h1{font-size:24px;font-weight:650;letter-spacing:-.025em;line-height:1.2;margin:4px 0 6px}
  .lead{color:var(--text-2);font-size:14px;margin:0}
  .tabs{display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;margin-bottom:20px;border-radius:10px;border:1px solid var(--line);background:var(--surface)}
  .tab{height:34px;border:0;border-radius:7px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;transition:color .15s}
  .tab:hover{color:var(--text)}
  .tab.active{background:var(--accent);color:var(--on-accent)}
  label{display:block;font-size:12.5px;font-weight:500;color:var(--text-2);margin:14px 0 6px}
  label small{color:var(--muted);font-weight:400}
  input{width:100%;height:42px;padding:0 13px;border-radius:9px;border:1px solid var(--line);background:var(--surface);color:var(--text);font:inherit;font-size:14.5px;transition:border-color .15s,box-shadow .15s}
  input::placeholder{color:#5a5a5a}
  input:hover{border-color:var(--line-2)}
  input:focus{outline:0;border-color:#525252;box-shadow:0 0 0 3px rgba(255,255,255,.06)}
  button.go{width:100%;height:42px;margin-top:22px;border:0;border-radius:9px;cursor:pointer;font:inherit;font-weight:600;font-size:14.5px;color:var(--on-accent);background:var(--accent);transition:background .15s}
  button.go:hover{background:#fff} button.go:disabled{opacity:.6;cursor:wait}
  .msg{margin-top:16px;padding:10px 13px;border-radius:9px;font-size:13.5px;display:none}
  .msg.err{display:block;color:#fca5a5;background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.3)}
  .msg.ok{display:block;color:var(--text);background:var(--surface);border:1px solid var(--line-2)}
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
