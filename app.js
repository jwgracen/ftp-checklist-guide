// LSPD Hub
// A shell of tools. Each tool is one entry in TOOLS below; the sidebar, the
// dashboard and the router all read from it.
// Routes:
//   "#/"                  hub dashboard
//   "#/ftp"               FTP Checklist Guide (topic grid)
//   "#/ftp/item/<id>"     FTP topic page ("#/item/<id>" still works and redirects)
//   "#/tool/<id>"         a tool that isn't built yet (placeholder page)
//   "#/admin", "#/account"

(function () {
  const app = document.getElementById("app");
  const searchInput = document.getElementById("search");
  const toast = document.getElementById("toast");
  const sideNav = document.getElementById("sideNav");
  const sideFoot = document.getElementById("sideFoot");
  const crumbsEl = document.getElementById("crumbs");

  let data = null;
  let me = null; // signed-in user from /api/auth?action=me
  let pendingCount = 0;
  let sectionFilter = "all";
  const userMenu = document.getElementById("userMenu");
  const sent = new Set(); // "itemId:lineIndex" for lines copied this visit

  // ---------- server clock (top bar, every page) ----------
  // GTA World server time is UTC, the same clock the report generators write in.
  (function serverClock() {
    const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const $ = (id) => document.getElementById(id);
    const p2 = (n) => String(n).padStart(2, "0");
    const el = $("serverClock");
    if (!el) return;
    function tick() {
      const d = new Date();
      $("scHM").textContent = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
      $("scSec").textContent = `:${p2(d.getUTCSeconds())}`;
      $("scDate").textContent = `${p2(d.getUTCDate())}/${MON[d.getUTCMonth()]}/${d.getUTCFullYear()}`;
      $("scPopServer").textContent = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} · ${p2(d.getUTCDate())}/${MON[d.getUTCMonth()]}`;
      $("scPopLocal").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + " " +
        (d.toLocaleTimeString([], { timeZoneName: "short" }).split(" ").pop() || "");
      const ahead = d.getTimezoneOffset() / 60; // hours the server (UTC) is ahead of you
      const h = Math.abs(ahead);
      const hrs = `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? "" : "s"}`;
      $("scPopNote").textContent = ahead === 0 ? "You're on server time." : `The server is ${hrs} ${ahead > 0 ? "ahead of" : "behind"} you.`;
      el.setAttribute("aria-label", `Server time ${$("scHM").textContent}, ${$("scDate").textContent}`);
    }
    tick();
    // Line up with the start of each second so it never skips or lags.
    setTimeout(() => { tick(); setInterval(tick, 1000); }, 1000 - (Date.now() % 1000));
  })();

  // ---------- tools ----------
  // status: "live" opens `route`; "soon" opens a placeholder page at #/tool/<id>.
  // To add a tool: add an entry here, then give it a render function in render().
  const TOOLS = [
    {
      id: "ftp",
      name: "FTP Checklist Guide",
      unit: "Field Training Program",
      icon: "clipboard",
      color: "96, 165, 250", // blue
      status: "live",
      route: "#/ftp",
      desc: "Every item on the P1 checklist with the exact policy wording and an in character teaching script you can paste straight into the game.",
    },
    {
      id: "citations",
      name: "Traffic Citation Generator",
      unit: "Traffic Division",
      icon: "ticket",
      color: "52, 211, 153", // green
      status: "live",
      route: "#/citations",
      frame: "/citations/", // full-page tool, loaded in the tool frame
      desc: "Traffic citations, parking tickets and impound reports with finished narratives, plus records and statistics, shifts, arrests and milestones.",
    },
    {
      id: "leaderboard",
      name: "Leaderboard",
      unit: "Traffic Division",
      icon: "trophy",
      color: "251, 191, 36", // amber
      status: "live",
      route: "#/leaderboard",
      desc: "Who's issued the most fines and the biggest dollar total, by day, week and month. Built from every report officers generate on the hub.",
    },
  ];
  const toolById = (id) => TOOLS.find((t) => t.id === id);
  // Each tool's signature color ("r, g, b") as CSS variables: --tc for solid uses, --tc-rgb for tints.
  const BRAND_RGB = "139, 124, 255";
  const tcStyle = (rgb) => `--tc: rgb(${rgb || BRAND_RGB}); --tc-rgb: ${rgb || BRAND_RGB};`;
  const toolHref = (t) => (t.status === "live" ? t.route : "#/tool/" + t.id);

  // Shown on the dashboard. Newest first.
  const UPDATES = [
    { date: "Nov 2026", text: "Server time is now always visible in the top bar. Hover it to compare with your own time." },
    { date: "Nov 2026", text: "New look: a glass design with color accents across the whole hub, including every page of the Citation Generator." },
    { date: "Nov 2026", text: "New Leaderboard: see who's issued the most fines by day, week and month. Reports from the Citation Generator count automatically." },
    { date: "Nov 2026", text: "Traffic Citation Generator is now in the hub. Set your officer profile on the Account page and it fills in your reports." },
    { date: "Nov 2026", text: "The site is now the LSPD Hub, a home for all department tools." },
    { date: "Nov 2026", text: "FTP Checklist Guide: all 9 topics have 10 wordings in both presets." },
  ];

  // Recently opened FTP topics, kept in this browser only.
  const RECENT_KEY = "lspdhub:recent";
  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter((id) => findItem(id)); } catch (e) { return []; }
  }
  function pushRecent(id) {
    try {
      const list = [id, ...getRecent().filter((x) => x !== id)].slice(0, 4);
      localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    } catch (e) { /* storage unavailable */ }
  }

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
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-6h4v6"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3.5h6v1"/><rect x="9" y="3" width="6" height="3" rx="1"/><path d="M8.5 11l1.5 1.5 3-3"/><path d="M14.5 12h1.5"/><path d="M8.5 16.5h7"/>',
    ticket: '<path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 5v2"/><path d="M14 11v2"/><path d="M14 17v2"/><path d="M7.5 10h3.5"/><path d="M7.5 14h3.5"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><path d="M16.75 14v6"/><path d="M13.75 17h6"/>',
    bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z"/><path d="M14.5 6.5L17 4l3 3-2.5 2.5"/>',
    arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4"/><path d="M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4"/><path d="M8.5 20.5h7"/><path d="M9.5 17h5l.5 3.5h-6z"/>',
    chevL: '<path d="M15 18l-6-6 6-6"/>',
    chevR: '<path d="M9 18l6-6-6-6"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/>',
    badge: '<path d="M12 3l7.5 2.8v5.7c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V5.8z"/><path d="M12 8.2l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z"/>',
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

  // ---------- shell: sidebar, breadcrumbs, title ----------
  function routeKey() {
    const h = location.hash || "#/";
    if (h.startsWith("#/ftp")) return "ftp";
    const framed = TOOLS.find((t) => t.frame && h === t.route);
    if (framed) return framed.id;
    if (h.startsWith("#/tool/")) return h.slice(7);
    const plain = TOOLS.find((t) => !t.frame && t.route && h === t.route);
    if (plain) return plain.id;
    if (h === "#/admin") return "admin";
    if (h === "#/account") return "account";
    return "home";
  }

  function renderSidebar() {
    const key = routeKey();
    const cur = currentId();
    const navLink = (href, ic, label, active, extra = "", rgb) =>
      `<a class="nav-link${active ? " active" : ""}" href="${href}" style="${tcStyle(rgb)}">${icon(ic)}<span>${esc(label)}</span>${extra}</a>`;

    let html = `<div class="nav-group"><div class="nav-label">Overview</div>
      ${navLink("#/", "home", "Dashboard", key === "home")}
    </div>
    <div class="nav-group"><div class="nav-label">Tools</div>`;
    TOOLS.forEach((t) => {
      const active = key === t.id;
      html += navLink(toolHref(t), t.icon, t.name, active, t.status === "soon" ? `<em class="nav-tag">Soon</em>` : "", t.color);
      // The open tool lists its pages underneath.
      if (t.id === "ftp" && active && data) {
        html += `<div class="sub-nav">${data.sections.map((s) => `
          <div class="sub-label">${esc(s.title)}</div>
          ${s.items.map((it) => `<a class="sub-link${cur === it.id ? " active" : ""}" href="#/ftp/item/${esc(it.id)}">${esc(it.title)}</a>`).join("")}`).join("")}
        </div>`;
      }
    });
    html += `</div>`;

    if (me && me.role === "admin") {
      html += `<div class="nav-group"><div class="nav-label">Management</div>
        ${navLink("#/admin", "users", "Accounts", key === "admin", pendingCount ? `<b class="nav-badge">${pendingCount}</b>` : "")}
      </div>`;
    }
    sideNav.innerHTML = html;
    const pageTool = toolById(key);
    document.body.setAttribute("style", tcStyle(pageTool && pageTool.color));

    sideFoot.innerHTML = me
      ? `<a class="side-user${key === "account" ? " active" : ""}" href="#/account" title="Your account">
          <span class="avatar">${esc(initials(me.username))}</span>
          <span class="side-user-text"><strong>${esc(me.username)}</strong><small>${me.role === "admin" ? "Administrator" : "Member"}</small></span>
        </a>
        <button class="side-out" id="signOut" title="Sign out">${icon("logout")}</button>`
      : "";
  }

  // crumbs: [[label, href], ...]; the last one is the current page.
  function setCrumbs(list, title) {
    crumbsEl.innerHTML = list
      .map(([label, href], i) => (i < list.length - 1 && href ? `<a href="${href}">${esc(label)}</a><span class="sep">/</span>` : `<span class="here">${esc(label)}</span>`))
      .join("");
    document.title = title ? `${title} · LSPD Hub` : "LSPD Hub";
  }

  // ---------- hub dashboard ----------
  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  }

  function toolCard(t, q) {
    const live = t.status === "live";
    const meta = t.id === "ftp" && data
      ? `<span class="pill">${allItems().length} topics</span><span class="pill">${data.sections.length} sections</span>`
      : t.id === "leaderboard"
        ? `<span class="pill">Daily</span><span class="pill">Weekly</span><span class="pill">Monthly</span>`
      : t.id === "citations"
        ? `<span class="pill">Citations</span><span class="pill">Parking</span><span class="pill">Impounds</span>`
        : (t.planned ? `<span class="pill">${t.planned.length} planned features</span>` : "");
    return `<a class="tool-card${live ? "" : " soon"}" href="${toolHref(t)}" style="${tcStyle(t.color)}">
      <div class="tool-top">
        <span class="tool-icon">${icon(t.icon)}</span>
        <span class="status ${live ? "live" : "soon"}"><i></i>${live ? "Live" : "In development"}</span>
      </div>
      <div class="tool-unit">${esc(t.unit)}</div>
      <h3>${hl(t.name, q)}</h3>
      <p>${esc(t.desc)}</p>
      <div class="tool-foot">${meta}<span class="tool-go">${live ? "Open" : "Preview"}${icon("arrow")}</span></div>
    </a>`;
  }

  function renderDashboard() {
    setCrumbs([["Dashboard"]]);
    const q = searchInput.value.trim();
    const ql = q.toLowerCase();
    const live = TOOLS.filter((t) => t.status === "live").length;
    const soon = TOOLS.length - live;
    const tools = TOOLS.filter((t) => !q || (t.name + " " + t.unit + " " + t.desc).toLowerCase().includes(ql));
    const topicHits = q ? allItems().filter(({ item }) => itemText(item).includes(ql)) : [];
    const recent = getRecent().map(findItem);
    const quick = recent.length ? recent : allItems().slice(0, 4);

    let html = `
      <section class="hero hub-hero">
        <div class="hero-text">
          <div class="eyebrow"><span class="dot"></span>Los Santos Police Department</div>
          <h1>${greeting()}${me ? `, <span class="accent">${esc(me.username)}</span>` : ""}.</h1>
          <p>Your department toolkit in one place. Pick a tool below or from the sidebar to get started.</p>
        </div>
        <div class="stats">
          <div class="stat"><div class="stat-num">${live}</div><div class="stat-label">Tools live</div></div>
          ${soon ? `<div class="stat"><div class="stat-num">${soon}</div><div class="stat-label">In development</div></div>` : `<div class="stat"><div class="stat-num">${data ? data.sections.length : 0}</div><div class="stat-label">FTP sections</div></div>`}
          <div class="stat"><div class="stat-num">${allItems().length}</div><div class="stat-label">FTP topics</div></div>
        </div>
      </section>
      ${me && !profileComplete(me.profile) ? `<div class="notice warn profile-nudge"><span><strong>Finish your officer profile.</strong> Add your name, rank, badge number and callsign so tools can fill them in for you.</span><a class="btn primary sm" href="#/account">Set up profile</a></div>` : ""}

      <section class="group">
        <div class="group-head"><h2>Tools</h2><span class="group-line"></span><span class="group-count">${tools.length} of ${TOOLS.length}</span></div>
        <div class="tool-grid">
          ${tools.map((t) => toolCard(t, q)).join("")}
          ${!q ? `<div class="tool-card placeholder"><span class="tool-icon">${icon("grid")}</span><h3>More tools coming</h3><p>New tools will show up here and in the sidebar as they're added to the hub.</p></div>` : ""}
        </div>
        ${q && !tools.length ? `<div class="empty-mini">No tools match "${esc(q)}".</div>` : ""}
      </section>`;

    if (q) {
      html += `<section class="group">
        <div class="group-head"><h2>Checklist topics</h2><span class="group-line"></span><span class="group-count">${topicHits.length} ${topicHits.length === 1 ? "match" : "matches"}</span></div>
        ${topicHits.length
          ? `<div class="quick-list">${topicHits.map(({ sec, item }) => quickRow(sec, item, q)).join("")}</div>`
          : `<div class="empty-mini">No checklist topics match "${esc(q)}".</div>`}
      </section>`;
    } else {
      html += `<div class="dash-split">
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon(recent.length ? "clock" : "bolt")}</span>${recent.length ? "Jump back in" : "Quick start"}<a class="panel-link" href="#/ftp">All topics</a></div>
          <div class="quick-list">${quick.map(({ sec, item }) => quickRow(sec, item)).join("")}</div>
        </section>
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("wrench")}</span>Hub updates</div>
          <ul class="updates">${UPDATES.map((u) => `<li><span>${esc(u.date)}</span>${esc(u.text)}</li>`).join("")}</ul>
        </section>
      </div>`;
    }
    app.innerHTML = html;
  }

  function quickRow(sec, item, q) {
    return `<a class="quick-row" href="#/ftp/item/${esc(item.id)}" style="${tcStyle(toolById("ftp").color)}">
      <span class="quick-ico">${itemIcon(item)}</span>
      <span class="quick-text"><strong>${hl(item.title, q)}</strong><small>FTP Checklist · ${esc(sec.title)}</small></span>
      <span class="quick-go">${icon("arrow")}</span>
    </a>`;
  }

  // ---------- Leaderboard ----------
  // Data comes from /api/reports?action=leaderboard. Reports reach the server from the
  // Citation Generator (see the sync script at the end of citations/index.html).
  const LB_KEY = "lspdhub:leaderboard";
  const lb = (() => {
    const d = { period: "week", offset: 0, metric: "total" };
    try { return Object.assign(d, JSON.parse(localStorage.getItem(LB_KEY) || "{}"), { offset: 0 }); } catch (e) { return d; }
  })();
  let lbData = null, lbLoading = false, lbTimer = null, lbReq = 0;
  const LB_PERIODS = [["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"], ["all", "All time"]];
  const LB_UNIT = { day: "today", week: "this week", month: "this month", all: "overall" };

  const usd = (n) => "$" + Math.round(n || 0).toLocaleString("en-US");
  const num = (n) => Math.round(n || 0).toLocaleString("en-US");
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : (many || one + "s")}`;
  function lbSave() { try { localStorage.setItem(LB_KEY, JSON.stringify({ period: lb.period, metric: lb.metric })); } catch (e) { /* ignore */ } }
  const lbValue = (r) => (lb.metric === "fines" ? r.fines : r.total);
  const lbFmt = (v) => (lb.metric === "fines" ? plural(v, "fine") : usd(v));

  function agoText(iso) {
    if (!iso) return "";
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hr${h === 1 ? "" : "s"} ago`;
    const d = Math.round(h / 24);
    return `${d} day${d === 1 ? "" : "s"} ago`;
  }

  function movement(r) {
    if (lbData.period === "all" || !r.pos) return "";
    if (!r.prevPos) return `<span class="mv new" title="Not on the board last period">New</span>`;
    const d = r.prevPos - r.pos;
    if (d > 0) return `<span class="mv up" title="Up ${d} from #${r.prevPos}">▲ ${d}</span>`;
    if (d < 0) return `<span class="mv down" title="Down ${-d} from #${r.prevPos}">▼ ${-d}</span>`;
    return `<span class="mv same" title="Same as last period">–</span>`;
  }

  function officerCell(r, big) {
    const sub = [r.rank, r.callsign].filter(Boolean).join(" · ");
    return `<span class="avatar${big ? " lg" : ""}">${esc(initials(r.name))}</span>
      <span class="lb-who"><strong>${esc(r.name)}${r.me ? ' <span class="you">You</span>' : ""}</strong>${sub ? `<small>${esc(sub)}</small>` : ""}</span>`;
  }

  function delta(cur, prev, money) {
    if (prev == null || lbData.period === "all") return "";
    const d = cur - prev;
    const label = lbData.offset === 0 ? "vs last " + { day: "day", week: "week", month: "month" }[lbData.period] : "vs period before";
    if (!d) return `<div class="kpi-delta">Same as ${label.replace("vs ", "")}</div>`;
    return `<div class="kpi-delta ${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${money ? usd(Math.abs(d)) : num(Math.abs(d))} ${label}</div>`;
  }

  function lbStanding() {
    const rows = lbData.rows;
    const mine = rows.find((r) => r.me);
    const when = lbData.isCurrent ? LB_UNIT[lbData.period] : "in this period";
    if (!mine) {
      const first = rows[0];
      return `<div class="lb-standing"><span class="ls-ico">${icon("ticket")}</span><div>
        <strong>You haven't written a citation or parking ticket ${esc(when)}.</strong>
        <span>${first ? `${esc(first.name)} leads with ${lbFmt(lbValue(first))}. ` : ""}Reports you generate in the <a href="#/citations">Citation Generator</a> show up here automatically.</span>
      </div></div>`;
    }
    const idx = rows.indexOf(mine);
    const ahead = rows.slice(0, idx).reverse().find((r) => r.pos < mine.pos);
    let gap = "";
    if (mine.pos === 1) {
      const second = rows.find((r) => r.pos > 1);
      gap = second ? `You're ${lbFmt(lbValue(mine) - lbValue(second))} ahead of ${esc(second.name)}.` : "Nobody else is on the board yet.";
    } else if (ahead) {
      const need = lbValue(ahead) - lbValue(mine);
      gap = need > 0 ? `${lbFmt(need)} behind ${esc(ahead.name)} at #${ahead.pos}.` : `Level with ${esc(ahead.name)}.`;
    }
    return `<div class="lb-standing mine"><span class="ls-pos">#${mine.pos}</span><div>
      <strong>You're ${ordinal(mine.pos)} ${esc(when)} with ${usd(mine.total)} from ${plural(mine.fines, "fine")}.</strong>
      <span>${gap}</span>
    </div></div>`;
  }
  function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

  function podium(rows) {
    const top = rows.slice(0, 3);
    if (!top.length) return "";
    const order = [top[1], top[0], top[2]].filter(Boolean);
    const medal = { 1: "gold", 2: "silver", 3: "bronze" };
    return `<div class="podium${top.length < 3 ? " short" : ""}">${order.map((r) => {
      const m = medal[r.pos] || "bronze";
      return `<div class="pod ${m}${r.me ? " is-me" : ""}">
        <div class="pod-medal">${r.pos}</div>
        <span class="avatar xl">${esc(initials(r.name))}</span>
        <div class="pod-name">${esc(r.name)}${r.me ? ' <span class="you">You</span>' : ""}</div>
        <div class="pod-sub">${esc([r.rank, r.callsign].filter(Boolean).join(" · ")) || "&nbsp;"}</div>
        <div class="pod-value">${lb.metric === "fines" ? num(r.fines) : usd(r.total)}</div>
        <div class="pod-label">${lb.metric === "fines" ? (r.fines === 1 ? "fine issued" : "fines issued") : "in fines"}</div>
        <div class="pod-meta">${lb.metric === "fines" ? usd(r.total) : plural(r.fines, "fine")} · ${plural(r.reports, "report")}</div>
        <div class="pod-step"></div>
      </div>`;
    }).join("")}</div>`;
  }

  function lbTable(rows) {
    if (!rows.length) return "";
    const lead = Math.max(1, lbValue(rows[0]));
    const showMv = lbData.period !== "all";
    return `<section class="panel lb-table-panel">
      <div class="panel-title"><span class="panel-ico">${icon("users")}</span>Standings<em class="count-pill">${rows.length}</em></div>
      <div class="table-wrap"><table class="lb-table">
        <thead><tr>
          <th class="c-pos">#</th>${showMv ? '<th class="c-mv"></th>' : ""}<th>Officer</th>
          <th class="num ${lb.metric === "fines" ? "sorted" : ""}">Fines</th>
          <th class="num ${lb.metric === "total" ? "sorted" : ""}">Total</th>
          <th class="num hide-sm">Reports</th><th class="num hide-sm">Avg fine</th><th class="hide-md">Most cited</th>
        </tr></thead>
        <tbody>${rows.map((r) => `
          <tr class="${r.me ? "is-me" : ""}">
            <td class="c-pos"><span class="pos p${r.pos <= 3 ? r.pos : "x"}">${r.pos}</span></td>
            ${showMv ? `<td class="c-mv">${movement(r)}</td>` : ""}
            <td><div class="lb-officer">${officerCell(r)}</div>
              <div class="lb-bar"><i style="width:${Math.max(2, (lbValue(r) / lead) * 100).toFixed(1)}%"></i></div></td>
            <td class="num">${num(r.fines)}</td>
            <td class="num strong">${usd(r.total)}</td>
            <td class="num hide-sm">${num(r.reports)}${r.parking ? `<small>${num(r.parking)} parking</small>` : ""}</td>
            <td class="num hide-sm">${usd(r.avg)}</td>
            <td class="hide-md">${r.topCharge ? `<span class="charge" title="${esc(r.topCharge.code)}">${esc(r.topCharge.code.replace(/\.\s.*$/, ""))}</span><small>${esc(r.topCharge.code.replace(/^[^.]*\.\s*/, ""))} · ${r.topCharge.n}×</small>` : "–"}</td>
          </tr>`).join("")}
        </tbody>
      </table></div>
    </section>`;
  }

  function renderLeaderboard() {
    setCrumbs([["Dashboard", "#/"], ["Leaderboard"]], "Leaderboard");
    const d = lbData;
    const sameView = d && d.period === lb.period && d.offset === lb.offset && d.metric === lb.metric;
    const seg = LB_PERIODS.map(([k, label]) => `<button type="button" class="seg-btn${lb.period === k ? " on" : ""}" data-lb-period="${k}">${label}</button>`).join("");
    const metricSeg = [["total", "Total fines ($)"], ["fines", "Number of fines"]]
      .map(([k, label]) => `<button type="button" class="seg-btn${lb.metric === k ? " on" : ""}" data-lb-metric="${k}">${label}</button>`).join("");
    const label = sameView ? d.label : "Loading…";
    const range = sameView ? d.range : "";

    let body;
    if (!sameView) {
      body = `<p class="loading">${lbLoading ? "Loading the leaderboard…" : ""}</p>`;
    } else if (d.error) {
      body = `<div class="notice err"><span>${esc(d.error)}</span><button class="btn" data-lb-refresh>Try again</button></div>`;
    } else {
      const t = d.totals, p = d.prevTotals;
      body = `
        <div class="lb-kpis">
          <div class="lb-kpi"><span>Fines issued</span><b>${usd(t.total)}</b>${delta(t.total, p && p.total, true)}</div>
          <div class="lb-kpi"><span>Fines written</span><b>${num(t.fines)}</b>${delta(t.fines, p && p.fines)}</div>
          <div class="lb-kpi"><span>Reports</span><b>${num(t.reports)}</b>${delta(t.reports, p && p.reports)}</div>
          <div class="lb-kpi"><span>Officers on the board</span><b>${num(t.officers)}<small> of ${num(t.roster)}</small></b><div class="kpi-delta">${t.fines ? "Avg " + usd(t.total / t.fines) + " per fine" : "&nbsp;"}</div></div>
        </div>
        ${lbStanding()}
        ${d.rows.length ? podium(d.rows) + lbTable(d.rows) : `
          <section class="panel lb-empty">
            <div class="build-art">${icon("trophy")}</div>
            <h2>No fines ${d.isCurrent ? esc(LB_UNIT[d.period]) + " yet" : "in this period"}</h2>
            <p>${d.isCurrent ? "The first officer to generate a citation or parking ticket takes the top spot." : "Nobody generated a citation or parking ticket in this period."}</p>
            ${d.isCurrent ? `<a class="btn primary" href="#/citations">Open the Citation Generator</a>` : ""}
          </section>`}
        ${d.idle.length ? `<section class="lb-idle"><div class="lb-idle-head">No reports ${d.isCurrent ? esc(LB_UNIT[d.period]) : "in this period"} <em>${d.idle.length}</em></div>
          <div class="lb-idle-list">${d.idle.map((r) => `<span class="idle-chip${r.me ? " is-me" : ""}"><span class="avatar sm">${esc(initials(r.name))}</span>${esc(r.name)}</span>`).join("")}</div></section>` : ""}
        <p class="lb-foot">Updated ${esc(agoText(d.generatedAt))}. Counts every citation and parking ticket generated in the Citation Generator, by the stop's date and time (server time). Editing or deleting a report there updates the board.</p>`;
    }

    app.innerHTML = `
      <section class="hero lb-hero">
        <div class="hero-text">
          <div class="eyebrow"><span class="dot"></span>Traffic Division · Leaderboard</div>
          <h1>Who's writing <span class="accent">the most paper?</span></h1>
          <p>Fines issued by every officer on the hub, ranked by ${lb.metric === "fines" ? "how many fines they've written" : "total dollars issued"}.</p>
        </div>
        <div class="hero-trophy">${icon("trophy")}</div>
      </section>

      <div class="lb-controls panel">
        <div class="seg" role="group" aria-label="Period">${seg}</div>
        <div class="lb-nav">
          <button type="button" class="icon-btn" data-lb-step="-1" ${lb.period === "all" ? "disabled" : ""} title="Previous">${icon("chevL")}</button>
          <div class="lb-when"><strong>${esc(label)}</strong><small>${esc(range)}</small></div>
          <button type="button" class="icon-btn" data-lb-step="1" ${lb.period === "all" || lb.offset >= 0 ? "disabled" : ""} title="Next">${icon("chevR")}</button>
        </div>
        <div class="seg" role="group" aria-label="Rank by">${metricSeg}</div>
        <button type="button" class="icon-btn lb-refresh${lbLoading ? " spin" : ""}" data-lb-refresh title="Refresh">${icon("refresh")}</button>
      </div>
      <div class="lb-body">${body}</div>`;

    if (!sameView && !lbLoading) loadLeaderboard();
    clearInterval(lbTimer);
    lbTimer = setInterval(() => {
      if (location.hash !== "#/leaderboard") { clearInterval(lbTimer); return; }
      if (!document.hidden) loadLeaderboard(true);
    }, 60000);
  }

  async function loadLeaderboard(quiet) {
    const req = ++lbReq;
    lbLoading = true;
    if (!quiet) { const r = app.querySelector(".lb-refresh"); if (r) r.classList.add("spin"); }
    const want = { period: lb.period, offset: lb.offset, metric: lb.metric };
    const r = await api(`/api/reports?action=leaderboard&period=${want.period}&offset=${want.offset}&metric=${want.metric}`);
    if (req !== lbReq) return; // a newer request took over
    lbLoading = false;
    lbData = r.ok ? r.body : Object.assign({}, want, { error: (r.body && r.body.error) || "Couldn't load the leaderboard." });
    if (location.hash === "#/leaderboard") {
      const y = window.scrollY;
      renderLeaderboard();
      if (quiet) window.scrollTo(0, y);
    }
  }

  app.addEventListener("click", (e) => {
    const per = e.target.closest("[data-lb-period]");
    if (per) { lb.period = per.dataset.lbPeriod; lb.offset = 0; lbSave(); renderLeaderboard(); return; }
    const met = e.target.closest("[data-lb-metric]");
    if (met) { lb.metric = met.dataset.lbMetric; lbSave(); renderLeaderboard(); return; }
    const step = e.target.closest("[data-lb-step]");
    if (step && !step.disabled) { lb.offset = Math.min(0, lb.offset + parseInt(step.dataset.lbStep, 10)); renderLeaderboard(); return; }
    if (e.target.closest("[data-lb-refresh]")) loadLeaderboard();
  });

  // The generator says when it has sent new reports; refresh if the board is open.
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== "lspdhub:reports-synced") return;
    if (location.hash === "#/leaderboard") loadLeaderboard(true);
    else lbData = null; // stale; reload next time it's opened
  });

  // ---------- full-page tools (loaded in an iframe) ----------
  // The frame is created once per tool and hidden, not destroyed, when you leave,
  // so a half-filled form survives moving around the hub.
  const toolFrame = document.getElementById("toolFrame");
  const frames = {}; // tool id -> iframe

  const profileComplete = (p) => !!(p && p.name && p.rank && p.badge && p.callsign);

  function renderFrameTool(t) {
    setCrumbs([["Dashboard", "#/"], [t.name]], t.name);
    app.hidden = true;
    toolFrame.hidden = false;
    document.body.classList.add("frame-mode");
    const p = me && me.profile;
    let banner = toolFrame.querySelector(".frame-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "frame-banner";
      toolFrame.prepend(banner);
    }
    if (t.id === "citations" && !profileComplete(p)) {
      banner.innerHTML = `<span class="fb-ico">${icon("user")}</span>
        <span><strong>Set up your officer profile.</strong> Add your name, rank, badge number and callsign once and they fill in on every report.</span>
        <a class="btn primary sm" href="#/account">Set up profile</a>`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
    Object.keys(frames).forEach((id) => { frames[id].hidden = id !== t.id; });
    if (!frames[t.id]) {
      const f = document.createElement("iframe");
      f.className = "tool-iframe";
      f.src = t.frame;
      f.title = t.name;
      f.setAttribute("allow", "clipboard-read; clipboard-write");
      toolFrame.appendChild(f);
      frames[t.id] = f;
    }
  }

  function leaveFrameMode() {
    if (toolFrame.hidden) return;
    toolFrame.hidden = true;
    app.hidden = false;
    document.body.classList.remove("frame-mode");
  }

  // Tell any open tool about a new officer profile.
  function broadcastProfile() {
    Object.values(frames).forEach((f) => {
      try { f.contentWindow.postMessage({ type: "lspdhub:profile", profile: me.profile }, location.origin); } catch (e) { /* not loaded yet */ }
    });
  }

  // ---------- placeholder page for tools that aren't built yet ----------
  function renderToolPlaceholder(t) {
    setCrumbs([["Dashboard", "#/"], [t.name]], t.name);
    app.innerHTML = `
      <header class="detail-head">
        <span class="detail-icon">${icon(t.icon)}</span>
        <div>
          <div class="card-sec">${esc(t.unit)}</div>
          <h1>${esc(t.name)}</h1>
          <p>${esc(t.desc)}</p>
          <div class="head-meta"><span class="status soon"><i></i>In development</span></div>
        </div>
      </header>
      <section class="panel build-panel">
        <div class="build-art">${icon("wrench")}</div>
        <h2>This tool is on its way</h2>
        <p>It's being moved into the hub. Once it's ready it opens right here, no extra sign in needed.</p>
        ${t.planned ? `<ul class="planned">${t.planned.map((p) => `<li>${icon("bolt")}<span>${esc(p)}</span></li>`).join("")}</ul>` : ""}
        <a class="btn primary" href="#/">Back to dashboard</a>
      </section>`;
  }

  // ---------- FTP: topic grid ----------
  function renderGrid() {
    setCrumbs([["Dashboard", "#/"], ["FTP Checklist Guide"]], "FTP Checklist Guide");
    const q = searchInput.value.trim();
    const items = allItems();
    const totalLines = items.reduce((n, x) => n + lineCount(x.item), 0);

    let html = `
      <section class="hero">
        <div class="hero-text">
          <div class="eyebrow"><span class="dot"></span>Field Training Program · P1 Checklist</div>
          <h1>Teach every checklist item <span class="accent">the right way.</span></h1>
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
        html += `<a class="card" href="#/ftp/item/${esc(it.id)}">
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
    if (!found) { location.hash = "#/ftp"; return; }
    const { sec, item } = found;
    setCrumbs([["Dashboard", "#/"], ["FTP Checklist Guide", "#/ftp"], [item.title]], item.title);
    pushRecent(id);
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
        <a href="#/ftp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>All topics</a>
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
        ${prev ? `<a class="pager-btn" href="#/ftp/item/${esc(prev.item.id)}"><small>Previous</small><span>${esc(prev.item.title)}</span></a>` : "<span></span>"}
        ${next ? `<a class="pager-btn next" href="#/ftp/item/${esc(next.item.id)}"><small>Next</small><span>${esc(next.item.title)}</span></a>` : "<span></span>"}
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

  // The sidebar holds the full user card; the top bar only keeps an avatar
  // (and the pending-request count for admins) so it's reachable on phones.
  function renderUserMenu() {
    renderSidebar();
    if (!me) { userMenu.innerHTML = ""; return; }
    userMenu.innerHTML = `
      ${me.role === "admin" && pendingCount ? `<a class="um-btn" href="#/admin" title="${pendingCount} pending account ${pendingCount === 1 ? "request" : "requests"}">${icon("users")}<b class="um-badge">${pendingCount}</b></a>` : ""}
      <a class="um-user" href="#/account" title="Your account"><span class="avatar">${esc(initials(me.username))}</span></a>`;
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
    return `<header class="detail-head">
        <span class="detail-icon">${icon(iconName)}</span>
        <div><div class="card-sec">Accounts</div><h1>${esc(title)}</h1><p>${esc(text)}</p></div>
      </header>`;
  }

  let adminNotice = null; // { text, ok, temp }

  async function renderAdmin() {
    if (!me || me.role !== "admin") { location.hash = "#/"; return; }
    setCrumbs([["Dashboard", "#/"], ["Accounts"]], "Accounts");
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
      acts.push(`<button class="btn sm" data-admin="reset-leaderboard" data-user="${esc(u.username)}">Clear leaderboard</button>`);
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
    "reset-leaderboard": (u) => `Clear ${u}'s leaderboard? Every report they've synced so far stops counting. Their reports in the Citation Generator aren't touched, and new reports they write will count.`,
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

  // LSPD ranks offered as suggestions; any text is still accepted.
  const RANKS = ["Police Officer I", "Police Officer II", "Police Officer III", "Police Officer III+1",
    "Detective I", "Detective II", "Detective III", "Sergeant I", "Sergeant II", "Lieutenant I", "Lieutenant II",
    "Captain I", "Captain II", "Captain III", "Commander", "Deputy Chief of Police", "Assistant Chief of Police", "Chief of Police"];

  function renderAccount(notice, profileNotice) {
    const forced = me && me.mustChange;
    setCrumbs([["Dashboard", "#/"], ["Your account"]], "Your account");
    const p = (me && me.profile) || {};
    const profilePanel = forced ? "" : `
      <section class="panel profile-panel" id="officer-profile">
        <div class="panel-title"><span class="panel-ico">${icon("badge")}</span>Officer profile</div>
        <p class="hint">Your details are saved to your account and filled in automatically wherever a tool needs them, like the officer section, callsign and dash camera line in the Citation Generator. You can still change them on any single report.</p>
        ${profileNotice ? `<div class="notice ${profileNotice.ok ? "ok" : "err"}"><span>${esc(profileNotice.text)}</span></div>` : ""}
        <form id="profileForm" class="stack profile-grid">
          <label>Full name<input name="name" value="${esc(p.name || "")}" placeholder="e.g. John Doe" maxlength="60" autocomplete="off"></label>
          <label>Rank<input name="rank" value="${esc(p.rank || "")}" placeholder="e.g. Police Officer II" maxlength="60" list="rankList" autocomplete="off"></label>
          <label>Badge number<input name="badge" value="${esc(p.badge || "")}" placeholder="e.g. 12345" maxlength="20" autocomplete="off"></label>
          <label>Callsign<input name="callsign" value="${esc(p.callsign || "")}" placeholder="e.g. 1A12" maxlength="20" autocomplete="off"></label>
          <datalist id="rankList">${RANKS.map((r) => `<option value="${esc(r)}">`).join("")}</datalist>
          <div class="profile-preview" id="profilePreview"></div>
          <button class="btn primary" type="submit">Save profile</button>
        </form>
      </section>`;

    app.innerHTML = (forced ? "" : pageHead("user", me.username, me.role === "admin" ? "Admin account" : "Member account")) + `
      ${forced ? `<div class="notice warn"><span>You're signed in with a temporary password. Set your own password to continue.</span></div>` : ""}
      <div class="account-grid">
        ${profilePanel}
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("key")}</span>Change password</div>
          ${notice ? `<div class="notice ${notice.ok ? "ok" : "err"}"><span>${esc(notice.text)}</span></div>` : ""}
          <form id="pwForm" class="stack">
            <label>Current password${forced ? " <small>(the temporary one)</small>" : ""}<input name="current" type="password" autocomplete="current-password" required></label>
            <label>New password <small>(8+ characters)</small><input name="password" type="password" autocomplete="new-password" required></label>
            <label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" required></label>
            <button class="btn primary" type="submit">Update password</button>
            <p class="hint">Changing your password signs you out everywhere else.</p>
          </form>
        </section>
      </div>`;

    const pf = document.getElementById("profileForm");
    if (pf) {
      const preview = () => {
        const f = Object.fromEntries(new FormData(pf));
        const badge = f.badge.trim().replace(/^#+/, "");
        const cs = f.callsign.trim().toUpperCase();
        document.getElementById("profilePreview").innerHTML = `
          <div class="pp-label">On your reports</div>
          <div class="pp-row"><span>Callsign</span><b>${esc(cs) || "<em>not set</em>"}</b></div>
          <div class="pp-row"><span>Officer</span><b>${esc([f.rank.trim(), f.name.trim()].filter(Boolean).join(" ")) || "<em>not set</em>"}</b></div>
          <div class="pp-row"><span>Badge</span><b>${badge ? "#" + esc(badge) : "<em>not set</em>"}</b></div>
          <div class="pp-row"><span>Dash camera</span><b>${cs ? "** " + esc(cs) + "'s DICV is attached. **" : "<em>needs a callsign</em>"}</b></div>`;
      };
      preview();
      pf.addEventListener("input", preview);
      pf.addEventListener("submit", async (e) => {
        e.preventDefault();
        const r = await postJSON("/api/auth?action=profile", Object.fromEntries(new FormData(pf)));
        if (r.ok) {
          me.profile = r.body.profile;
          broadcastProfile();
          renderAccount(null, { ok: true, text: "Profile saved. Your tools will use these details from now on." });
        } else {
          renderAccount(null, { ok: false, text: r.body.error || "Couldn't save your profile." });
        }
      });
    }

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
    const m = location.hash.match(/^#\/ftp\/item\/([\w-]+)/);
    return m ? m[1] : null;
  }

  function render(scrollTop) {
    const h = location.hash || "#/";
    if (me && me.mustChange && h !== "#/account") { location.hash = "#/account"; return; }
    // Old links from before the hub (#/item/<id>) still work.
    const legacy = h.match(/^#\/item\/([\w-]+)/);
    if (legacy) { location.replace("#/ftp/item/" + legacy[1]); return; }
    const id = currentId();
    const toolMatch = h.match(/^#\/tool\/([\w-]+)/);
    const tool = toolMatch && toolById(toolMatch[1]);
    const framed = TOOLS.find((t) => t.frame && t.status === "live" && h === t.route);
    if (framed) { renderFrameTool(framed); renderSidebar(); closeSidebar(); return; }
    leaveFrameMode();
    if (h === "#/admin") renderAdmin();
    else if (h === "#/account" && me) renderAccount();
    else if (id) renderDetail(id);
    else if (h === "#/ftp") renderGrid();
    else if (h === "#/leaderboard") { const cached = !!lbData; renderLeaderboard(); if (cached && !lbLoading) loadLeaderboard(true); }
    else if (tool && tool.status === "live") { location.replace(tool.route); return; }
    else if (tool) renderToolPlaceholder(tool);
    else if (h !== "#/" && h !== "#") { location.replace("#/"); return; }
    else renderDashboard();
    renderSidebar();
    closeSidebar();
    if (scrollTop) window.scrollTo(0, 0);
  }

  window.addEventListener("hashchange", () => render(true));

  // ---------- mobile sidebar ----------
  const shell = document.querySelector(".shell");
  function closeSidebar() { shell.classList.remove("nav-open"); }
  document.getElementById("menuBtn").addEventListener("click", () => shell.classList.toggle("nav-open"));
  document.getElementById("scrim").addEventListener("click", closeSidebar);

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
      // Searching filters the dashboard or the FTP grid. From any other page it
      // jumps to the closest one: FTP pages go to the FTP grid, the rest to the dashboard.
      const h = location.hash || "#/";
      const onList = h === "#/" || h === "#" || h === "#/ftp";
      if (!onList && searchInput.value.trim()) {
        location.hash = h.startsWith("#/ftp") ? "#/ftp" : "#/";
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

  sideFoot.addEventListener("click", async (e) => {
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
      renderUserMenu();
      render(false);
      refreshPending();
    })
    .catch(() => {
      app.innerHTML = `<div class="empty-state">Couldn't load the hub. Refresh the page to try again.</div>`;
    });
})();
