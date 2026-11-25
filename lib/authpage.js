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
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='M16 2l11 4v9c0 7-5 12-11 15C10 27 5 22 5 15V6z' fill='%233d7bff'/><path d='M16 9.5l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z' fill='%23e8c35a'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&display=swap" rel="stylesheet">
<style>
  :root{--acc:#3a74ea;--acc-hi:#5b97ff;--acc-2:#9cc0ff;--gold:#e8c35a;--red:#e5484d;--line:rgba(140,165,215,.22);--text:#edf1f8;--text-2:#b9c4d8;--muted:#7d8aa4;
        --font:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--display:"Barlow Condensed","Inter",system-ui,sans-serif}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;color:var(--text);font-family:var(--font);
    background:radial-gradient(900px 520px at 20% -12%,rgba(77,142,255,.18),transparent 60%),
               radial-gradient(640px 400px at 100% 0%,rgba(229,72,77,.08),transparent 60%),linear-gradient(#05080f,#0a0f1b);
    -webkit-font-smoothing:antialiased}
  body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;
    background-image:linear-gradient(rgba(140,170,230,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(140,170,230,.045) 1px,transparent 1px);
    background-size:40px 40px;mask-image:radial-gradient(ellipse at 50% 30%,#000 0%,transparent 70%)}
  .card{width:100%;max-width:420px;padding:36px 32px 30px;border-radius:20px;border:1px solid var(--line);position:relative;overflow:hidden;
    background:radial-gradient(420px 180px at 0% 0%,rgba(77,142,255,.14),transparent 70%),linear-gradient(135deg,rgba(18,27,46,.94),rgba(10,15,27,.95));
    box-shadow:0 30px 80px rgba(0,0,0,.5)}
  .card::before{content:"";position:absolute;inset:0 0 auto 0;height:3px;
    background:linear-gradient(90deg,var(--red) 0%,var(--red) 46%,#1d2333 46%,#1d2333 54%,var(--acc-hi) 54%,var(--acc-hi) 100%);
    box-shadow:0 0 18px rgba(229,72,77,.4),0 0 18px rgba(77,142,255,.4)}
  .head{text-align:center;margin-bottom:24px}
  .badge{width:62px;height:62px;margin:0 auto 14px;display:grid;place-items:center;border-radius:16px;
    background:linear-gradient(145deg,rgba(77,142,255,.24),rgba(77,142,255,.05));border:1px solid rgba(77,142,255,.42);box-shadow:0 0 32px rgba(77,142,255,.22)}
  .badge svg{width:34px;height:34px}
  .badge .s{fill:var(--acc-hi)} .badge .t{fill:var(--gold)}
  .sub{font-size:11px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--acc-2)}
  h1{font-family:var(--display);font-size:36px;line-height:1.05;margin:6px 0 6px;letter-spacing:.04em;text-transform:uppercase}
  .lead{color:var(--text-2);font-size:14px;margin:0}
  .tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;margin-bottom:20px;border-radius:11px;border:1px solid var(--line);background:rgba(5,8,15,.55)}
  .tab{height:36px;border:0;border-radius:8px;background:none;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;cursor:pointer}
  .tab.active{background:linear-gradient(180deg,var(--acc-hi),var(--acc));color:#fff}
  label{display:block;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:14px 0 6px}
  label small{text-transform:none;letter-spacing:0;font-weight:400}
  input{width:100%;height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:rgba(5,8,15,.65);color:var(--text);font:inherit;font-size:15px;transition:border-color .15s,box-shadow .15s}
  input:focus{outline:0;border-color:var(--acc-hi);box-shadow:0 0 0 4px rgba(77,142,255,.14)}
  button.go{width:100%;height:46px;margin-top:22px;border:0;border-radius:10px;cursor:pointer;font:inherit;font-weight:700;font-size:15px;color:#fff;
    background:linear-gradient(180deg,var(--acc-hi),var(--acc));box-shadow:0 8px 22px rgba(77,142,255,.28)}
  button.go:hover{filter:brightness(1.07)} button.go:disabled{opacity:.6;cursor:wait}
  .msg{margin-top:16px;padding:11px 14px;border-radius:10px;font-size:13.5px;display:none}
  .msg.err{display:block;color:#ffb4b4;background:rgba(240,90,90,.1);border:1px solid rgba(240,90,90,.3)}
  .msg.ok{display:block;color:#a8ebc4;background:rgba(116,217,162,.1);border:1px solid rgba(116,217,162,.3)}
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
