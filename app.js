// P1 Checklist Teaching Guide
// All content lives in data/checklist.json. This file only renders it.
// Routes: "#/" = card grid, "#/item/<id>" = topic page.

(function () {
  const app = document.getElementById("app");
  const searchInput = document.getElementById("search");
  const toast = document.getElementById("toast");

  let data = null;
  let me = null; // signed-in user from /api/auth?action=me
  let pendingCount = 0;
  let sectionFilter = "all";
  const userMenu = document.getElementById("userMenu");
  const sent = new Set(); // "itemId:lineIndex" for lines copied this visit

  // ---------- icons (stroke icons, 24x24) ----------
  const ICONS = {
    radio: '<rect x="5" y="8" width="14" height="13" rx="2"/><path d="M9 8V3"/><path d="M9 12h6"/><circle cx="12" cy="17" r="1.5"/>',
    car: '<path d="M5 17h14v-4l-2-5H7l-2 5z"/><path d="M5 13h14"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/><path d="M9 5h6"/><path d="M12 3v2"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M20 20l-5-5"/><path d="M8 10.5h5"/>',
    belt: '<path d="M3 10h18v5H3z"/><rect x="9" y="8.5" width="6" height="8" rx="1"/><path d="M12 10.5v4"/>',
    scroll: '<path d="M7 4h11a2 2 0 0 1 2 2v1h-4"/><path d="M16 7v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1h10"/><path d="M7 4a2 2 0 0 0-2 2v11"/><path d="M9 9h4"/><path d="M9 13h4"/>',
    hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 10V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 10.5V6a1.5 1.5 0 0 1 3 0v7"/><path d="M8 12.5l-1.6-1.6a1.5 1.5 0 0 0-2.2 2.1L8 17c1.3 1.8 3 3 5.5 3a4.5 4.5 0 0 0 4.5-4.5V13"/>',
    scale: '<path d="M12 4v16"/><path d="M8 20h8"/><path d="M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
    doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h5"/><path d="M10 16h5"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
    siren: '<path d="M7 18v-6a5 5 0 0 1 10 0v6"/><path d="M5 18h14v3H5z"/><path d="M12 3V1.5"/><path d="M4.5 6L3.5 5"/><path d="M19.5 6l1-1"/><path d="M10 13.5a2 2 0 0 1 2-2"/>',
    gavel: '<path d="M13 4.5l6.5 6.5"/><path d="M10.5 7l6.5 6.5"/><path d="M12 5.8l5.2 5.2-3 3L9 8.8z"/><path d="M10.5 12.5L4 19"/><path d="M12 21h8"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M17 6l3 3"/><path d="M15 8l2 2"/>',
  };
  const ICON_BY_ID = {
    "departmental-radio": "radio",
    "traffic-stops": "car",
    pursuits: "siren",
    "preliminary-investigations": "search",
    equipment: "belt",
    "us-constitution": "scroll",
    "search-and-seizure": "hand",
    "rs-pc": "scale",
    "penal-code": "gavel",
  };
  function icon(name) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.doc}</svg>`;
  }
  function itemIcon(item) {
    return icon(item.icon || ICON_BY_ID[item.id] || "doc");
  }

  // ---------- helpers ----------
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hl(text, q) {
    if (!q) return esc(text);
    const lower = text.toLowerCase();
    const needle = q.toLowerCase();
    let out = "";
    let i = 0;
    let idx;
    while ((idx = lower.indexOf(needle, i)) !== -1) {
      out += esc(text.slice(i, idx)) + "<mark>" + esc(text.slice(idx, idx + needle.length)) + "</mark>";
      i = idx + needle.length;
    }
    return out + esc(text.slice(i));
  }

  let toastTimer;
  function showToast(msg, isError) {
    toast.textContent = msg;
    toast.classList.toggle("error", !!isError);
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), isError ? 3200 : 1400);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e2) { /* ignore */ }
      ta.remove();
    }
  }

  const allItems = () => data.sections.flatMap((s) => s.items.map((it) => ({ sec: s, item: it })));
  const findItem = (id) => allItems().find((x) => x.item.id === id);

  const lineCount = (item) => item.lineCount || 0;

  function itemText(item) {
    const parts = [item.title, item.summary || ""];
    (item.requirements || []).forEach((r) => parts.push(r.heading || "", r.text || "", ...(r.points || [])));
    parts.push(...(item.trainerNotes || []));
    return parts.join(" \n ").toLowerCase();
  }

  function countHits(item, q) {
    if (!q) return 0;
    const hay = itemText(item);
    const needle = q.toLowerCase();
    let n = 0;
    let i = 0;
    while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
    return n;
  }

  // Short blurb for a card: the summary, or the topics it covers.
  function blurb(item) {
    if (item.summary) return item.summary;
    const heads = (item.requirements || []).map((r) => (r.heading || "").replace(/[:.]$/, "")).filter(Boolean);
    if (heads.length) return "Covers " + heads.slice(0, -1).join(", ") + (heads.length > 1 ? " and " : "") + heads[heads.length - 1] + ".";
    return "";
  }

  function topicCount(item) {
    return (item.requirements || []).filter((r) => r.heading).length || (item.requirements || []).length;
  }

  const pad = (n) => String(n).padStart(2, "0");

  // ---------- grid view ----------
  function renderGrid() {
    const q = searchInput.value.trim();
    const items = allItems();
    const totalLines = items.reduce((n, x) => n + lineCount(x.item), 0);

    let html = `
      <section class="hero">
        <div class="hero-text">
          <div class="eyebrow"><span class="dot"></span>Field Training Program · Probationary Officer Checklist</div>
          <h1>Teach every checklist item <span class="gold">the right way.</span></h1>
          <p>Every topic a P1 has to be signed off on, with the exact policy wording and an in character script you can paste straight into the game.</p>
        </div>
        <div class="stats">
          <div class="stat"><div class="stat-num">${items.length}</div><div class="stat-label">Topics</div></div>
          <div class="stat"><div class="stat-num">${data.sections.length}</div><div class="stat-label">Sections</div></div>
          <div class="stat"><div class="stat-num">${totalLines}</div><div class="stat-label">Script lines</div></div>
        </div>
      </section>

      <div class="chips" role="tablist">
        <button class="chip ${sectionFilter === "all" ? "active" : ""}" data-filter="all">All topics <span>${items.length}</span></button>
        ${data.sections
          .map((s) => `<button class="chip ${sectionFilter === s.id ? "active" : ""}" data-filter="${esc(s.id)}">${esc(s.title)} <span>${s.items.length}</span></button>`)
          .join("")}
      </div>`;

    let n = 0;
    let shown = 0;
    data.sections.forEach((sec) => {
      const secItems = sec.items.map((it) => ({ it, idx: ++n }));
      if (sectionFilter !== "all" && sectionFilter !== sec.id) return;
      const visible = secItems.filter(({ it }) => !q || itemText(it).includes(q.toLowerCase()));
      if (!visible.length) return;
      shown += visible.length;
      html += `<section class="group">
        <div class="group-head">
          <h2>${esc(sec.title)}</h2>
          <span class="group-line"></span>
          <span class="group-count">${visible.length} ${visible.length === 1 ? "topic" : "topics"}</span>
        </div>
        <div class="grid">`;
      visible.forEach(({ it, idx }) => {
        const lines = lineCount(it);
        const hits = countHits(it, q);
        html += `<a class="card" href="#/item/${esc(it.id)}">
          <div class="card-top">
            <span class="card-icon">${itemIcon(it)}</span>
            <span class="card-top-right">${hits ? `<span class="pill hit">${hits} ${hits === 1 ? "match" : "matches"}</span>` : ""}<span class="card-num">${pad(idx)}</span></span>
          </div>
          <h3>${hl(it.title, q)}</h3>
          <p class="card-blurb">${esc(blurb(it))}</p>
          <div class="card-foot">
            <span class="pill">${topicCount(it)} topics</span>
            <span class="pill">${lines} lines</span>
            <span class="card-go"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></span>
          </div>
        </a>`;
      });
      html += `</div></section>`;
    });

    if (!shown) html += `<div class="empty-state">Nothing on the checklist matches "${esc(q)}".</div>`;
    app.innerHTML = html;
  }

  // ---------- detail view ----------
  function renderDetail(id) {
    const found = findItem(id);
    if (!found) { location.hash = "#/"; return; }
    const { sec, item } = found;
    const q = searchInput.value.trim();
    const list = allItems();
    const pos = list.findIndex((x) => x.item.id === id);
    const prev = list[pos - 1];
    const next = list[pos + 1];

    let reqs = "";
    (item.requirements || []).forEach((r) => {
      let head = "";
      if (r.heading) {
        const runOn = r.text && /^[a-z]/.test(r.text);
        const punct = /[:.]$/.test(r.heading) || runOn ? "" : ".";
        head = `<strong>${hl(r.heading, q)}${punct}</strong>${r.text ? " " : ""}`;
      }
      const ooc = /^\(\(/.test((r.text || "").trim()) || /\)\)$/.test((r.text || "").trim());
      reqs += `<div class="req${r.heading ? " has-head" : ""}${ooc ? " ooc-req" : ""}">`;
      if (head || r.text) reqs += `<p>${head}${hl(r.text || "", q)}</p>`;
      if (r.points && r.points.length) reqs += `<ul>${r.points.map((p) => `<li>${hl(p, q)}</li>`).join("")}</ul>`;
      reqs += `</div>`;
    });

    const notes = (item.trainerNotes || []).length
      ? `<details class="panel notes" ${q && (item.trainerNotes || []).some((t) => t.toLowerCase().includes(q.toLowerCase())) ? "open" : ""}>
           <summary><span class="panel-ico">${icon("doc")}</span>Trainer notes &amp; answers<span class="chev"></span></summary>
           <ul>${item.trainerNotes.map((t) => `<li>${hl(t, q)}</li>`).join("")}</ul>
         </details>`
      : "";

    app.innerHTML = `
      <nav class="crumbs">
        <a href="#/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>All topics</a>
        <span>/</span><span>${esc(sec.title)}</span>
      </nav>

      <header class="detail-head">
        <span class="detail-icon">${itemIcon(item)}</span>
        <div>
          <div class="card-sec">${esc(sec.title)} · ${pad(pos + 1)} of ${pad(list.length)}</div>
          <h1>${hl(item.title, q)}</h1>
          ${item.summary ? `<p>${hl(item.summary, q)}</p>` : ""}
          <div class="head-meta">
            <span class="pill">${topicCount(item)} topics</span>
            <span class="pill">~${lineCount(item)} script lines</span>
            <a class="jump" href="#script" data-jump>Jump to script ↓</a>
          </div>
        </div>
      </header>

      <div class="detail-grid">
        <aside class="col-left">
          <section class="panel">
            <div class="panel-title"><span class="panel-ico">${icon("doc")}</span>Checklist requirements</div>
            ${reqs}
          </section>
          ${notes}
        </aside>

        <section class="panel script-panel" id="script">
          <div class="script-head">
            <div>
              <div class="panel-title"><span class="panel-ico">${icon("radio")}</span>What to say in-game</div>
              <div class="hint">Click a line to copy it. Copied lines fade so you keep your place.</div>
            </div>
            <div class="script-tools">
              <button class="btn primary" data-action="copy-all">Copy full script</button>
              <button class="btn" data-action="reset">Reset</button>
            </div>
          </div>
          <div id="scriptBody"><p class="loading">Loading script…</p></div>
        </section>
      </div>

      <nav class="pager">
        ${prev ? `<a class="pager-btn" href="#/item/${esc(prev.item.id)}"><small>Previous</small><span>${esc(prev.item.title)}</span></a>` : "<span></span>"}
        ${next ? `<a class="pager-btn next" href="#/item/${esc(next.item.id)}"><small>Next</small><span>${esc(next.item.title)}</span></a>` : "<span></span>"}
      </nav>`;

    S = null;
    loadScript(item.id, 0);
  }

  // ---------- scripts & wording presets ----------
  // S = { topic, ready, group, total, used: [n], active, variant, script: [{heading, lines}], error }
  let S = null;
  const keyPrefix = () => `${S.topic}:${S.variant || 0}:`;
  const flatLines = () => (S && S.script ? S.script.flatMap((p) => p.lines) : []);
  const isLocked = (v) => !!(S && S.ready && S.used.includes(v) && S.active !== v);
  function firstFree() {
    for (let i = 1; i <= S.total; i++) if (!S.used.includes(i)) return i;
    return S.active || 1;
  }

  async function loadScript(topic, variant) {
    const r = await api("/api/script?topic=" + encodeURIComponent(topic) + (variant ? "&variant=" + variant : ""));
    if (currentId() !== topic) return; // navigated away meanwhile
    const d = r.body || {};
    if (!r.ok && r.status !== 409) { S = { topic, error: d.error || "Couldn't load the script." }; return renderScript(); }
    if (d.ready === false) { S = { topic, ready: false, script: d.script, variant: 0 }; return renderScript(); }
    if (!d.group) { S = { topic, ready: true, error: d.error }; return renderScript(); }
    S = {
      topic, ready: true, group: d.group, total: d.total, used: d.used || [], active: d.active || null,
      variant: d.variant || variant || null, script: d.script || null, error: r.status === 409 ? d.error : null,
    };
    if (!variant) return loadScript(topic, S.active || firstFree());
    renderScript();
  }

  function renderScript() {
    const body = document.getElementById("scriptBody");
    if (!body || !S) return;
    const q = searchInput.value.trim();
    let html = "";

    if (S.ready && S.group) {
      let opts = "";
      let dots = "";
      for (let i = 1; i <= S.total; i++) {
        const locked = isLocked(i);
        const label = `Preset ${i}` + (S.active === i ? "  (in use)" : locked ? "  (used)" : "");
        opts += `<option value="${i}" ${i === S.variant ? "selected" : ""} ${locked ? "disabled" : ""}>${label}</option>`;
        const cls = ["dot-btn", locked ? "used" : "", S.active === i ? "active" : "", S.variant === i ? "current" : ""].join(" ");
        dots += `<button class="${cls}" data-preset="${i}" ${locked ? "disabled" : ""} title="Preset ${i}${locked ? " (used)" : S.active === i ? " (in use)" : ""}">${i}</button>`;
      }
      const left = S.total - S.used.length;
      const status = S.active === S.variant
        ? "In use. It stays available until you start a different preset."
        : "This preset locks for future lessons once you copy from it.";
      html += `<div class="preset-bar">
          <label class="preset-select"><span>Preset</span><select id="presetSelect">${opts}</select></label>
          <div class="preset-dots">${dots}</div>
          <span class="preset-meta">${left} of ${S.total} unused</span>
        </div>
        <div class="preset-status ${S.active === S.variant ? "on" : ""}">${status}</div>`;
    }

    if (S.error) {
      body.innerHTML = html + `<div class="notice err"><span>${esc(S.error)}</span></div>`;
      return;
    }

    html += `<div class="progress"><div class="bar" id="bar"></div><span id="progressText"></span></div>`;
    let n = 0;
    (S.script || []).forEach((part) => {
      html += `<details class="part" open><summary><span>${esc(part.heading || "Script")}</span><em>${part.lines.length}</em></summary><div class="part-lines">`;
      part.lines.forEach((line) => {
        const key = keyPrefix() + n;
        const ooc = /^\/(b|ooc|pm)\b/i.test(line.trim());
        html += `<div class="line${ooc ? " ooc" : ""}${sent.has(key) ? " sent" : ""}" data-key="${esc(key)}" data-line="${esc(line)}" title="Click to copy">
          <span class="num">${n + 1}</span>
          <span class="txt">${hl(line, q)}</span>
          <span class="copy-ico">${sent.has(key) ? "✓" : "Copy"}</span>
        </div>`;
        n++;
      });
      html += `</div></details>`;
    });
    body.innerHTML = html;
    updateProgress();
  }

  function updateProgress() {
    const bar = document.getElementById("bar");
    const txt = document.getElementById("progressText");
    if (!bar || !S) return;
    const total = flatLines().length;
    const done = [...sent].filter((k) => k.startsWith(keyPrefix())).length;
    bar.style.width = total ? (done / total) * 100 + "%" : "0";
    txt.textContent = `${done} of ${total} lines sent`;
  }

  // Copying is blocked on used presets. The first copy from a new preset marks it used.
  function copyBlocked() {
    if (!S || !S.script) return "Nothing to copy yet.";
    if (isLocked(S.variant)) return `Preset ${S.variant} has already been used for this topic. Pick another preset.`;
    return null;
  }

  // Called before the first copy from a preset. Returns true if copying may go ahead.
  async function claimPreset() {
    if (!S || !S.ready || !S.group || S.active === S.variant) return true;
    const topic = S.topic;
    const v = S.variant;
    const r = await postJSON("/api/script", { topic, variant: v });
    if (!S || S.topic !== topic) return false;
    if (r.body && r.body.used) S.used = r.body.used;
    if (r.body && r.body.active !== undefined) S.active = r.body.active;
    if (!r.ok) {
      showToast(r.body.error || "That preset can't be used right now.", true);
      renderScript();
      return false;
    }
    if (r.body.cycled) setTimeout(() => showToast("All 10 presets used. The cycle has restarted."), 1500);
    return true;
  }


  // ---------- accounts ----------
  async function api(url, opts) {
    const res = await fetch(url, opts);
    let body = {};
    try { body = await res.json(); } catch (e) { /* ignore */ }
    if (res.status === 401 && url.indexOf("action=password") === -1) { location.reload(); }
    return { ok: res.ok, status: res.status, body };
  }
  const postJSON = (url, payload) =>
    api(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });

  const initials = (name) => (name || "?").replace(/[^A-Za-z0-9]/g, " ").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Never");

  function renderUserMenu() {
    if (!me) { userMenu.innerHTML = ""; return; }
    userMenu.innerHTML = `
      ${me.role === "admin" ? `<a class="um-btn" href="#/admin" title="Manage accounts">${icon("users")}<span class="um-txt">Admin</span>${pendingCount ? `<b class="um-badge">${pendingCount}</b>` : ""}</a>` : ""}
      <a class="um-user" href="#/account" title="Your account">
        <span class="avatar">${esc(initials(me.username))}</span>
        <span class="um-name">${esc(me.username)}</span>
      </a>
      <button class="um-btn icon-only" id="signOut" title="Sign out">${icon("logout")}</button>`;
  }

  async function refreshPending() {
    if (!me || me.role !== "admin") return;
    const r = await api("/api/admin");
    if (r.ok) {
      pendingCount = r.body.users.filter((u) => u.status === "pending").length;
      renderUserMenu();
    }
  }

  function pageHead(iconName, title, text) {
    return `<nav class="crumbs"><a href="#/"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>All topics</a></nav>
      <header class="detail-head">
        <span class="detail-icon">${icon(iconName)}</span>
        <div><div class="card-sec">Accounts</div><h1>${esc(title)}</h1><p>${esc(text)}</p></div>
      </header>`;
  }

  let adminNotice = null; // { text, ok, temp }

  async function renderAdmin() {
    if (!me || me.role !== "admin") { location.hash = "#/"; return; }
    app.innerHTML = pageHead("users", "Account management", "Approve new FTOs, manage admins, reset passwords and remove accounts.") + `<p class="loading">Loading accounts…</p>`;
    const r = await api("/api/admin");
    if (!r.ok) { app.querySelector(".loading").textContent = r.body.error || "Couldn't load accounts."; return; }
    const users = r.body.users;
    const pending = users.filter((u) => u.status === "pending");
    const others = users.filter((u) => u.status !== "pending");
    pendingCount = pending.length;
    renderUserMenu();

    const notice = adminNotice
      ? `<div class="notice ${adminNotice.ok ? "ok" : "err"}"><span>${esc(adminNotice.text)}</span>${adminNotice.temp ? `<button class="btn" data-copy="${esc(adminNotice.temp)}">Copy password</button>` : ""}</div>`
      : "";
    adminNotice = null;

    const pendingHtml = pending.length
      ? pending.map((u) => `
          <div class="req-card">
            <span class="avatar lg">${esc(initials(u.username))}</span>
            <div class="req-info">
              <strong>${esc(u.username)}</strong>
              <span>${u.note ? esc(u.note) : "<em>No details given</em>"}</span>
              <small>Requested ${fmtDate(u.createdAt)}</small>
            </div>
            <div class="req-actions">
              <button class="btn primary" data-admin="approve" data-user="${esc(u.username)}">Approve</button>
              <button class="btn danger-ghost" data-admin="deny" data-user="${esc(u.username)}">Deny</button>
            </div>
          </div>`).join("")
      : `<div class="empty-mini">No pending requests.</div>`;

    const rows = others.map((u) => {
      const isMe = u.username.toLowerCase() === me.username.toLowerCase();
      const acts = [];
      if (u.role === "admin") acts.push(`<button class="btn sm" data-admin="remove-admin" data-user="${esc(u.username)}">Remove admin</button>`);
      else acts.push(`<button class="btn sm" data-admin="make-admin" data-user="${esc(u.username)}">Make admin</button>`);
      if (u.presetGroup) acts.push(`<button class="btn sm" data-admin="reset-presets" data-user="${esc(u.username)}">Reset presets</button>`);
      if (!isMe) acts.push(`<button class="btn sm" data-admin="reset" data-user="${esc(u.username)}">Reset password</button>`);
      if (!isMe && u.status === "approved") acts.push(`<button class="btn sm" data-admin="disable" data-user="${esc(u.username)}">Disable</button>`);
      if (u.status === "disabled") acts.push(`<button class="btn sm" data-admin="enable" data-user="${esc(u.username)}">Enable</button>`);
      if (!isMe) acts.push(`<button class="btn sm danger-ghost" data-admin="delete" data-user="${esc(u.username)}">Delete</button>`);
      return `<tr class="${u.status === "disabled" ? "dim" : ""}">
        <td><div class="who"><span class="avatar">${esc(initials(u.username))}</span><div><strong>${esc(u.username)}${isMe ? ' <span class="you">You</span>' : ""}</strong>${u.note ? `<small>${esc(u.note)}</small>` : ""}</div></div></td>
        <td><span class="tag ${u.role}">${u.role === "admin" ? "Admin" : "Member"}</span></td>
        <td><select class="mini-select" data-preset-user="${esc(u.username)}">
          <option value="" ${!u.presetGroup ? "selected" : ""}>None</option>
          <option value="1" ${u.presetGroup === 1 ? "selected" : ""}>Preset 1</option>
          <option value="2" ${u.presetGroup === 2 ? "selected" : ""}>Preset 2</option>
        </select></td>
        <td><span class="tag st-${u.status}">${u.status === "approved" ? "Active" : "Disabled"}</span>${u.mustChange ? '<span class="tag warn">Temp password</span>' : ""}</td>
        <td class="muted">${fmtDate(u.lastLogin)}</td>
        <td><div class="row-actions">${acts.join("")}</div></td>
      </tr>`;
    }).join("");

    app.innerHTML = pageHead("users", "Account management", "Approve new FTOs, manage admins, reset passwords and remove accounts.") + notice + `
      <section class="panel">
        <div class="panel-title"><span class="panel-ico">${icon("user")}</span>Pending requests <em class="count-pill">${pending.length}</em></div>
        ${pendingHtml}
      </section>
      <section class="panel" style="margin-top:20px">
        <div class="panel-title"><span class="panel-ico">${icon("users")}</span>Accounts <em class="count-pill">${others.length}</em></div>
        <div class="table-wrap"><table class="users">
          <thead><tr><th>User</th><th>Role</th><th>Preset</th><th>Status</th><th>Last sign in</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </section>`;
  }

  const CONFIRM = {
    deny: (u) => `Deny the account request from ${u}?`,
    delete: (u) => `Permanently delete ${u}'s account?`,
    disable: (u) => `Disable ${u}? They'll be signed out and can't sign in until re-enabled.`,
    reset: (u) => `Reset ${u}'s password? They'll be signed out and get a temporary password.`,
    "remove-admin": (u) => `Remove admin access from ${u}?`,
    "make-admin": (u) => `Give ${u} admin access? Admins can approve and remove accounts.`,
    "reset-presets": (u) => `Unlock every used preset for ${u} on every topic?`,
  };

  async function adminAction(action, username) {
    if (CONFIRM[action] && !window.confirm(CONFIRM[action](username))) return;
    const r = await postJSON("/api/admin", { action, username });
    adminNotice = r.ok
      ? { text: r.body.message, ok: true, temp: r.body.tempPassword || null }
      : { text: r.body.error || "Something went wrong.", ok: false };
    if (r.ok && action === "remove-admin" && username.toLowerCase() === me.username.toLowerCase()) {
      me.role = "member";
      renderUserMenu();
      location.hash = "#/";
      return;
    }
    renderAdmin();
  }

  function renderAccount(notice) {
    const forced = me && me.mustChange;
    app.innerHTML = (forced ? "" : pageHead("user", me.username, me.role === "admin" ? "Admin account" : "Member account")) + `
      ${forced ? `<div class="notice warn"><span>You're signed in with a temporary password. Set your own password to continue.</span></div>` : ""}
      ${notice ? `<div class="notice ${notice.ok ? "ok" : "err"}"><span>${esc(notice.text)}</span></div>` : ""}
      <section class="panel narrow">
        <div class="panel-title"><span class="panel-ico">${icon("key")}</span>Change password</div>
        <form id="pwForm" class="stack">
          <label>Current password${forced ? " <small>(the temporary one)</small>" : ""}<input name="current" type="password" autocomplete="current-password" required></label>
          <label>New password <small>(8+ characters)</small><input name="password" type="password" autocomplete="new-password" required></label>
          <label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" required></label>
          <button class="btn primary" type="submit">Update password</button>
          <p class="hint">Changing your password signs you out everywhere else.</p>
        </form>
      </section>`;
    document.getElementById("pwForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const r = await postJSON("/api/auth?action=password", f);
      if (r.ok) {
        const wasForced = me.mustChange;
        me.mustChange = false;
        if (wasForced) { location.hash = "#/"; showToast("Password updated"); return; }
        renderAccount({ ok: true, text: "Password updated." });
      } else {
        renderAccount({ ok: false, text: r.body.error || "Couldn't update the password." });
      }
    });
  }

  // ---------- routing ----------
  function currentId() {
    const m = location.hash.match(/^#\/item\/([\w-]+)/);
    return m ? m[1] : null;
  }

  function render(scrollTop) {
    const h = location.hash;
    if (me && me.mustChange && h !== "#/account") { location.hash = "#/account"; return; }
    const id = currentId();
    if (h === "#/admin") renderAdmin();
    else if (h === "#/account" && me) renderAccount();
    else if (id) renderDetail(id);
    else renderGrid();
    if (scrollTop) window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", () => render(true));

  // ---------- events ----------
  app.addEventListener("click", async (e) => {
    const jump = e.target.closest("[data-jump]");
    if (jump) {
      e.preventDefault();
      document.getElementById("script").scrollIntoView({ behavior: "smooth" });
      return;
    }
    const adm = e.target.closest("[data-admin]");
    if (adm) { adminAction(adm.dataset.admin, adm.dataset.user); return; }
    const cp = e.target.closest("[data-copy]");
    if (cp) { await copy(cp.dataset.copy); showToast("Password copied"); return; }
    const chip = e.target.closest("[data-filter]");
    if (chip) {
      sectionFilter = chip.dataset.filter;
      renderGrid();
      return;
    }
    const presetBtn = e.target.closest("[data-preset]");
    if (presetBtn && S) { loadScript(S.topic, parseInt(presetBtn.dataset.preset, 10)); return; }
    const btn = e.target.closest("[data-action]");
    if (btn && S) {
      if (btn.dataset.action === "copy-all") {
        const blocked = copyBlocked();
        if (blocked) { showToast(blocked, true); return; }
        const firstUse = S.active !== S.variant;
        if (!(await claimPreset())) return;
        await copy(flatLines().join("\n"));
        showToast("Full script copied");
        if (firstUse) renderScript();
      } else if (btn.dataset.action === "reset") {
        const prefix = keyPrefix();
        [...sent].forEach((k) => { if (k.startsWith(prefix)) sent.delete(k); });
        renderScript();
        showToast("Progress reset");
      }
      return;
    }
    const line = e.target.closest(".line");
    if (line) {
      const blocked = copyBlocked();
      if (blocked) { showToast(blocked, true); return; }
      const firstUse = S.active !== S.variant;
      if (!(await claimPreset())) return;
      await copy(line.dataset.line);
      sent.add(line.dataset.key);
      showToast("Line copied");
      if (firstUse) { renderScript(); return; }
      line.classList.add("sent");
      line.querySelector(".copy-ico").textContent = "✓";
      updateProgress();
    }
  });

  app.addEventListener("change", (e) => {
    if (e.target.id === "presetSelect" && S) { loadScript(S.topic, parseInt(e.target.value, 10)); return; }
    const sel = e.target.closest("[data-preset-user]");
    if (sel) {
      const user = sel.dataset.presetUser;
      const val = sel.value;
      if (!window.confirm(val ? `Assign ${user} to Preset ${val}? This clears their used presets.` : `Remove ${user}'s preset?`)) { renderAdmin(); return; }
      postJSON("/api/admin", { action: "set-preset", username: user, preset: val || null }).then((r) => {
        adminNotice = r.ok ? { text: r.body.message, ok: true } : { text: r.body.error || "Something went wrong.", ok: false };
        if (r.ok && user.toLowerCase() === me.username.toLowerCase()) me.presetGroup = val ? parseInt(val, 10) : null;
        renderAdmin();
      });
    }
  });

  let searchTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (location.hash !== "#/" && location.hash !== "" && searchInput.value.trim()) {
        location.hash = "#/"; // searching from a topic page jumps back to the grid
      } else {
        render(false);
      }
    }, 120);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== searchInput) {
      e.preventDefault();
      searchInput.focus();
    } else if (e.key === "Escape" && document.activeElement === searchInput) {
      searchInput.value = "";
      searchInput.blur();
      render(false);
    }
  });

  userMenu.addEventListener("click", async (e) => {
    if (e.target.closest("#signOut")) {
      await fetch("/api/auth?action=logout", { method: "POST" });
      location.href = "/";
    }
  });

  // ---------- load ----------
  Promise.all([
    fetch("data/checklist.json", { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }),
    fetch("/api/auth?action=me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ])
    .then(([json, meRes]) => {
      data = json;
      me = meRes && meRes.user ? meRes.user : null;
      if (json.title) document.getElementById("siteTitle").textContent = json.title;
      if (json.subtitle) document.getElementById("siteSubtitle").textContent = json.subtitle;
      renderUserMenu();
      render(false);
      refreshPending();
    })
    .catch(() => {
      app.innerHTML = `<div class="empty-state">Couldn't load the checklist data.</div>`;
    });
})();
