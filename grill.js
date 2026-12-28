// LSPD Hub: Blue Line Grill
// Scott Hinsley's off-duty food truck (Taco Van, plate HED660). Orders (tickets), quick
// walk-up sales, sales by item, expenses and the menu, saved through /api/grill. Every
// approved user runs the same business.
// Routes (app.js hands every "#/grill..." hash to render() below):
//   #/grill                     dashboard
//   #/grill/tickets             active ticket board (Open, In Progress, Ready)
//   #/grill/tickets/new         new ticket          #/grill/tickets/<id>/edit   edit a ticket
//   #/grill/sale                quick sale (walk-up, no ticket)
//   #/grill/sales               sales by item and over time
//   #/grill/expenses            expenses
//   #/grill/history             completed and cancelled tickets
//   #/grill/menu                menu items and the generated menu board
// Times show in server time (UTC): 24 hour "18:13", dates "27/DEC/2026". Money is whole
// dollars with no thousands comma ($1250). Today / week / month roll over at 4 AM Eastern.

(function () {
  "use strict";

  const hub = () => window.LSPDHub;
  const esc = (s) => hub().esc(s == null ? "" : String(s));
  const icon = (n) => hub().icon(n);
  const toast = (m, err) => hub().showToast(m, err);
  const $ = (sel, root) => (root || document).querySelector(sel);
  const API = "/api/grill";

  // ---------- constants ----------
  const STATUS = {
    open: { label: "Open", next: "in_progress", nextLabel: "Start", prev: null },
    in_progress: { label: "In Progress", next: "ready", nextLabel: "Ready", prev: "open" },
    ready: { label: "Ready", next: "completed", nextLabel: "Complete", prev: "in_progress" },
    completed: { label: "Completed", next: null, prev: null },
    cancelled: { label: "Cancelled", next: null, prev: null },
  };
  const COLUMNS = ["open", "in_progress", "ready"];
  const VIEWS = [
    ["", "Dashboard", "home"],
    ["tickets", "Tickets", "ticket"],
    ["sale", "Quick Sale", "bolt"],
    ["sales", "Sales", "chart"],
    ["expenses", "Expenses", "wallet"],
    ["history", "History", "clock"],
    ["menu", "Menu", "menu"],
  ];
  const PERIODS = [["day", "Today"], ["week", "This week"], ["month", "This month"], ["all", "All time"]];
  const SHORT_PERIODS = [["day", "Today"], ["week", "Week"], ["month", "Month"], ["all", "All time"]];
  const BUILT_IN_IMAGES = [
    ["", "No picture"],
    ["/grill/img/cheeseburger.webp", "Cheeseburger"],
    ["/grill/img/chefs-special.webp", "Double cheeseburger (Chef's Special)"],
    ["/grill/img/french-fries.webp", "French Fries"],
    ["/grill/img/baked-potato.webp", "Baked Potato"],
    ["/grill/img/rice-bowl.webp", "Rice Bowl"],
    ["/grill/img/salad.webp", "Salad"],
  ];
  // Icons only this tab uses (24x24 strokes like the hub's).
  const GICONS = {
    receipt: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6"/><path d="M9 11.5h6"/><path d="M9 15h3.5"/>',
    cup: '<path d="M7 8h10l-1.2 12.5a1.5 1.5 0 0 1-1.5 1.5H9.7a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M6 8h12"/><path d="M12 8l1.5-5H17"/><path d="M8 13h8"/>',
    plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
    chart: '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="7" rx="1"/><rect x="11" y="6" width="3" height="12" rx="1"/><rect x="16" y="13" width="3" height="5" rx="1"/>',
    wallet: '<rect x="3.5" y="6" width="17" height="13" rx="2"/><path d="M3.5 9.5h17"/><path d="M15.5 14h2"/><path d="M6 6l9-2.5L16 6"/>',
    menu: '<path d="M6 3h12v18H6z"/><path d="M9 7.5h6"/><path d="M9 11h6"/><path d="M9 14.5h4"/>',
    truck: '<path d="M2.5 6.5h11v10h-11z"/><path d="M13.5 9.5h4l3 3.5v3.5h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
    minus: '<path d="M5 12h14"/>',
    undo: '<path d="M9 14l-5-5 5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5"/><path d="M18 9.5v5"/>',
  };
  const gi = (n) => (GICONS[n] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${GICONS[n]}</svg>` : icon(n));

  // ---------- formatting ----------
  const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const p2 = (n) => String(n).padStart(2, "0");
  // Money: whole dollars, no thousands comma, like the forum reports.
  const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n || 0));
  const sTime = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
  const sDate = (iso) => { if (!iso) return ""; const d = new Date(iso); return `${p2(d.getUTCDate())}/${MON[d.getUTCMonth()]}/${d.getUTCFullYear()}`; };
  const sStamp = (iso) => (iso ? `${sDate(iso)} ${sTime(iso)}` : "");
  const ymdLabel = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ""); return m ? `${m[3]}/${MON[+m[2] - 1]}/${m[1]}` : ""; };
  const ticketNo = (n) => "#" + String(n).padStart(4, "0");
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
  function ago(iso) {
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }
  const ageMin = (iso) => (Date.now() - new Date(iso).getTime()) / 60000;
  const itemsText = (t) => t.items.map((i) => `${i.qty}× ${i.name}`).join(", ");
  // What the customer paid: the items (`total`) plus any tip.
  const paidTotal = (t) => (t.total || 0) + (t.tip || 0);
  const tipNum = (v) => { const n = parseInt(String(v || "").replace(/[^\d]/g, ""), 10); return Number.isFinite(n) ? n : 0; };
  const tipField = (scope, v, id) => `<label class="bl-field"><span>Tip <i>optional</i></span><span class="bl-money-in"><b>$</b><input${id ? ` id="${id}"` : ""} data-bl-in="${scope}.tip" value="${esc(v || "")}" inputmode="numeric" placeholder="0" maxlength="7" autocomplete="off"></span></label>`;
  const serverNowStamp = () => { const d = new Date(); return { date: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`, time: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }; };

  // ---------- state ----------
  const S = {
    board: null, boardErr: null, loading: false,
    sale: { cart: {}, customer: "", paid: true, notes: "", tip: "", last: null, busy: false },
    comp: null, // ticket being created or edited: { id, base, customer, notes, paid, cart, busy }
    period: "day", // dashboard money tiles
    sales: { period: "day", offset: 0, from: "", to: "", data: null, err: null, key: "" },
    exp: { period: "month", offset: 0, from: "", to: "", category: "", data: null, err: null, key: "", form: null, catEdit: false },
    hist: { status: "all", from: "", to: "", page: 0, data: null, err: null, key: "" },
    menuEdit: null, // id of the item open in the editor, or "new"
    busy: new Set(), // ticket ids with a request in flight
  };

  // ---------- data ----------
  async function loadBoard() {
    S.loading = true;
    const r = await hub().api(`${API}?action=board`, { cache: "no-store" });
    S.loading = false;
    if (r.ok) { S.board = r.body; S.boardErr = null; } else S.boardErr = r.body.error || "Couldn't load Blue Line Grill.";
  }
  const post = (action, payload) => hub().postJSON(`${API}?action=${action}`, payload);
  const menuById = (id) => (S.board ? S.board.menu.find((m) => m.id === id) : null);
  const activeMenu = () => (S.board ? S.board.menu.filter((m) => m.active) : []);
  // Featured items (the Chef's Special) always first, like the server sends them.
  const sortMenu = () => { if (S.board) S.board.menu.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.sortOrder - b.sortOrder || a.id - b.id); };
  const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z" fill="currentColor"/></svg>`;

  // Swap one ticket in the cached board after an action, without a full reload.
  function putTicket(t) {
    if (!S.board || !t) return;
    S.board.active = S.board.active.filter((x) => x.id !== t.id);
    if (COLUMNS.includes(t.status)) S.board.active.push(t), S.board.active.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    S.board.recent.tickets = [t, ...S.board.recent.tickets.filter((x) => x.id !== t.id)].slice(0, 8);
  }
  // Money totals and history change after most actions; refresh them quietly.
  let refreshTimer;
  function refreshSoon() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      S.sales.key = ""; S.hist.key = ""; S.exp.key = "";
      await loadBoard();
      if (onGrill()) safeRedraw();
    }, 400);
  }

  // ---------- routing ----------
  const onGrill = () => (location.hash || "").startsWith("#/grill");
  function parse(hash) {
    const parts = (hash || "").replace(/^#\/grill\/?/, "").split("/").filter(Boolean);
    const view = VIEWS.some((v) => v[0] === parts[0]) ? parts[0] : "";
    if (view === "tickets" && parts[1] === "new") return { view, sub: "new" };
    if (view === "tickets" && /^\d+$/.test(parts[1] || "") && parts[2] === "edit") return { view, sub: "edit", id: +parts[1] };
    return { view };
  }

  let fontsLoaded = false;
  function loadFonts() {
    // Anton (wordmark) and Montserrat (menu board) are the fonts of the owner's menu image; Courier Prime
    // is the receipt printer font. Only this tab loads them.
    if (fontsLoaded) return;
    fontsLoaded = true;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Anton&family=Courier+Prime:wght@400;700&family=Montserrat:ital,wght@0,400;0,600;1,400&display=swap";
    document.head.appendChild(l);
  }

  let pollTimer = null;
  async function render(hash, scrollTop) {
    loadFonts();
    const H = hub();
    H.searchInput.placeholder = "Search tickets by customer or number";
    if (!S.board && !S.boardErr) {
      H.setCrumbs([["Dashboard", "#/"], ["Blue Line Grill"]], "Blue Line Grill");
      H.app.innerHTML = `<p class="loading">Opening Blue Line Grill…</p>`;
      await loadBoard();
      if (!onGrill()) return;
    }
    // Typing in the top search from another grill page jumps to the history.
    const r = parse(location.hash);
    if (H.searchInput.value.trim() && !["tickets", "history"].includes(r.view)) { location.hash = "#/grill/history"; return; }
    draw();
    if (scrollTop) window.scrollTo(0, 0);
    // Keep the board in step with the other person's changes while it's open.
    clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      if (!onGrill() || document.hidden) return;
      await loadBoard();
      safeRedraw();
    }, 20000);
  }

  function leave() {
    clearInterval(pollTimer);
    pollTimer = null;
    const search = hub() && hub().searchInput;
    if (search) search.placeholder = "Search tools and checklist topics";
  }

  // Redraw unless the person is typing in a field on this page (never steal their cursor).
  function safeRedraw() {
    const a = document.activeElement;
    if (a && hub().app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
      // Live bits that don't hold inputs can still refresh.
      const tickets = $("#blBoard");
      if (tickets && !tickets.contains(a)) tickets.outerHTML = boardHtml();
      return;
    }
    draw();
  }

  // ---------- page frame ----------
  function draw() {
    const H = hub();
    const r = parse(location.hash);
    const title = (VIEWS.find((v) => v[0] === r.view) || VIEWS[0])[1];
    const crumbs = [["Dashboard", "#/"], ["Blue Line Grill", "#/grill"]];
    if (r.view) crumbs.push([r.sub === "new" ? "New ticket" : r.sub === "edit" ? "Edit ticket" : title, r.sub ? "#/grill/tickets" : null]);
    if (!r.view) crumbs[1] = ["Blue Line Grill"];
    H.setCrumbs(crumbs, r.view ? `${title} · Blue Line Grill` : "Blue Line Grill");

    if (S.boardErr || !S.board) {
      H.app.innerHTML = `<div class="bl-page">${brandHead(false)}<div class="notice err"><span>${esc(S.boardErr || "Couldn't load Blue Line Grill.")}</span><button class="btn sm" data-bl="retry">Try again</button></div></div>`;
      return;
    }
    let body;
    if (r.view === "tickets" && (r.sub === "new" || r.sub === "edit")) body = viewComposer(r);
    else if (r.view === "tickets") body = viewTickets();
    else if (r.view === "sale") body = viewSale();
    else if (r.view === "sales") body = viewSales();
    else if (r.view === "expenses") body = viewExpenses();
    else if (r.view === "history") body = viewHistory();
    else if (r.view === "menu") body = viewMenu();
    else body = viewDashboard();
    H.app.innerHTML = `<div class="bl-page">${brandHead(!r.view)}${tabs(r.view)}<div class="bl-body">${body}</div></div>`;
    afterDraw(r);
  }

  function brandHead(big) {
    return `<header class="bl-brand${big ? " big" : ""}">
      <div class="bl-brand-text">
        <div class="bl-eyebrow">${gi("truck")}Off duty · Taco Van <span class="bl-plate">HED660</span></div>
        <div class="bl-wordmark">BLUE LINE <span>GRILL</span></div>
        ${big ? `<p>Proudly serving those who serve.</p>` : ""}
      </div>
      <div class="bl-brand-actions">
        <a class="bl-big-btn sale" href="#/grill/sale">${gi("bolt")}<span><b>Quick Sale</b><small>Walk-up, no ticket</small></span></a>
        <a class="bl-big-btn" href="#/grill/tickets/new">${gi("plus")}<span><b>New Ticket</b><small>Take an order</small></span></a>
      </div>
      <div class="bl-stripe" aria-hidden="true"></div>
    </header>`;
  }

  function tabs(view) {
    const n = S.board ? S.board.active.length : 0;
    return `<nav class="cb-tabs bl-tabs">${VIEWS.map(([k, l, ic]) => `<a class="cb-tab${view === k ? " on" : ""}" href="#/grill${k ? "/" + k : ""}">${gi(ic)}<span>${l}</span>${k === "tickets" && n ? `<em>${n}</em>` : ""}</a>`).join("")}</nav>`;
  }

  // Loads the data a view needs (sales, expenses, history) when its query changed.
  function afterDraw(r) {
    if (r.view === "sales") ensure(S.sales, salesUrl(), "sales");
    if (r.view === "expenses") ensure(S.exp, expUrl(), "expenses");
    if (r.view === "history") ensure(S.hist, histUrl(), "history");
    if (r.view === "tickets" && r.sub) { const f = $("#blCustomer"); if (f && !f.value) f.focus(); }
  }
  async function ensure(st, url, view) {
    if (st.key === url) return;
    st.key = url; st.err = null;
    const r = await hub().api(url, { cache: "no-store" });
    if (st.key !== url) return;
    if (r.ok) st.data = r.body; else st.err = r.body.error || "Couldn't load that.";
    if (parse(location.hash).view === view) safeRedraw();
  }

  // ---------- shared bits ----------
  function thumb(m, cls = "") {
    if (m && m.image) return `<span class="bl-thumb ${cls}"><img src="${esc(m.image)}" alt="" loading="lazy" data-bl-img></span>`;
    return `<span class="bl-thumb ${cls} ico">${gi(m && m.category === "drink" ? "cup" : "plate")}</span>`;
  }
  const statusPill = (s) => `<span class="bl-st st-${s}">${esc(STATUS[s] ? STATUS[s].label : s)}</span>`;
  const paidPill = (t) => (t.paid ? `<span class="bl-paid yes">${icon("check")}Paid</span>` : `<span class="bl-paid no">Unpaid</span>`);
  const kpi = (label, value, sub, tone) => `<div class="bl-kpi${tone ? " " + tone : ""}"><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
  const seg = (items, cur, attr) => `<div class="seg">${items.map(([k, l]) => `<button type="button" class="seg-btn${cur === k ? " on" : ""}" ${attr}="${k}">${esc(l)}</button>`).join("")}</div>`;

  // ---------- dashboard ----------
  function viewDashboard() {
    const b = S.board;
    const sum = b.summary[S.period];
    const label = PERIODS.find((p) => p[0] === S.period)[1];
    const counts = COLUMNS.map((s) => b.active.filter((t) => t.status === s).length);
    const top = b.top.month || b.top.all;
    const topWhen = b.top.month ? "this month" : "all time";

    const activity = [
      ...b.recent.tickets.map((t) => ({ at: t.updatedAt, html: `<a class="bl-act" href="${COLUMNS.includes(t.status) ? "#/grill/tickets" : "#/grill/history"}">
          <span class="bl-act-ico ${t.walkup ? "sale" : "tk"}">${gi(t.walkup ? "bolt" : "ticket")}</span>
          <span class="bl-act-main"><b>${t.walkup ? "Quick sale" : `${esc(ticketNo(t.number))} ${esc(t.customer)}`}</b><small>${esc(itemsText(t))}</small></span>
          <span class="bl-act-side"><b>${money(paidTotal(t))}</b>${statusPill(t.status)}</span>
          <span class="bl-act-when">${esc(sTime(t.updatedAt))}</span></a>` })),
      ...b.recent.expenses.map((e) => ({ at: e.createdAt, html: `<a class="bl-act" href="#/grill/expenses">
          <span class="bl-act-ico exp">${gi("wallet")}</span>
          <span class="bl-act-main"><b>${esc(e.category)}</b><small>${esc([e.description, e.vendor].filter(Boolean).join(" · ") || "Expense")}</small></span>
          <span class="bl-act-side"><b class="neg">-${money(e.amount)}</b></span>
          <span class="bl-act-when">${esc(sTime(e.createdAt))}</span></a>` })),
    ].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 10);

    return `
      <section class="panel bl-panel">
        <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${gi("cash")}</span>Money · ${esc(label)}</div>
          ${seg(SHORT_PERIODS, S.period, "data-bl-period")}</div>
        <div class="bl-kpis">
          ${kpi("Revenue", money(sum.revenue), `${plural(sum.orders, "order")} · ${plural(sum.units, "item")} sold${sum.tips ? ` · ${money(sum.tips)} in tips` : ""}`)}
          ${kpi("Expenses", money(sum.expenses), "")}
          ${kpi("Profit", money(sum.profit), sum.revenue ? `${Math.round((sum.profit / sum.revenue) * 100)}% of revenue` : "", sum.profit < 0 ? "bad" : sum.profit > 0 ? "good" : "")}
        </div>
        <p class="bl-note">Days run 4 AM to 4 AM Eastern, so one evening of selling counts as one day.</p>
      </section>
      <div class="bl-dash-grid">
        <section class="panel bl-panel">
          <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${gi("ticket")}</span>Active tickets</div><a class="panel-link" href="#/grill/tickets">Open the board</a></div>
          <div class="bl-mini-cols">${COLUMNS.map((s, i) => `<a href="#/grill/tickets" class="bl-mini-col st-${s}"><b>${counts[i]}</b><span>${STATUS[s].label}</span></a>`).join("")}</div>
          ${b.owed.n ? `<div class="bl-owed">${icon("alert")}<span><b>${money(b.owed.total)}</b> owed on ${plural(b.owed.n, "completed ticket")} marked unpaid.</span><a href="#/grill/history" class="panel-link">See them</a></div>` : ""}
        </section>
        <section class="panel bl-panel">
          <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${icon("trophy")}</span>Top seller</div><a class="panel-link" href="#/grill/sales">Sales</a></div>
          ${top ? `<div class="bl-top">${thumb(menuById(top.id) || { category: top.category }, "lg")}<div><b>${esc(top.name)}</b><span>${plural(top.units, "sold", "sold")} ${topWhen} · ${money(top.revenue)}</span></div></div>`
            : `<p class="cb-empty-line">No sales yet. Your first Quick Sale or completed ticket will show here.</p>`}
        </section>
      </div>
      <section class="panel bl-panel">
        <div class="panel-title"><span class="panel-ico">${icon("clock")}</span>Recent activity <small class="bl-tz">server time</small></div>
        ${activity.length ? `<div class="bl-acts">${activity.map((a) => a.html).join("")}</div>` : `<p class="cb-empty-line">Nothing yet. Tickets, sales and expenses show up here as you go.</p>`}
      </section>`;
  }

  // ---------- ticket board ----------
  function viewTickets() {
    return `<div class="bl-bar"><div class="bl-bar-text">Tick each item off as it's made or handed over. Completing a ticket counts its items as sold.</div>
      <a class="btn primary cb-btn" href="#/grill/tickets/new">${icon("plus")}New ticket</a></div>${boardHtml()}`;
  }

  function boardHtml() {
    const q = hub().searchInput.value.trim().toLowerCase().replace(/^#0*/, "");
    const list = S.board.active.filter((t) => !q || t.customer.toLowerCase().includes(q) || String(t.number) === q);
    return `<div class="bl-board" id="blBoard">${COLUMNS.map((s) => {
      const col = list.filter((t) => t.status === s);
      return `<section class="bl-col st-${s}"><header><span class="bl-col-dot"></span>${STATUS[s].label}<em>${col.length}</em></header>
        ${col.length ? col.map(ticketCard).join("") : `<div class="bl-col-empty">${q ? "No matches" : s === "open" ? "No new orders" : "Nothing here"}</div>`}</section>`;
    }).join("")}</div>`;
  }

  function ticketCard(t) {
    const st = STATUS[t.status];
    const busy = S.busy.has(t.id);
    const done = t.items.reduce((a, i) => a + i.fulfilled, 0), all = t.items.reduce((a, i) => a + i.qty, 0);
    const mins = ageMin(t.createdAt);
    const ageTone = mins >= 30 ? "bad" : mins >= 15 ? "warn" : "";
    return `<article class="bl-ticket${busy ? " busy" : ""}" data-ticket="${t.id}">
      <header class="bl-tk-head">
        <span class="bl-tk-no">${esc(ticketNo(t.number))}</span>
        <b class="bl-tk-cust">${esc(t.customer)}</b>
        <span class="bl-tk-age ${ageTone}" title="Created ${esc(sStamp(t.createdAt))} server time">${icon("clock")}${esc(sTime(t.createdAt))} · ${esc(ago(t.createdAt))}</span>
      </header>
      <ul class="bl-tk-items">${t.items.map((i) => {
        const full = i.fulfilled >= i.qty;
        return `<li class="${full ? "done" : ""}">
          <button type="button" class="bl-check${full ? " on" : ""}" data-bl="fulfill" data-item="${i.id}" data-n="${full ? 0 : i.qty}" title="${full ? "Untick" : "Mark all made / handed over"}" ${busy ? "disabled" : ""}>${icon("check")}</button>
          <span class="bl-tk-qty">${i.qty}×</span><span class="bl-tk-name">${esc(i.name)}</span>
          ${i.qty > 1 ? `<button type="button" class="bl-count${full ? " full" : ""}" data-bl="fulfill" data-item="${i.id}" data-n="${full ? 0 : i.fulfilled + 1}" title="Hand over one more" ${busy ? "disabled" : ""}>${i.fulfilled}/${i.qty}</button>` : ""}
          <span class="bl-tk-price">${money(i.price * i.qty)}</span></li>`;
      }).join("")}</ul>
      ${t.notes ? `<div class="bl-tk-notes">${esc(t.notes)}</div>` : ""}
      <div class="bl-tk-total"><span>${done}/${all} handed over</span>${paidPill(t)}<b>${money(paidTotal(t))}${t.tip ? `<small>incl. ${money(t.tip)} tip</small>` : ""}</b></div>
      <footer class="bl-tk-actions">
        ${st.prev ? `<button type="button" class="cb-icon-btn" data-bl="status" data-s="${st.prev}" title="Back to ${STATUS[st.prev].label}" ${busy ? "disabled" : ""}>${icon("chevL")}</button>` : ""}
        <button type="button" class="btn sm primary bl-advance" data-bl="status" data-s="${st.next}" ${busy ? "disabled" : ""}>${st.next === "completed" ? icon("check") : icon("arrow")}${esc(st.nextLabel)}</button>
        <button type="button" class="btn sm${t.paid ? "" : " bl-pay"}" data-bl="paid" data-v="${t.paid ? 0 : 1}" ${busy ? "disabled" : ""}>${t.paid ? "Mark unpaid" : "Mark paid"}</button>
        ${t.paid ? `<button type="button" class="cb-icon-btn bl-rcpt" data-bl="receipt" title="Download the receipt (PNG)">${gi("receipt")}</button>` : ""}
        <a class="cb-icon-btn" href="#/grill/tickets/${t.id}/edit" title="Edit ticket">${icon("pencil")}</a>
        <button type="button" class="cb-icon-btn bl-x" data-bl="cancel" title="Cancel ticket" ${busy ? "disabled" : ""}>${icon("x")}</button>
      </footer>
    </article>`;
  }

  // ---------- order builder (new ticket, edit ticket, quick sale) ----------
  // cart: { [menuItemId]: qty }. For an edited ticket, lines already on it keep their price.
  function tilesHtml(kind) {
    const items = activeMenu();
    if (!items.length) return `<div class="notice warn"><span>No items are switched on. Add or switch on items on the <a href="#/grill/menu">Menu</a> page.</span></div>`;
    const specials = items.filter((m) => m.featured);
    const special = specials.length ? `<div class="bl-tiles-special">${specials.map((m) => `
        <button type="button" class="bl-tile bl-special-tile" data-bl="add" data-kind="${kind}" data-id="${m.id}">
          <span class="bl-sp-ribbon">${STAR}Chef's Special</span>
          ${thumb(m)}
          <span class="bl-sp-body"><span class="bl-tile-name">${esc(m.name)}</span>${m.description ? `<small>${esc(m.description)}</small>` : ""}</span>
          <span class="bl-tile-price">${money(m.price)}</span>
          <span class="bl-tile-qty" data-qty-for="${m.id}"></span>
        </button>`).join("")}</div>` : "";
    const group = (cat, title) => {
      const list = items.filter((m) => m.category === cat && !m.featured);
      return list.length ? `<div class="bl-tiles-label">${title}</div><div class="bl-tiles">${list.map((m) => `
        <button type="button" class="bl-tile" data-bl="add" data-kind="${kind}" data-id="${m.id}">
          ${thumb(m)}<span class="bl-tile-name">${esc(m.name)}</span><span class="bl-tile-price">${money(m.price)}</span>
          <span class="bl-tile-qty" data-qty-for="${m.id}"></span>
        </button>`).join("")}</div>` : "";
    };
    return special + group("food", "Food") + group("drink", "Drinks");
  }

  function cartLines(cart, priceOf) {
    return Object.keys(cart).map(Number).filter((id) => cart[id] > 0).map((id) => {
      const m = menuById(id) || {};
      const known = priceOf && priceOf(id);
      return { id, name: known ? known.name : m.name || "Item", price: known ? known.price : m.price || 0, qty: cart[id], m };
    });
  }

  function cartHtml(kind, cart, priceOf, tipRaw) {
    const lines = cartLines(cart, priceOf);
    const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const tip = tipNum(tipRaw);
    const units = lines.reduce((s, l) => s + l.qty, 0);
    return `<div class="bl-cart-lines">${lines.length ? lines.map((l) => `
        <div class="bl-cart-line">
          <span class="bl-cl-name">${esc(l.name)}<small>${money(l.price)} each</small></span>
          <span class="bl-stepper">
            <button type="button" data-bl="dec" data-kind="${kind}" data-id="${l.id}" title="One less">${gi("minus")}</button>
            <b>${l.qty}</b>
            <button type="button" data-bl="add" data-kind="${kind}" data-id="${l.id}" title="One more">${icon("plus")}</button>
          </span>
          <span class="bl-cl-sum">${money(l.price * l.qty)}</span>
        </div>`).join("") : `<div class="bl-cart-empty">Tap items on the left to add them.</div>`}</div>
      ${tip ? `<div class="bl-cart-sub"><span>Items</span><b>${money(total)}</b></div><div class="bl-cart-sub"><span>Tip</span><b>${money(tip)}</b></div>` : ""}
      <div class="bl-cart-total"><span>${plural(units, "item")}${tip ? " + tip" : ""}</span><b>${money(total + tip)}</b></div>`;
  }

  function syncTileBadges(cart) {
    document.querySelectorAll("[data-qty-for]").forEach((el) => {
      const n = cart[el.dataset.qtyFor] || 0;
      el.textContent = n ? `×${n}` : "";
      el.closest(".bl-tile").classList.toggle("in", n > 0);
    });
  }

  function refreshCart(kind) {
    const st = kind === "sale" ? S.sale : S.comp;
    if (!st) return;
    const box = $("#blCart");
    if (box) box.innerHTML = cartHtml(kind, st.cart, kind === "comp" ? compPriceOf : null, st.tip);
    syncTileBadges(st.cart);
    const go = $(`[data-bl="${kind === "sale" ? "sale-go" : "comp-go"}"]`);
    if (go) go.disabled = !cartLines(st.cart).length || st.busy;
  }

  // ---------- quick sale ----------
  function viewSale() {
    const s = S.sale;
    const last = s.last;
    return `<div class="bl-order">
      <section class="panel bl-panel bl-order-items">
        <div class="panel-title"><span class="panel-ico">${gi("bolt")}</span>Quick sale</div>
        <p class="bl-hint">For walk-up sales at the window. Tap an item once per unit. It's saved straight to sales, no ticket to manage.</p>
        ${tilesHtml("sale")}
      </section>
      <aside class="panel bl-panel bl-cart">
        <div class="panel-title"><span class="panel-ico">${gi("cash")}</span>Sale</div>
        <div id="blCart">${cartHtml("sale", s.cart, null, s.tip)}</div>
        <div class="bl-form">
          <label class="bl-field"><span>Customer <i>optional</i></span><input id="blSaleCustomer" data-bl-in="sale.customer" value="${esc(s.customer)}" placeholder="Walk-up" maxlength="60" autocomplete="off"></label>
          ${tipField("sale", s.tip, "blSaleTip")}
          <label class="bl-toggle"><input type="checkbox" data-bl-in="sale.paid" ${s.paid ? "checked" : ""}><span></span>Paid</label>
        </div>
        <button type="button" class="bl-go" data-bl="sale-go" ${cartLines(s.cart).length && !s.busy ? "" : "disabled"}>${icon("check")}Complete sale</button>
        ${cartLines(s.cart).length ? `<button type="button" class="bl-clear" data-bl="sale-clear">Clear</button>` : ""}
        ${last ? `<div class="bl-last"><span>Saved ${esc(ticketNo(last.number))} · ${esc(itemsText(last))} · <b>${money(paidTotal(last))}</b>${last.tip ? ` (incl. ${money(last.tip)} tip)` : ""}</span>${last.paid ? `<button type="button" class="btn sm" data-bl="receipt" data-last="1">${gi("receipt")}Receipt</button>` : ""}<button type="button" class="btn sm" data-bl="sale-undo">${gi("undo")}Undo</button></div>` : ""}
      </aside>
    </div>`;
  }

  // ---------- new / edit ticket ----------
  function compPriceOf(id) {
    const t = S.comp && S.comp.ticket;
    const line = t && t.items.find((i) => i.menuItemId === id);
    return line ? { name: line.name, price: line.price } : null;
  }

  function viewComposer(r) {
    if (r.sub === "edit") {
      const t = S.board.active.find((x) => x.id === r.id) || (S.comp && S.comp.id === r.id && S.comp.ticket);
      if (!S.comp || S.comp.id !== r.id) {
        if (!t) return `<div class="notice err"><span>That ticket isn't on the board anymore. It may have been completed or cancelled. Find it in History to edit it there.</span><a class="btn sm" href="#/grill/history">History</a></div>`;
        S.comp = compFrom(t);
      }
    } else if (!S.comp || S.comp.id) {
      S.comp = { id: null, base: null, customer: "", notes: "", tip: "", paid: false, cart: {}, busy: false, ticket: null };
    }
    const c = S.comp;
    const editing = !!c.id;
    // Items switched off on the menu but already on this ticket can stay on it.
    const offItems = editing ? c.ticket.items.filter((i) => i.menuItemId && !(menuById(i.menuItemId) || {}).active) : [];
    return `<div class="bl-order">
      <section class="panel bl-panel bl-order-items">
        <div class="panel-title"><span class="panel-ico">${icon("ticket")}</span>${editing ? `Edit ticket ${esc(ticketNo(c.ticket.number))}` : "New ticket"}</div>
        ${tilesHtml("comp")}
        ${offItems.length ? `<p class="bl-hint">${esc(offItems.map((i) => i.name).join(", "))} ${offItems.length === 1 ? "is" : "are"} switched off on the menu but stay${offItems.length === 1 ? "s" : ""} on this ticket. Use the steppers on the right to change ${offItems.length === 1 ? "it" : "them"}.</p>` : ""}
      </section>
      <aside class="panel bl-panel bl-cart">
        <div class="bl-form">
          <label class="bl-field"><span>Customer name</span><input id="blCustomer" data-bl-in="comp.customer" value="${esc(c.customer)}" placeholder="John Doe" maxlength="60" autocomplete="off"></label>
        </div>
        <div id="blCart">${cartHtml("comp", c.cart, compPriceOf, c.tip)}</div>
        <div class="bl-form">
          <label class="bl-field"><span>Notes <i>optional</i></span><textarea data-bl-in="comp.notes" rows="2" maxlength="500" placeholder="No onions, deliver to Pillbox, pickup at 18:00">${esc(c.notes)}</textarea></label>
          ${tipField("comp", c.tip, "blCompTip")}
          <label class="bl-toggle"><input type="checkbox" data-bl-in="comp.paid" ${c.paid ? "checked" : ""}><span></span>Paid already</label>
        </div>
        <button type="button" class="bl-go" data-bl="comp-go" ${cartLines(c.cart).length && !c.busy ? "" : "disabled"}>${icon("check")}${editing ? "Save changes" : "Create ticket"}</button>
        <a class="bl-clear" href="#/grill/tickets" data-bl="comp-cancel">${editing ? "Discard changes" : "Back to the board"}</a>
        ${editing && c.ticket.status === "completed" ? `<p class="bl-hint">This ticket is completed, so changes here also change your sales.</p>` : ""}
      </aside>
    </div>`;
  }

  function compFrom(t) {
    const cart = {};
    t.items.forEach((i) => { if (i.menuItemId) cart[i.menuItemId] = (cart[i.menuItemId] || 0) + i.qty; });
    return { id: t.id, base: t.version, customer: t.customer, notes: t.notes, tip: t.tip ? String(t.tip) : "", paid: t.paid, cart, busy: false, ticket: t };
  }

  // ---------- sales ----------
  function periodControls(st, attr) {
    const custom = st.period === "custom";
    const canPrev = !custom && st.period !== "all";
    return `<div class="bl-filters">
      ${seg([...SHORT_PERIODS, ["custom", "Custom"]], st.period, `data-${attr}-period`)}
      ${canPrev ? `<span class="bl-pager"><button type="button" class="cb-icon-btn" data-${attr}-step="-1" title="Earlier">${icon("chevL")}</button><button type="button" class="cb-icon-btn" data-${attr}-step="1" title="Later" ${st.offset >= 0 ? "disabled" : ""}>${icon("chevR")}</button></span>` : ""}
      ${custom ? `<span class="bl-range"><input type="date" data-${attr}-from value="${esc(st.from)}"><span>to</span><input type="date" data-${attr}-to value="${esc(st.to)}"></span>` : ""}
    </div>`;
  }

  const salesUrl = () => { const s = S.sales; return `${API}?action=sales&period=${s.period}&offset=${s.offset}${s.period === "custom" ? `&from=${s.from}&to=${s.to}` : ""}`; };

  function viewSales() {
    const st = S.sales;
    const d = st.key === salesUrl() ? st.data : null;
    const head = `<section class="panel bl-panel"><div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${gi("chart")}</span>Sales${d ? ` · ${esc(d.range.label)}` : ""}</div>${d ? `<span class="bl-range-label">${esc(d.range.range)}</span>` : ""}</div>
      ${periodControls(st, "bls")}`;
    if (st.err) return head + `<div class="notice err"><span>${esc(st.err)}</span></div></section>`;
    if (!d) return head + `<p class="loading">Adding it up…</p></section>`;
    const t = d.totals;
    const maxU = Math.max(1, ...d.items.map((i) => i.units));
    const itemRev = d.items.reduce((a, i) => a + i.revenue, 0); // tips aren't part of any item
    return head + `
      <div class="bl-kpis four">
        ${kpi("Revenue", money(t.revenue), t.tips ? `incl. ${money(t.tips)} in tips` : "")}
        ${kpi("Items sold", String(t.units), "")}
        ${kpi("Orders", String(t.orders), "")}
        ${kpi("Average order", money(t.orders ? t.revenue / t.orders : 0), "")}
      </div></section>
      <div class="bl-sales-grid">
        <section class="panel bl-panel">
          <div class="panel-title"><span class="panel-ico">${gi("menu")}</span>Sold per item</div>
          ${d.items.length ? `<table class="bl-table bl-items-table"><thead><tr><th>Item</th><th class="bar-col">Units sold</th><th class="num">Units</th><th class="num">Revenue</th><th class="num">Share</th></tr></thead><tbody>
            ${d.items.map((i) => `<tr><td><span class="bl-item-cell">${thumb(menuById(i.id) || { category: i.category }, "sm")}${esc(i.name)}</span></td>
              <td class="bar-col"><span class="bl-hbar" title="${esc(i.name)}: ${i.units} sold, ${money(i.revenue)}"><i style="width:${Math.max(2, (i.units / maxU) * 100)}%"></i></span></td>
              <td class="num">${i.units}</td><td class="num">${money(i.revenue)}</td><td class="num muted">${itemRev ? Math.round((i.revenue / itemRev) * 100) : 0}%</td></tr>`).join("")}
            </tbody><tfoot>${t.tips ? `<tr class="sub"><td>Items</td><td class="bar-col"></td><td class="num">${t.units}</td><td class="num">${money(itemRev)}</td><td class="num"></td></tr>
              <tr class="sub"><td>Tips</td><td class="bar-col"></td><td class="num"></td><td class="num">${money(t.tips)}</td><td class="num"></td></tr>` : ""}
              <tr><td>Total</td><td class="bar-col"></td><td class="num">${t.units}</td><td class="num">${money(t.revenue)}</td><td class="num"></td></tr></tfoot></table>`
            : `<p class="cb-empty-line">No sales in this period.</p>`}
        </section>
        <section class="panel bl-panel">
          <div class="panel-title"><span class="panel-ico">${gi("chart")}</span>Revenue over time <small class="bl-tz">${d.unit === "hour" ? "by hour, server time" : d.unit === "day" ? "by day (4 AM Eastern)" : "by month"}</small></div>
          ${revenueChart(d)}
        </section>
      </div>`;
  }

  // One series, one color: vertical bars with a hover tooltip per bar. Empty buckets are drawn as gaps.
  function revenueChart(d) {
    const buckets = [];
    const byKey = new Map(d.series.map((x) => [x.k, x]));
    if (d.unit === "hour") {
      const start = new Date(d.range.start);
      for (let h = 0; h < 24; h++) {
        const t = new Date(start.getTime() + h * 3600e3);
        const k = t.toISOString().slice(0, 13);
        buckets.push({ k, label: `${p2(t.getUTCHours())}:00`, tick: h % 3 === 0 ? p2(t.getUTCHours()) : "" });
      }
    } else if (d.unit === "day") {
      const a = new Date((d.range.from || d.series[0]?.k || "") + "T00:00:00Z");
      const endT = Math.min(new Date(d.range.end).getTime() - 1, Date.now());
      const b = d.range.to ? new Date(d.range.to + "T00:00:00Z") : new Date(new Date(endT).toISOString().slice(0, 10) + "T00:00:00Z");
      if (!Number.isNaN(a.getTime())) {
        const n = Math.min(70, Math.round((b - a) / 86400e3) + 1);
        for (let i = 0; i < n; i++) {
          const t = new Date(a.getTime() + i * 86400e3);
          const k = t.toISOString().slice(0, 10);
          buckets.push({ k, label: ymdLabel(k), tick: n <= 8 || i % Math.ceil(n / 7) === 0 ? `${p2(t.getUTCDate())} ${MON[t.getUTCMonth()]}` : "" });
        }
      }
    } else {
      d.series.forEach((x) => { const [y, m] = x.k.split("-"); buckets.push({ k: x.k, label: `${MON[+m - 1]} ${y}`, tick: `${MON[+m - 1]} ${y.slice(2)}` }); });
    }
    if (!d.series.length || !buckets.length) return `<p class="cb-empty-line">No sales in this period.</p>`;
    const max = Math.max(1, ...d.series.map((x) => x.revenue));
    const best = d.series.reduce((a, x) => (x.revenue > a.revenue ? x : a), d.series[0]);
    return `<div class="bl-vchart" role="img" aria-label="Revenue over time, highest ${money(best.revenue)}">
        <div class="bl-vchart-max">${money(max)}</div>
        <div class="bl-vbars">${buckets.map((bk) => {
          const v = byKey.get(bk.k);
          const h = v ? Math.max(2, (v.revenue / max) * 100) : 0;
          return `<div class="bl-vcol" tabindex="0"><span class="bl-vbar" style="height:${h}%"></span>
            <span class="bl-tip"><b>${esc(bk.label)}</b>${v ? `${money(v.revenue)} · ${plural(v.orders, "order")}` : "No sales"}</span>
            <span class="bl-vtick">${esc(bk.tick)}</span></div>`;
        }).join("")}</div>
      </div>
      <p class="bl-note">Best ${d.unit}: <b>${esc((buckets.find((b) => b.k === best.k) || {}).label || best.k)}</b> with ${money(best.revenue)}.</p>`;
  }

  // ---------- expenses ----------
  const expUrl = () => { const s = S.exp; return `${API}?action=expenses&period=${s.period}&offset=${s.offset}${s.period === "custom" ? `&from=${s.from}&to=${s.to}` : ""}&category=${encodeURIComponent(s.category)}`; };

  function newExpenseForm() {
    const n = serverNowStamp();
    return { id: null, date: n.date, time: n.time, amount: "", category: (S.board.categories || [])[0] || "", description: "", vendor: "" };
  }

  function viewExpenses() {
    const st = S.exp;
    if (!st.form) st.form = newExpenseForm();
    const f = st.form;
    const cats = S.board.categories || [];
    const d = st.key === expUrl() ? st.data : null;
    const maxC = d ? Math.max(1, ...d.byCategory.map((c) => c.total)) : 1;
    const form = `<section class="panel bl-panel bl-exp-form">
        <div class="panel-title"><span class="panel-ico">${f.id ? icon("pencil") : icon("plus")}</span>${f.id ? "Edit expense" : "Add an expense"}</div>
        <form class="bl-form" data-bl-form="expense">
          <div class="bl-field-row">
            <label class="bl-field"><span>Date <i>server</i></span><input type="date" data-bl-in="exp.date" value="${esc(f.date)}" required></label>
            <label class="bl-field sm"><span>Time</span><input data-bl-in="exp.time" value="${esc(f.time)}" placeholder="HH:MM" maxlength="5" inputmode="numeric" autocomplete="off" title="24 hour server time"></label>
          </div>
          <label class="bl-field"><span>Amount</span><span class="bl-money-in"><b>$</b><input data-bl-in="exp.amount" value="${esc(f.amount)}" inputmode="numeric" placeholder="1500" autocomplete="off" required></span></label>
          <label class="bl-field"><span>Category</span><select data-bl-in="exp.category">${[...new Set([...cats, f.category].filter(Boolean))].map((c) => `<option${c === f.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
          <label class="bl-field"><span>Description</span><input data-bl-in="exp.description" value="${esc(f.description)}" maxlength="200" placeholder="20 burger patties and buns" autocomplete="off"></label>
          <label class="bl-field"><span>Vendor <i>optional</i></span><input data-bl-in="exp.vendor" value="${esc(f.vendor)}" maxlength="80" placeholder="24/7 Supermarket" autocomplete="off"></label>
          <div class="bl-form-actions"><button class="btn primary cb-btn" type="submit">${icon("check")}${f.id ? "Save changes" : "Add expense"}</button>
            ${f.id ? `<button type="button" class="btn" data-bl="exp-new">Cancel</button>` : ""}</div>
        </form>
        <details class="bl-cats"${st.catEdit ? " open" : ""}><summary>Edit categories</summary>
          <form data-bl-form="categories"><textarea rows="6" name="cats">${esc(cats.join("\n"))}</textarea><small>One per line. Old expenses keep their category.</small>
          <button class="btn sm" type="submit">Save categories</button></form></details>
      </section>`;
    let list;
    if (st.err) list = `<div class="notice err"><span>${esc(st.err)}</span></div>`;
    else if (!d) list = `<p class="loading">Loading expenses…</p>`;
    else list = `
      ${d.byCategory.length ? `<div class="bl-catbars">${d.byCategory.map((c) => `<button type="button" class="bl-catbar${st.category === c.category ? " on" : ""}" data-bl="exp-cat" data-c="${esc(c.category)}" title="Show only ${esc(c.category)}">
          <span class="bl-catbar-name">${esc(c.category)}<small>${plural(c.n, "expense")}</small></span><span class="bl-hbar"><i style="width:${Math.max(2, (c.total / maxC) * 100)}%"></i></span><b>${money(c.total)}</b></button>`).join("")}</div>` : ""}
      ${d.expenses.length ? `<table class="bl-table"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th class="num">Amount</th><th></th></tr></thead><tbody>
        ${d.expenses.map((e) => `<tr class="${f.id === e.id ? "editing" : ""}"><td class="nowrap">${esc(sDate(e.spentAt))} <span class="muted">${esc(sTime(e.spentAt))}</span></td><td>${esc(e.category)}</td>
          <td>${esc(e.description) || '<span class="muted">No description</span>'}${e.vendor ? `<small class="bl-sub">${esc(e.vendor)}</small>` : ""}</td>
          <td class="num">${money(e.amount)}</td>
          <td class="bl-row-actions"><button type="button" class="cb-icon-btn" data-bl="exp-edit" data-id="${e.id}" title="Edit">${icon("pencil")}</button><button type="button" class="cb-icon-btn bl-x" data-bl="exp-del" data-id="${e.id}" title="Delete">${icon("trash")}</button></td></tr>`).join("")}
        </tbody></table>` : `<p class="cb-empty-line">No expenses${st.category ? ` in ${esc(st.category)}` : ""} for this period.</p>`}`;
    return `<div class="bl-exp-grid">${form}
      <section class="panel bl-panel">
        <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${gi("wallet")}</span>Expenses${d ? ` · ${esc(d.range.label)}` : ""}</div>${d ? `<span class="bl-range-label">${esc(d.range.range)}</span>` : ""}</div>
        ${periodControls(st, "ble")}
        <div class="bl-filters"><select class="mini-select" data-bl-expcat><option value="">All categories</option>${cats.map((c) => `<option${c === st.category ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
          ${d ? `<span class="bl-exp-total">Total <b>${money(d.total)}</b></span>` : ""}</div>
        ${list}
      </section></div>`;
  }

  // ---------- history ----------
  const histUrl = () => { const h = S.hist; const q = hub().searchInput.value.trim(); return `${API}?action=history&status=${h.status}&from=${h.from}&to=${h.to}&page=${h.page}&q=${encodeURIComponent(q)}`; };

  function viewHistory() {
    const h = S.hist;
    const d = h.key === histUrl() ? h.data : null;
    const q = hub().searchInput.value.trim();
    let body;
    if (h.err) body = `<div class="notice err"><span>${esc(h.err)}</span></div>`;
    else if (!d) body = `<p class="loading">Loading tickets…</p>`;
    else if (!d.tickets.length) body = `<p class="cb-empty-line">${q ? `No tickets for "${esc(q)}".` : "No completed or cancelled tickets here yet."}</p>`;
    else body = `<table class="bl-table bl-hist"><thead><tr><th>Ticket</th><th>Customer</th><th>Items</th><th class="num">Total</th><th>Status</th><th>When</th><th></th></tr></thead><tbody>
      ${d.tickets.map((t) => `<tr class="${t.status === "cancelled" ? "cancelled" : ""}">
        <td class="nowrap">${esc(ticketNo(t.number))}</td>
        <td><b>${esc(t.customer)}</b>${t.walkup ? `<small class="bl-sub">Quick sale</small>` : ""}</td>
        <td>${esc(itemsText(t))}${t.notes ? `<small class="bl-sub">${esc(t.notes)}</small>` : ""}</td>
        <td class="num">${S.hist.tipEdit === t.id ? `<form class="bl-tip-form" data-bl-form="tip" data-id="${t.id}"><span class="bl-money-in"><b>$</b><input name="tip" value="${t.tip || ""}" inputmode="numeric" placeholder="0" maxlength="7" autocomplete="off" aria-label="Tip"></span><button class="btn sm primary" type="submit">Save</button><button class="cb-icon-btn" type="button" data-bl="tip-cancel" title="Cancel">${icon("x")}</button></form>`
          : `${money(paidTotal(t))}${t.tip ? `<small class="bl-sub">incl. ${money(t.tip)} tip</small>` : ""}${t.status === "completed" ? `<button type="button" class="bl-tip-link" data-bl="tip-edit" data-ticket="${t.id}">${t.tip ? "Change tip" : "+ Add tip"}</button>` : ""}`}</td>
        <td><span class="bl-stack">${statusPill(t.status)}${t.status === "completed" ? paidPill(t) : ""}</span></td>
        <td class="nowrap">${esc(sDate(t.completedAt || t.updatedAt))}<small class="bl-sub">${esc(sTime(t.completedAt || t.updatedAt))}</small></td>
        <td class="bl-row-actions" data-ticket="${t.id}">
          ${t.status === "completed" && !t.paid ? `<button type="button" class="btn sm bl-pay" data-bl="paid" data-v="1">Mark paid</button>` : ""}
          ${t.paid && t.status !== "cancelled" ? `<button type="button" class="btn sm" data-bl="receipt" title="Download the receipt (PNG)">${gi("receipt")}Receipt</button>` : ""}
          <details class="cb-menu right"><summary class="cb-icon-btn" title="More">${icon("more")}</summary><div class="cb-menu-list">
            ${t.status === "completed" ? `<button type="button" data-bl="hist-edit">${icon("pencil")}Edit</button><button type="button" data-bl="paid" data-v="${t.paid ? 0 : 1}">${icon("check")}Mark ${t.paid ? "unpaid" : "paid"}</button>` : ""}
            <button type="button" data-bl="status" data-s="open">${icon("refresh")}Reopen on the board</button>
            <button type="button" class="danger" data-bl="delete">${icon("trash")}Delete for good</button>
          </div></details></td></tr>`).join("")}
      </tbody></table>
      <div class="bl-pages">${h.page > 0 ? `<button type="button" class="btn sm" data-bl="hist-page" data-d="-1">${icon("chevL")}Newer</button>` : ""}${d.more ? `<button type="button" class="btn sm" data-bl="hist-page" data-d="1">Older${icon("chevR")}</button>` : ""}</div>`;
    return `<section class="panel bl-panel">
      <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${icon("clock")}</span>Ticket history</div><span class="bl-range-label">Search by customer or ticket number in the top bar</span></div>
      <div class="bl-filters">
        ${seg([["all", "All"], ["completed", "Completed"], ["cancelled", "Cancelled"]], h.status, "data-blh-status")}
        <span class="bl-range"><input type="date" data-blh-from value="${esc(h.from)}" title="From (business day)"><span>to</span><input type="date" data-blh-to value="${esc(h.to)}" title="To (business day)">
        ${h.from || h.to ? `<button type="button" class="btn sm" data-bl="hist-clear-dates">Any date</button>` : ""}</span>
      </div>
      ${body}</section>`;
  }

  // ---------- menu ----------
  function viewMenu() {
    const menu = S.board.menu;
    const editing = S.menuEdit;
    const row = (m) => {
      if (editing === m.id) return menuForm(m);
      return `<div class="bl-menu-row${m.active ? "" : " off"}${m.featured ? " featured" : ""}">
        ${thumb(m)}
        <div class="bl-mr-main"><b>${esc(m.name)}${m.featured ? `<span class="bl-sp-badge">${STAR}Chef's Special</span>` : ""}</b><small>${m.category === "drink" ? "Drink" : "Food"}${m.description ? ` · ${esc(m.description)}` : ""}</small></div>
        <span class="bl-mr-price">${money(m.price)}</span>
        <button type="button" class="bl-switch${m.active ? " on" : ""}" data-bl="menu-toggle" data-id="${m.id}" title="${m.active ? "On the menu. Click to switch off." : "Switched off. Click to put it back on the menu."}"><i></i>${m.active ? "On" : "Off"}</button>
        <span class="bl-mr-actions">
          <button type="button" class="cb-icon-btn" data-bl="menu-move" data-id="${m.id}" data-d="-1" title="Move up">${icon("up")}</button>
          <button type="button" class="cb-icon-btn" data-bl="menu-move" data-id="${m.id}" data-d="1" title="Move down">${icon("down")}</button>
          <button type="button" class="cb-icon-btn" data-bl="menu-edit" data-id="${m.id}" title="Edit">${icon("pencil")}</button>
        </span></div>`;
    };
    return `<div class="bl-menu-grid">
      <section class="panel bl-panel">
        <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${gi("menu")}</span>Menu items</div>
          <button type="button" class="btn primary sm cb-btn" data-bl="menu-new">${icon("plus")}Add item</button></div>
        <p class="bl-hint">Price changes apply to new orders only. Old tickets and sales keep the price that was charged. Switch an item off to hide it from new orders without losing its sales.</p>
        ${editing === "new" ? menuForm({ id: null, name: "", category: "food", price: "", description: "", image: "", active: true }) : ""}
        <div class="bl-menu-list">${menu.length ? menu.map(row).join("") : `<p class="cb-empty-line">No items yet. Add your first one.</p>`}</div>
      </section>
      <section class="panel bl-panel bl-board-wrap">
        <div class="bl-panel-head"><div class="panel-title"><span class="panel-ico">${icon("image")}</span>Menu board</div><a class="panel-link" href="/grill/img/menu-board.webp" target="_blank" rel="noopener">Original image</a></div>
        <p class="bl-hint">Built live from the items switched on, so it's always up to date.</p>
        ${menuBoard()}
      </section></div>`;
  }

  function menuForm(m) {
    const custom = m.image && !BUILT_IN_IMAGES.some(([v]) => v === m.image);
    return `<form class="bl-menu-form" data-bl-form="menu" data-id="${m.id || ""}">
      <div class="bl-field-row">
        <label class="bl-field"><span>Name</span><input name="name" value="${esc(m.name)}" maxlength="40" required autocomplete="off"></label>
        <label class="bl-field sm"><span>Price</span><span class="bl-money-in"><b>$</b><input name="price" value="${esc(m.price)}" inputmode="numeric" required autocomplete="off"></span></label>
        <label class="bl-field sm"><span>Category</span><select name="category"><option value="food"${m.category === "food" ? " selected" : ""}>Food</option><option value="drink"${m.category === "drink" ? " selected" : ""}>Drink</option></select></label>
      </div>
      <label class="bl-field"><span>Description <i>optional, shown on the menu board</i></span><input name="description" value="${esc(m.description)}" maxlength="120" autocomplete="off"></label>
      <div class="bl-field-row">
        <label class="bl-field"><span>Picture</span><select name="imagePick">${BUILT_IN_IMAGES.map(([v, l]) => `<option value="${esc(v)}"${(custom ? "" : m.image) === v && !custom ? " selected" : ""}>${esc(l)}</option>`).join("")}<option value="custom"${custom ? " selected" : ""}>Link to an image…</option></select></label>
        <label class="bl-field"><span>Image link <i>https://, only for "Link to an image"</i></span><input name="imageUrl" value="${esc(custom ? m.image : "")}" placeholder="https://i.imgur.com/....png" autocomplete="off"></label>
      </div>
      <label class="bl-toggle"><input type="checkbox" name="active"${m.active ? " checked" : ""}><span></span>On the menu</label>
      <label class="bl-toggle"><input type="checkbox" name="featured"${m.featured ? " checked" : ""}><span></span>Chef's Special <i class="bl-toggle-hint">listed first and highlighted</i></label>
      <div class="bl-form-actions"><button class="btn primary sm cb-btn" type="submit">${icon("check")}${m.id ? "Save" : "Add item"}</button>
        <button type="button" class="btn sm" data-bl="menu-close">Cancel</button>
        ${m.id ? `<button type="button" class="btn sm danger-ghost" data-bl="menu-del" data-id="${m.id}">${icon("trash")}Delete</button>` : ""}</div>
    </form>`;
  }

  function menuBoard() {
    const on = activeMenu();
    const specials = on.filter((m) => m.featured);
    const food = on.filter((m) => m.category === "food" && !m.featured), drinks = on.filter((m) => m.category === "drink" && !m.featured);
    const spec = (m) => `<div class="bl-mb-special">
        <div class="bl-mb-sp-head"><i></i>${STAR}<span>CHEF'S SPECIAL</span>${STAR}<i></i></div>
        <div class="bl-mb-sp-body">${thumb(m, "xl")}<div><b>${esc(m.name)}</b>${m.description ? `<small>${esc(m.description)}</small>` : ""}</div>
          <span class="bl-mb-sp-price"><i>$</i>${m.price}</span></div>
      </div>`;
    const row = (m) => `<div class="bl-mb-item">${thumb(m)}<div><b>${esc(m.name)}</b>${m.description ? `<small>${esc(m.description)}</small>` : ""}</div><span class="bl-mb-price"><i>$</i>${m.price}</span></div>`;
    return `<div class="bl-mb">
      <div class="bl-mb-top">LOS SANTOS · EST. 2026</div>
      <div class="bl-mb-title">BLUE LINE</div>
      <div class="bl-mb-grill"><i></i><span>GRILL</span><i></i></div>
      <div class="bl-mb-tag">Proudly serving those who serve.</div>
      ${specials.map(spec).join("")}
      ${food.map(row).join("")}
      ${drinks.length ? `<div class="bl-mb-sec"><span>DRINKS</span><i></i></div><div class="bl-mb-drinks">${drinks.map(row).join("")}</div>` : ""}
      <div class="bl-mb-foot"><b>HOT FOOD · FAST RESPONSE</b><span>Ask about our daily specials</span></div>
    </div>`;
  }

  // ---------- receipts ----------
  // A paid ticket's receipt, drawn on a canvas like an 80mm thermal printer slip and saved as a PNG.
  // Everything on it comes from the ticket: the lines and prices charged, the total, who served,
  // and the payment time in server time. No customer name (owner's rule: a cash customer's name
  // isn't known in character) and no OOC text.
  const findTicket = (id) => (S.board && (S.board.active.find((t) => t.id === id) || S.board.recent.tickets.find((t) => t.id === id)))
    || (S.hist.data && S.hist.data.tickets.find((t) => t.id === id)) || (S.sale.last && S.sale.last.id === id ? S.sale.last : null);

  async function receiptFonts() {
    loadFonts();
    if (!document.fonts || !document.fonts.load) return;
    await Promise.race([
      Promise.all(['400 40px "Anton"', '400 15px "Courier Prime"', '700 15px "Courier Prime"'].map((f) => document.fonts.load(f))),
      new Promise((r) => setTimeout(r, 2500)), // never wait forever; the fallbacks still look like a receipt
    ]).catch(() => {});
  }

  function drawReceipt(t, ctx, W) {
    const M = 30; // paper margin
    const R = W - M; // right edge of the text
    const INK = "#1f1f22", FADED = "#55555c";
    const mono = (size, bold) => `${bold ? 700 : 400} ${size}px "Courier Prime", "Courier New", Courier, monospace`;
    let y = 34;
    const text = (str, x, align = "left", font = mono(15), color = INK) => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y); };
    const center = (str, font, color) => text(str, W / 2, "center", font, color);
    const fit = (str, max, font) => { ctx.font = font; if (ctx.measureText(str).width <= max) return str; while (str.length && ctx.measureText(str + "…").width > max) str = str.slice(0, -1); return str + "…"; };
    const wrap = (str, max, font) => {
      ctx.font = font;
      const out = []; let line = "";
      String(str).split(/\s+/).forEach((w) => { const tryL = line ? line + " " + w : w; if (ctx.measureText(tryL).width > max && line) { out.push(line); line = w; } else line = tryL; });
      if (line) out.push(line);
      return out;
    };
    const dash = (gap = 14) => { y += gap; ctx.strokeStyle = "#8a8a90"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(R, y); ctx.stroke(); ctx.setLineDash([]); y += gap + 8; };
    const row = (l, r, font = mono(15), color = INK) => { text(l, M, "left", font, color); text(r, R, "right", font, color); };

    // Header
    y += 26;
    center("BLUE LINE", '400 46px "Anton", Impact, "Arial Narrow", sans-serif');
    y += 30;
    ctx.font = '400 22px "Anton", Impact, sans-serif';
    const g = "G  R  I  L  L", gw = ctx.measureText(g).width;
    center(g, '400 22px "Anton", Impact, sans-serif');
    ctx.fillStyle = INK;
    ctx.fillRect(M + 18, y - 8, W / 2 - gw / 2 - M - 30, 2.5);
    ctx.fillRect(W / 2 + gw / 2 + 12, y - 8, W / 2 - gw / 2 - M - 30, 2.5);
    y += 22; center("PROUDLY SERVING THOSE WHO SERVE", mono(12.5), FADED);
    y += 26; center("Mobile Food Service", mono(14));
    y += 19; center("Los Santos, San Andreas", mono(14));
    dash();

    // Order details
    center(t.walkup ? "WALK-UP SALE" : "ORDER RECEIPT", mono(17, true));
    y += 28;
    const paidAt = t.paidAt || t.completedAt || t.updatedAt;
    row(`Order: ${ticketNo(t.number)}`, `Date: ${sDate(paidAt)}`);
    y += 21; row(`Server: ${fit(t.createdBy || "Staff", 150, mono(15))}`, `Time: ${sTime(paidAt)}`);
    dash();

    // Lines
    row("QTY  ITEM", "AMOUNT", mono(13, true), FADED);
    y += 24;
    t.items.forEach((i) => {
      text(String(i.qty).padEnd(3), M, "left", mono(15, true));
      text(fit(i.name.toUpperCase(), R - M - 140, mono(15)), M + 40, "left", mono(15));
      text(money(i.price * i.qty), R, "right", mono(15));
      if (i.qty > 1) { y += 18; text(`@ ${money(i.price)} each`, M + 40, "left", mono(13), FADED); }
      y += 24;
    });
    y -= 10;
    dash();
    const units = t.items.reduce((a, i) => a + i.qty, 0);
    row(`ITEMS: ${units}`, "");
    y += 22; row("SUBTOTAL", money(t.total));
    if (t.tip) { y += 22; row("TIP", money(t.tip)); }
    y += 34; row("TOTAL", money(paidTotal(t)), mono(24, true));
    y += 28;

    // Paid stamp
    ctx.save();
    ctx.translate(W / 2, y + 22);
    ctx.rotate(-0.06);
    ctx.strokeStyle = "rgba(31,31,34,0.85)"; ctx.lineWidth = 3;
    ctx.strokeRect(-92, -24, 184, 46);
    ctx.lineWidth = 1.2; ctx.strokeRect(-86, -18, 172, 34);
    ctx.font = mono(24, true); ctx.fillStyle = "rgba(31,31,34,0.88)"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("PAID IN FULL", 0, 1);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
    y += 70;
    center(`Paid ${sDate(paidAt)} ${sTime(paidAt)}`, mono(13), FADED);

    if (t.notes) {
      dash();
      text("NOTES", M, "left", mono(13, true), FADED);
      wrap(t.notes.replace(/\n+/g, " "), R - M, mono(14)).slice(0, 6).forEach((l) => { y += 20; text(l, M, "left", mono(14)); });
    }
    dash();

    // Footer
    center("THANK YOU!", mono(18, true));
    y += 22; center("Hot food · Fast response", mono(14));
    y += 19; center("Ask about our daily specials", mono(14));
    y += 26;

    // Barcode from the ticket number and payment time (decoration, but always the same for a ticket)
    const code = `${String(t.number).padStart(4, "0")}${sDate(paidAt).replace(/\//g, "")}${sTime(paidAt).replace(":", "")}`;
    let seed = 2166136261; for (const c of code) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed; };
    const bx0 = M + 20, bx1 = W - M - 20;
    let bx = bx0;
    ctx.fillStyle = INK;
    const bar = (w, h = 54) => { ctx.fillRect(bx, y, w, h); bx += w; };
    bar(2, 60); bx += 2; bar(2, 60); bx += 3; // start guard
    while (bx < bx1 - 12) {
      bar(1 + (rnd() % 3) * 0.9); // bar 1 to 2.8px
      bx += 1 + (rnd() % 3) * 0.9; // space 1 to 2.8px
    }
    bx = bx1 - 7; bar(2, 60); bx += 3; bar(2, 60); // end guard
    y += 74;
    center(code, mono(13), FADED);
    return y + 30;
  }

  async function downloadReceipt(t) {
    await receiptFonts();
    const W = 440, SCALE = 2, PAD = 24; // transparent space round the paper for the shadow
    const probe = document.createElement("canvas").getContext("2d");
    const H = Math.ceil(drawReceipt(t, probe, W)); // dry run to measure the height
    const canvas = document.createElement("canvas");
    canvas.width = (W + PAD * 2) * SCALE;
    canvas.height = (H + PAD * 2) * SCALE;
    const ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);
    ctx.translate(PAD, PAD);

    // Paper with torn (zigzag) top and bottom edges, a soft shadow and a faint thermal sheen.
    const tooth = 7;
    const paper = new Path2D();
    paper.moveTo(0, tooth);
    for (let x = 0; x < W; x += tooth * 2) { paper.lineTo(x + tooth, 0); paper.lineTo(Math.min(W, x + tooth * 2), tooth); }
    paper.lineTo(W, H - tooth);
    for (let x = W; x > 0; x -= tooth * 2) { paper.lineTo(x - tooth, H); paper.lineTo(Math.max(0, x - tooth * 2), H - tooth); }
    paper.closePath();
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#fbfaf6";
    ctx.fill(paper);
    ctx.restore();
    ctx.save();
    ctx.clip(paper);
    const sheen = ctx.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0, "rgba(255,255,255,0.6)"); sheen.addColorStop(0.5, "rgba(236,233,224,0.35)"); sheen.addColorStop(1, "rgba(255,255,255,0.5)");
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, H);
    drawReceipt(t, ctx, W);
    ctx.restore();

    const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BlueLineGrill-Receipt-${String(t.number).padStart(4, "0")}-${sDate(t.paidAt || t.updatedAt).replace(/\//g, "")}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------- actions ----------
  async function ticketAction(id, action, payload, okMsg) {
    if (S.busy.has(id)) return;
    S.busy.add(id);
    safeRedraw();
    const r = await post(action, Object.assign({ id }, payload));
    S.busy.delete(id);
    if (!r.ok) { toast(r.body.error || "Something went wrong.", true); await loadBoard(); safeRedraw(); return; }
    if (r.body.ticket) putTicket(r.body.ticket);
    if (okMsg) toast(okMsg);
    S.hist.key = "";
    safeRedraw();
    refreshSoon();
  }

  async function saveSale() {
    const s = S.sale;
    const items = cartLines(s.cart).map((l) => ({ menuItemId: l.id, qty: l.qty }));
    if (!items.length || s.busy) return;
    s.busy = true; refreshCart("sale");
    const r = await post("quick-sale", { items, paid: s.paid, customer: s.customer, tip: s.tip });
    s.busy = false;
    if (!r.ok) { toast(r.body.error || "The sale wasn't saved.", true); refreshCart("sale"); return; }
    s.last = r.body.ticket; s.cart = {}; s.customer = ""; s.paid = true; s.tip = "";
    toast(`Sale saved · ${money(paidTotal(r.body.ticket))}`);
    putTicket(r.body.ticket);
    draw();
    refreshSoon();
  }

  async function saveComposer() {
    const c = S.comp;
    if (!c || c.busy) return;
    const customer = c.customer.trim();
    if (!customer) { toast("Type the customer's name.", true); const f = $("#blCustomer"); if (f) f.focus(); return; }
    const items = cartLines(c.cart).map((l) => ({ menuItemId: l.id, qty: l.qty }));
    if (!items.length) { toast("Add at least one item.", true); return; }
    c.busy = true; refreshCart("comp");
    const payload = { customer, notes: c.notes, paid: c.paid, tip: c.tip, items };
    const r = c.id ? await post("ticket-edit", Object.assign({ id: c.id, base: c.base }, payload)) : await post("ticket-create", payload);
    c.busy = false;
    if (!r.ok) {
      toast(r.body.error || "The ticket wasn't saved.", true);
      if (r.body.conflict) { await loadBoard(); S.comp = null; draw(); } else refreshCart("comp");
      return;
    }
    const t = r.body.ticket;
    putTicket(t);
    S.comp = null;
    toast(c.id ? `Ticket ${ticketNo(t.number)} saved` : `Ticket ${ticketNo(t.number)} created for ${t.customer}`);
    location.hash = COLUMNS.includes(t.status) ? "#/grill/tickets" : "#/grill/history";
    refreshSoon();
  }

  async function saveTip(form) {
    const id = +form.dataset.id;
    const raw = String(new FormData(form).get("tip") || "").trim();
    const r = await post("ticket-tip", { id, tip: raw });
    if (!r.ok) { toast(r.body.error || "The tip wasn't saved.", true); return; }
    const t = r.body.ticket;
    if (S.hist.data) S.hist.data.tickets = S.hist.data.tickets.map((x) => (x.id === t.id ? t : x));
    putTicket(t);
    S.hist.tipEdit = null;
    toast(t.tip ? `Tip of ${money(t.tip)} saved · total ${money(paidTotal(t))}` : "Tip removed");
    draw();
    refreshSoon();
  }

  async function saveExpense(form) {
    const f = S.exp.form;
    if (!/^\d{1,2}:\d{2}$/.test(f.time.trim())) { toast("Type the time as 24 hour HH:MM, like 18:13.", true); return; }
    const [hh, mm] = f.time.trim().split(":");
    const r = await post("expense-save", { id: f.id, spentAt: `${f.date}T${p2(+hh)}:${mm}`, amount: f.amount, category: f.category, description: f.description, vendor: f.vendor });
    if (!r.ok) { toast(r.body.error || "The expense wasn't saved.", true); return; }
    toast(f.id ? "Expense saved" : `Expense added · ${money(r.body.expense.amount)}`);
    S.exp.form = newExpenseForm();
    S.exp.key = "";
    draw();
    refreshSoon();
  }

  async function saveMenu(form) {
    const fd = new FormData(form);
    const pick = fd.get("imagePick");
    const image = pick === "custom" ? String(fd.get("imageUrl") || "").trim() : pick;
    const id = form.dataset.id ? +form.dataset.id : null;
    const r = await post("menu-save", { id, name: fd.get("name"), price: fd.get("price"), category: fd.get("category"), description: fd.get("description"), image, active: fd.get("active") === "on", featured: fd.get("featured") === "on" });
    if (!r.ok) { toast(r.body.error || "The item wasn't saved.", true); return; }
    const it = r.body.item;
    const i = S.board.menu.findIndex((m) => m.id === it.id);
    if (i >= 0) S.board.menu[i] = it; else S.board.menu.push(it);
    sortMenu();
    S.menuEdit = null;
    toast(id ? `${it.name} saved` : `${it.name} added to the menu`);
    draw();
  }

  async function menuQuick(id, changes) {
    const m = menuById(id);
    if (!m) return;
    const r = await post("menu-save", Object.assign({}, m, changes));
    if (!r.ok) { toast(r.body.error || "Couldn't change that.", true); return; }
    Object.assign(m, r.body.item);
    draw();
  }

  async function moveMenu(id, dir) {
    const list = S.board.menu;
    const i = list.findIndex((m) => m.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    if (!!list[i].featured !== !!list[j].featured) return; // the special always stays on top
    [list[i], list[j]] = [list[j], list[i]];
    draw();
    const r = await post("menu-order", { ids: list.map((m) => m.id) });
    if (!r.ok) toast(r.body.error || "Couldn't save the order.", true);
  }

  function cartFor(kind) { return kind === "sale" ? S.sale.cart : S.comp && S.comp.cart; }

  // ---------- events ----------
  document.addEventListener("click", async (e) => {
    if (!onGrill()) return;
    const el = e.target.closest("[data-bl], [data-bl-period], [data-bls-period], [data-ble-period], [data-blh-status], [data-bls-step], [data-ble-step]");
    if (!el || !hub().app.contains(el)) return;

    if (el.dataset.blPeriod) { S.period = el.dataset.blPeriod; draw(); return; }
    for (const [attr, st] of [["blsPeriod", S.sales], ["blePeriod", S.exp]]) {
      if (el.dataset[attr]) {
        st.period = el.dataset[attr]; st.offset = 0;
        if (st.period === "custom" && !st.from) { const today = S.board.businessDay; st.from = today.slice(0, 8) + "01"; st.to = today; }
        draw(); return;
      }
    }
    for (const [attr, st] of [["blsStep", S.sales], ["bleStep", S.exp]]) {
      if (el.dataset[attr]) { st.offset = Math.min(0, st.offset + +el.dataset[attr]); draw(); return; }
    }
    if (el.dataset.blhStatus) { S.hist.status = el.dataset.blhStatus; S.hist.page = 0; draw(); return; }

    const a = el.dataset.bl;
    const tEl = el.closest("[data-ticket]");
    const tid = tEl ? +tEl.dataset.ticket : null;
    if (a === "retry") { S.boardErr = null; S.board = null; render(location.hash); return; }

    // order builder
    if (a === "add" || a === "dec") {
      const kind = el.dataset.kind, cart = cartFor(kind), id = +el.dataset.id;
      if (!cart) return;
      cart[id] = Math.max(0, Math.min(99, (cart[id] || 0) + (a === "add" ? 1 : -1)));
      if (!cart[id]) delete cart[id];
      if (kind === "sale" && S.sale.last) { S.sale.last = null; const l = $(".bl-last"); if (l) l.remove(); }
      refreshCart(kind);
      const clear = $(".bl-cart .bl-clear[data-bl='sale-clear']");
      if (kind === "sale" && !!clear !== !!cartLines(cart).length) draw();
      return;
    }
    if (a === "sale-go") { saveSale(); return; }
    if (a === "sale-clear") { S.sale.cart = {}; draw(); return; }
    if (a === "sale-undo") {
      const last = S.sale.last;
      if (!last) return;
      const r = await post("ticket-delete", { id: last.id });
      if (!r.ok) { toast(r.body.error || "Couldn't undo it.", true); return; }
      S.sale.cart = {}; last.items.forEach((i) => { if (i.menuItemId) S.sale.cart[i.menuItemId] = i.qty; });
      S.sale.last = null;
      toast("Sale removed. The items are back in the cart.");
      draw(); refreshSoon();
      return;
    }
    if (a === "comp-go") { saveComposer(); return; }
    if (a === "comp-cancel") { S.comp = null; return; }

    // tickets
    if (a === "status" && tid) {
      const s = el.dataset.s;
      if (el.closest(".cb-menu")) el.closest(".cb-menu").open = false;
      ticketAction(tid, "ticket-status", { status: s }, s === "completed" ? "Completed. Counted in sales." : s === "open" && parse(location.hash).view === "history" ? "Back on the board" : null);
      return;
    }
    if (a === "paid" && tid) { ticketAction(tid, "ticket-paid", { paid: el.dataset.v === "1" }, el.dataset.v === "1" ? "Marked paid. Its receipt is ready to download." : "Marked unpaid"); return; }
    if (a === "receipt") {
      const t = el.dataset.last ? S.sale.last : findTicket(tid);
      if (!t) { toast("Couldn't find that ticket. Refresh the page.", true); return; }
      el.disabled = true;
      try { await downloadReceipt(t); toast(`Receipt ${ticketNo(t.number)} downloaded`); }
      catch (err) { console.error(err); toast("Couldn't make the receipt.", true); }
      el.disabled = false;
      return;
    }
    if (a === "cancel" && tid) {
      const t = S.board.active.find((x) => x.id === tid);
      if (!window.confirm(`Cancel ticket ${t ? ticketNo(t.number) + " for " + t.customer : ""}? Cancelled tickets never count as sales. You can reopen it from History.`)) return;
      ticketAction(tid, "ticket-status", { status: "cancelled" }, "Ticket cancelled");
      return;
    }
    if (a === "fulfill" && tid) { ticketAction(tid, "ticket-fulfill", { itemId: +el.dataset.item, fulfilled: +el.dataset.n }); return; }
    if (a === "delete" && tid) {
      if (!window.confirm("Delete this ticket for good? If it was completed, its sales are removed too. This can't be undone.")) return;
      const r = await post("ticket-delete", { id: tid });
      if (!r.ok) { toast(r.body.error || "Couldn't delete it.", true); return; }
      toast("Ticket deleted"); S.hist.key = ""; draw(); refreshSoon();
      return;
    }
    if (a === "hist-edit" && tid) {
      const t = S.hist.data && S.hist.data.tickets.find((x) => x.id === tid);
      if (!t) return;
      S.comp = compFrom(t);
      location.hash = `#/grill/tickets/${tid}/edit`;
      return;
    }
    if (a === "tip-edit" && tid) {
      S.hist.tipEdit = tid; draw();
      const f = $(".bl-tip-form input"); if (f) { f.focus(); f.select(); }
      return;
    }
    if (a === "tip-cancel") { S.hist.tipEdit = null; draw(); return; }
    if (a === "hist-page") { S.hist.page = Math.max(0, S.hist.page + +el.dataset.d); draw(); window.scrollTo(0, 0); return; }
    if (a === "hist-clear-dates") { S.hist.from = ""; S.hist.to = ""; S.hist.page = 0; draw(); return; }

    // expenses
    if (a === "exp-new") { S.exp.form = newExpenseForm(); draw(); return; }
    if (a === "exp-edit") {
      const x = S.exp.data && S.exp.data.expenses.find((v) => v.id === +el.dataset.id);
      if (!x) return;
      S.exp.form = { id: x.id, date: x.spentAt.slice(0, 10), time: x.spentAt.slice(11, 16), amount: String(x.amount), category: x.category, description: x.description, vendor: x.vendor };
      draw(); window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (a === "exp-del") {
      const x = S.exp.data && S.exp.data.expenses.find((v) => v.id === +el.dataset.id);
      if (!x || !window.confirm(`Delete this expense (${x.category}, ${money(x.amount)} on ${sDate(x.spentAt)})?`)) return;
      const r = await post("expense-delete", { id: x.id });
      if (!r.ok) { toast(r.body.error || "Couldn't delete it.", true); return; }
      if (S.exp.form && S.exp.form.id === x.id) S.exp.form = newExpenseForm();
      toast("Expense deleted"); S.exp.key = ""; draw(); refreshSoon();
      return;
    }
    if (a === "exp-cat") { S.exp.category = S.exp.category === el.dataset.c ? "" : el.dataset.c; draw(); return; }

    // menu
    if (a === "menu-new") { S.menuEdit = "new"; draw(); const f = $(".bl-menu-form input[name=name]"); if (f) f.focus(); return; }
    if (a === "menu-edit") { S.menuEdit = +el.dataset.id; draw(); return; }
    if (a === "menu-close") { S.menuEdit = null; draw(); return; }
    if (a === "menu-toggle") { const m = menuById(+el.dataset.id); if (m) menuQuick(m.id, { active: !m.active }); return; }
    if (a === "menu-move") { moveMenu(+el.dataset.id, +el.dataset.d); return; }
    if (a === "menu-del") {
      const m = menuById(+el.dataset.id);
      if (!m || !window.confirm(`Delete ${m.name} from the menu? Old tickets and sales keep it. To just hide it, switch it off instead.`)) return;
      const r = await post("menu-delete", { id: m.id });
      if (!r.ok) { toast(r.body.error || "Couldn't delete it.", true); return; }
      S.board.menu = S.board.menu.filter((x) => x.id !== m.id);
      Object.values([S.sale.cart, S.comp && S.comp.cart]).forEach((c) => { if (c) delete c[m.id]; });
      S.menuEdit = null; toast(`${m.name} deleted`); draw();
    }
  });

  // Text fields update the state without redrawing, so typing is never interrupted.
  document.addEventListener("input", (e) => {
    if (!onGrill()) return;
    const k = e.target.dataset && e.target.dataset.blIn;
    if (!k) return;
    const [scope, field] = k.split(".");
    const target = scope === "sale" ? S.sale : scope === "comp" ? S.comp : scope === "exp" ? S.exp.form : null;
    if (!target) return;
    target[field] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (field === "tip" && (scope === "sale" || scope === "comp")) refreshCart(scope);
  });

  document.addEventListener("change", (e) => {
    if (!onGrill()) return;
    const t = e.target;
    if (t.dataset.blIn) { t.dispatchEvent(new Event("input", { bubbles: true })); return; }
    for (const [attr, st] of [["blsFrom", S.sales], ["blsTo", S.sales], ["bleFrom", S.exp], ["bleTo", S.exp], ["blhFrom", S.hist], ["blhTo", S.hist]]) {
      if (attr in t.dataset) { st[attr.endsWith("From") ? "from" : "to"] = t.value; if (st === S.hist) st.page = 0; draw(); return; }
    }
    if ("blExpcat" in t.dataset) { S.exp.category = t.value; draw(); return; }
    if (t.name === "imagePick") {
      const url = t.form && t.form.querySelector("input[name=imageUrl]");
      if (url && t.value === "custom") url.focus();
    }
  });

  document.addEventListener("submit", (e) => {
    if (!onGrill()) return;
    const f = e.target.closest("[data-bl-form]");
    if (!f) return;
    e.preventDefault();
    if (f.dataset.blForm === "tip") saveTip(f);
    else if (f.dataset.blForm === "expense") saveExpense(f);
    else if (f.dataset.blForm === "menu") saveMenu(f);
    else if (f.dataset.blForm === "categories") {
      const list = String(new FormData(f).get("cats") || "").split("\n").map((x) => x.trim()).filter(Boolean);
      post("categories-save", { categories: list }).then((r) => {
        if (!r.ok) { toast(r.body.error || "Couldn't save the categories.", true); return; }
        S.board.categories = r.body.categories; S.exp.catEdit = false;
        if (S.exp.form && !r.body.categories.includes(S.exp.form.category)) S.exp.form.category = r.body.categories[0];
        toast("Categories saved"); draw();
      });
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!onGrill()) return;
    // Enter in the customer box or the quick sale box saves (Shift+Enter in notes is a new line).
    if (e.key === "Enter" && !e.shiftKey && e.target.id === "blCustomer") { e.preventDefault(); saveComposer(); }
    if (e.key === "Enter" && (e.target.id === "blSaleCustomer" || e.target.id === "blSaleTip")) { e.preventDefault(); saveSale(); }
    if (e.key === "Enter" && e.target.id === "blCompTip") { e.preventDefault(); saveComposer(); }
    if (e.key === "Escape" && e.target.closest && e.target.closest(".bl-tip-form")) { S.hist.tipEdit = null; draw(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.dataset && e.target.dataset.blIn === "comp.notes") { e.preventDefault(); saveComposer(); }
  });

  // A picture that won't load falls back to the plate or cup icon.
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (!img || img.tagName !== "IMG" || !("blImg" in img.dataset)) return;
    const box = img.parentElement;
    box.classList.add("ico");
    box.innerHTML = gi("plate");
  }, true);

  // The tickets' ages tick along without a reload.
  setInterval(() => {
    if (!onGrill() || parse(location.hash).view !== "tickets" || parse(location.hash).sub || document.hidden) return;
    const b = $("#blBoard");
    if (b && !b.contains(document.activeElement)) b.outerHTML = boardHtml();
  }, 30000);

  window.LSPDGrill = { render, leave };
})();
