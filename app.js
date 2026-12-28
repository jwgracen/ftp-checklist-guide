// LSPD Hub
// A shell of tools. Each tool is one entry in TOOLS below; the sidebar, the
// dashboard and the router all read from it.
// Routes:
//   "#/"                  hub dashboard
//   "#/ftp"               FTP Checklist Guide (topic grid)
//   "#/ftp/item/<id>"     FTP topic page ("#/item/<id>" still works and redirects)
//   "#/tool/<id>"         a tool that isn't built yet (placeholder page)
//   "#/cases[/<id>[/<view>]]"  Case Board (cases.js)
//   "#/grill[/<view>]"    Blue Line Grill, the off-duty food truck (grill.js)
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
      desc: "Traffic citations, parking tickets and impound reports with finished narratives, plus records and statistics, shifts and arrests.",
    },
    {
      id: "quickcopy",
      name: "Quick Copy",
      unit: "Roleplay lines",
      icon: "chat",
      color: "244, 114, 182", // pink
      status: "live",
      route: "#/quickcopy",
      desc: "Ready made /me lines and talking points for traffic stops, searches and booking. Set the subject once and every line fills in their name and vehicle.",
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
    {
      id: "cases",
      name: "Case Board",
      unit: "Investigations",
      icon: "board",
      color: "45, 212, 191", // teal
      status: "live",
      route: "#/cases",
      desc: "Keep every person, vehicle, piece of evidence and event from a big scene in one place, see how they tie together, and turn it into a report.",
    },
    {
      id: "grill",
      name: "Blue Line Grill",
      unit: "Off duty business",
      icon: "grill",
      color: "47, 111, 228", // Blue Line Grill blue (#2f6fe4)
      status: "live",
      route: "#/grill",
      desc: "Run the food truck: take orders as tickets and track who gets what, ring up walk-up sales, and see sales per item, expenses and profit.",
    },
  ];
  const toolById = (id) => TOOLS.find((t) => t.id === id);
  // Each tool's signature color ("r, g, b") as CSS variables: --tc for solid uses, --tc-rgb for tints.
  const BRAND_RGB = "139, 124, 255";
  const tcStyle = (rgb) => `--tc: rgb(${rgb || BRAND_RGB}); --tc-rgb: ${rgb || BRAND_RGB};`;
  const toolHref = (t) => (t.status === "live" ? t.route : "#/tool/" + t.id);

  // Shown on the dashboard. Newest first.
  const UPDATES = [
    { date: "Dec 2026", text: "Blue Line Grill: download the menu board as a PNG, and edit its tagline, top line and footer or hide pictures and descriptions." },
    { date: "Dec 2026", text: "Blue Line Grill: new Chef's Special, the Watch Commander double cheeseburger ($500), featured at the top of the menu." },
    { date: "Dec 2026", text: "Blue Line Grill: add a tip to a ticket, a Quick Sale or any completed order in History. It's added to the total, the receipt and revenue." },
    { date: "Dec 2026", text: "Blue Line Grill: every paid order now has a Receipt button that downloads a realistic receipt as a PNG." },
    { date: "Dec 2026", text: "New Blue Line Grill tab for the food truck: tickets for every order with a checklist of who got what, Quick Sale for walk-ups, sales per item, expenses, profit and an editable menu." },
    { date: "Dec 2026", text: "Citation Generator: narratives are back to the shorter, simpler wording for every infraction." },
    { date: "Dec 2026", text: "Citation Generator: new Freestyle switch above the form. Turn it on for unusual stops and only the opening (time and date) is filled in, so you can write the narrative yourself." },
    { date: "Dec 2026", text: "Leaderboard: the daily, weekly and monthly boards now reset at 4 AM Eastern instead of midnight." },
    { date: "Dec 2026", text: "Citation Generator: 12 new infractions (403, 406, 410, 415, 416, 422, 423, 425, 426, 427, 436 and 442) with full narratives, and the infraction list is now in penal code order. Parking tickets can charge IC 406. Unregistered Vehicle." },
    { date: "Dec 2026", text: "Quick Copy: new {officerfirstname} placeholder for your first name. Admins add scenarios with New scenario and sections with Add a section in the editor." },
    { date: "Dec 2026", text: "Citation Generator: add up to six infractions on one citation with the + button, each written into the narrative. Admins can edit every narrative line under Management, Citation narratives." },
    { date: "Dec 2026", text: "New Case Board: open a case for a complex scene, log people, vehicles, evidence and a timeline, see how they connect and build the report from it." },
    { date: "Nov 2026", text: "The All time Leaderboard can start from an officer's full total set by an admin, with new reports adding on top. Daily, weekly and monthly boards only count reports." },
    { date: "Nov 2026", text: "Citation Generator: a Fine command box under Citation options. Type the Character ID and copy the ready /fine line for each charge." },
    { date: "Nov 2026", text: "Citation Generator: a Citation options box on the left with a one click copy of the pay or contest line for the driver." },
    { date: "Nov 2026", text: "The daily Leaderboard now runs on Eastern time, so it resets at midnight IRL instead of midnight server time." },
    { date: "Nov 2026", text: "New Quick Copy: ready made /me lines for traffic stops, searches and booking that fill in your subject's name and vehicle." },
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
    chat: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"/><path d="M8 8h8"/><path d="M8 11.5h5"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    pencil: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M13.5 7l3 3"/><path d="M4 20h4.5"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10.5 11v5.5"/><path d="M13.5 11v5.5"/>',
    up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
    fingerprint: '<path d="M6.5 6.5A8 8 0 0 1 20 12v1.5"/><path d="M4 11a8 8 0 0 1 .8-2.5"/><path d="M8 12a4 4 0 0 1 8 0v1c0 2.5-.6 4.6-1.6 6.5"/><path d="M12 12v1.5c0 2.8-.9 5.3-2.4 7"/><path d="M4.5 15.5c.6-1 .9-2 1-3"/><path d="M7 19.5c.7-.9 1.2-2 1.5-3.2"/><path d="M19 17.5c.3-1.3.6-2.6.7-4"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4"/><path d="M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4"/><path d="M8.5 20.5h7"/><path d="M9.5 17h5l.5 3.5h-6z"/>',
    chevL: '<path d="M15 18l-6-6 6-6"/>',
    chevR: '<path d="M9 18l6-6-6-6"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7L20 8.5"/><path d="M20 4v4.5h-4.5"/>',
    board: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8" cy="9" r="1.6"/><circle cx="16" cy="9.5" r="1.6"/><circle cx="11" cy="15.5" r="1.6"/><path d="M9.4 9.1l5 .3"/><path d="M8.6 10.5l1.7 3.6"/><path d="M15 10.8l-2.8 3.6"/>',
    pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
    evidence: '<path d="M6 7h12l-1 13H7z"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="M9.5 11.5h5"/><path d="M9.5 15h3"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8"/>',
    film: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>',
    upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4.5 16v2.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V16"/>',
    x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4.5h11l-2 4 2 4H5"/>',
    route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
    quote: '<path d="M5 18.5c2.5-1 4-3 4-6V7H5v5h4"/><path d="M15 18.5c2.5-1 4-3 4-6V7h-4v5h4"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17.2v.1"/>',
    more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
    grill: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 21l1.5-3"/><path d="M16 21l-1.5-3"/><path d="M8.5 7.5c0-1.2 1-1.5 1-2.7S8.5 3.6 8.5 3"/><path d="M12 7.5c0-1.2 1-1.5 1-2.7S12 3.6 12 3"/><path d="M15.5 7.5c0-1.2 1-1.5 1-2.7s-1-1.2-1-1.8"/>',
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
    if (h.startsWith("#/cases")) return "cases";
    if (h.startsWith("#/grill")) return "grill";
    const framed = TOOLS.find((t) => t.frame && h === t.route);
    if (framed) return framed.id;
    if (h.startsWith("#/tool/")) return h.slice(7);
    const plain = TOOLS.find((t) => !t.frame && t.route && h === t.route);
    if (plain) return plain.id;
    if (h === "#/admin") return "admin";
    if (h === "#/admin/narratives") return "narratives";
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
        ${navLink("#/admin/narratives", "doc", "Citation narratives", key === "narratives")}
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
      : t.id === "quickcopy"
        ? `<span class="pill">Stops</span><span class="pill">Searches</span><span class="pill">Booking</span>`
      : t.id === "leaderboard"
        ? `<span class="pill">Daily</span><span class="pill">Weekly</span><span class="pill">Monthly</span>`
      : t.id === "cases"
        ? `<span class="pill">People</span><span class="pill">Evidence</span><span class="pill">Reports</span>`
      : t.id === "grill"
        ? `<span class="pill">Tickets</span><span class="pill">Sales</span><span class="pill">Expenses</span>`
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

  // ---------- Quick Copy ----------
  // Roleplay lines grouped by category and step. Tokens like {name} are filled from the
  // subject bar (kept in this browser) and the officer's profile. The library is shared and
  // comes from /api/quickcopy; admins edit it with the pencil button.
  const QC_SUBJECT_KEY = "lspdhub:qc-subject";
  const QC_CAT_KEY = "lspdhub:qc-cat";
  const QC_ICONS = ["car", "search", "hand", "fingerprint", "radio", "siren", "doc", "scroll", "belt", "gavel", "scale", "users", "chat"];
  const QC_FIELDS = { name: "Subject name", vehicle: "Vehicle", plate: "Plate" };
  // Upper Body / Lower Body picks. A section with "when" set to one of these only shows
  // while it is picked; a scenario with any such section shows the two pickers.
  const QC_OUTFIT = { upper: [["shirt", "Shirt"], ["hoodie", "Hoodie"]], lower: [["pants", "Pants"], ["shorts", "Shorts"]] };
  const QC_WHEN = { shirt: "upper", hoodie: "upper", pants: "lower", shorts: "lower" };
  // The sections of a scenario that show for the current Upper Body / Lower Body picks.
  const qcShown = (c) => c.sections.map((sec, si) => ({ sec, si })).filter(({ sec }) => !QC_WHEN[sec.when] || qc.subject[QC_WHEN[sec.when]] === sec.when);
  const QC_TOKENS = [
    ["{name}", "Full name"], ["{first}", "First name"], ["{last}", "Last name"], ["{vehicle}", "Vehicle"], ["{plate}", "Plate"],
    ["{him}", "him / her / them"], ["{his}", "his / her / their"],
    ["{officer}", "Your name"], ["{officerfirstname}", "Your first name"], ["{officerlast}", "Your last name"], ["{rank}", "Your rank"], ["{callsign}", "Your callsign"],
  ];
  const qc = {
    lib: null, defaults: null, meta: {}, loading: false, error: null,
    cat: (() => { try { return localStorage.getItem(QC_CAT_KEY) || ""; } catch (e) { return ""; } })(),
    subject: (() => {
      const d = { name: "", pron: "he", vehicle: "", plate: "", upper: "shirt", lower: "pants" };
      try { return Object.assign(d, JSON.parse(localStorage.getItem(QC_SUBJECT_KEY) || "{}")); } catch (e) { return d; }
    })(),
    sent: new Set(),
    draft: null, // the category being edited (a copy), or null
    saving: false,
  };
  function qcSaveSubject() { try { localStorage.setItem(QC_SUBJECT_KEY, JSON.stringify(qc.subject)); } catch (e) { /* ignore */ } }

  // Values for every token. Missing subject details fall back to neutral wording.
  function qcValues() {
    const s = qc.subject;
    const words = s.name.trim().split(/\s+/).filter(Boolean);
    const p = (me && me.profile) || {};
    const offWords = String(p.name || (me && me.username) || "").trim().split(/\s+/).filter(Boolean);
    const pron = { he: ["him", "his"], she: ["her", "her"], they: ["them", "their"] }[s.pron] || ["them", "their"];
    const v = (val, fb) => (val ? { text: val, fb: false } : { text: fb, fb: true });
    return {
      name: v(s.name.trim(), "the subject"),
      first: v(words[0] || "", "the subject"),
      last: v(words.length > 1 ? words[words.length - 1] : words[0] || "", "the subject"),
      vehicle: v(s.vehicle.trim(), "the vehicle"),
      plate: v(s.plate.trim().toUpperCase(), "the plate"),
      him: { text: pron[0], fb: false },
      his: { text: pron[1], fb: false },
      officer: v(offWords.join(" "), "Officer"),
      officerfirstname: v(offWords[0] || "", "Officer"),
      officerlast: v(offWords.length ? offWords[offWords.length - 1] : "", "Officer"),
      rank: v(p.rank || "", "Officer"),
      callsign: v(p.callsign || "", "my unit"),
    };
  }
  // Fills a line. Returns the text to copy and HTML with the filled parts marked.
  function qcFill(text, vals) {
    let plain = "", html = "", last = 0, missing = false;
    const re = /\{([A-Za-z]+)\}/g;
    let m;
    while ((m = re.exec(text))) {
      const key = m[1].toLowerCase();
      const val = vals[key];
      plain += text.slice(last, m.index);
      html += esc(text.slice(last, m.index));
      if (!val) { plain += m[0]; html += esc(m[0]); }
      else {
        let t = val.text;
        if (m[1][0] === m[1][0].toUpperCase()) t = t.charAt(0).toUpperCase() + t.slice(1);
        plain += t;
        html += `<span class="tk${val.fb ? " fb" : ""}">${esc(t)}</span>`;
        if (val.fb && ["name", "first", "last", "vehicle", "plate"].includes(key)) missing = true;
      }
      last = re.lastIndex;
    }
    plain += text.slice(last);
    html += esc(text.slice(last));
    return { plain, html, missing };
  }
  function qcKind(text) {
    const m = /^\/(me|do|b|low|s|ame|ado|my)\s/i.exec(text);
    if (!m) return { kind: "say", label: "Say", body: text };
    const c = m[1].toLowerCase();
    return { kind: c === "me" || c === "ame" || c === "my" ? "me" : c === "do" || c === "ado" ? "do" : c === "b" ? "ooc" : "say", label: "/" + c, body: text.slice(m[0].length) };
  }

  async function qcLoad() {
    qc.loading = true;
    const r = await api("/api/quickcopy");
    qc.loading = false;
    if (!r.ok) { qc.error = (r.body && r.body.error) || "Couldn't load Quick Copy."; return; }
    qc.error = null;
    qc.lib = r.body.library; qc.defaults = r.body.defaults;
    qc.meta = { isDefault: r.body.isDefault, updatedAt: r.body.updatedAt, updatedBy: r.body.updatedBy };
  }
  const qcCats = () => (qc.lib ? qc.lib.categories : []);
  const qcCurrent = () => qcCats().find((c) => c.id === qc.cat) || qcCats()[0] || null;
  const qcIsAdmin = () => !!(me && me.role === "admin");

  async function renderQuickCopy() {
    setCrumbs([["Dashboard", "#/"], ["Quick Copy"]], "Quick Copy");
    if (!qc.lib && !qc.error) {
      app.innerHTML = `<p class="loading">Loading Quick Copy…</p>`;
      await qcLoad();
      if (location.hash !== "#/quickcopy") return;
    }
    if (qc.error) {
      app.innerHTML = `<div class="notice err"><span>${esc(qc.error)}</span><button class="btn" data-qc="retry">Try again</button></div>`;
      return;
    }
    const cat = qc.draft || qcCurrent();
    if (cat && !qc.draft) qc.cat = cat.id;
    const s = qc.subject;
    const uses = (cat && cat.uses) || [];
    const vals = qcValues();

    // A scenario that only needs the subject's name (no pronoun, vehicle or plate
    // tokens, and nothing but the name highlighted) shows just the name box.
    const nameOnly = !!cat && !uses.some((u) => u !== "name") && !/\{(him|his|vehicle|plate)\}/i.test(JSON.stringify(cat.sections));
    // A scenario with Upper Body / Lower Body sections (Subject Search) shows the name,
    // He / She and the two outfit pickers instead of vehicle and plate.
    const outfit = !!cat && cat.sections.some((x) => QC_WHEN[x.when]);
    if (outfit && s.pron === "they") { s.pron = "he"; qcSaveSubject(); }
    const pronChoices = outfit ? [["he", "He"], ["she", "She"]] : [["he", "He"], ["she", "She"], ["they", "They"]];
    const segField = (label, attr, choices, cur) => `<div class="qc-field qc-pron"><span>${label}</span><div class="seg">${choices.map(([k, l]) => `<button type="button" class="seg-btn${cur === k ? " on" : ""}" data-${attr}="${k}">${l}</button>`).join("")}</div></div>`;
    const subjectBar = `
      <section class="qc-subject panel">
        <div class="qc-subject-head"><span class="panel-ico">${icon("user")}</span><div><strong>Who are you roleplaying with?</strong><small>The lines below fill in with these details as you type.</small></div>
          <button type="button" class="btn sm" data-qc="new-subject" title="Clear the subject and the copied marks">${icon("refresh")}New subject</button></div>
        <div class="qc-fields${outfit ? " outfit" : ""}">
          <label class="qc-field${uses.includes("name") ? " used" : ""}"><span>Subject name</span><input id="qcName" value="${esc(s.name)}" placeholder="e.g. John Doe" autocomplete="off" maxlength="40"></label>
          ${nameOnly ? "" : `<div class="qc-field qc-pron"><span>Pronouns</span><div class="seg">${pronChoices.map(([k, l]) => `<button type="button" class="seg-btn${s.pron === k ? " on" : ""}" data-qc-pron="${k}">${l}</button>`).join("")}</div></div>
${outfit ? segField("Upper Body", "qc-upper", QC_OUTFIT.upper, s.upper) + segField("Lower Body", "qc-lower", QC_OUTFIT.lower, s.lower) : `          <label class="qc-field${uses.includes("vehicle") ? " used" : ""}"><span>Vehicle</span><input id="qcVehicle" value="${esc(s.vehicle)}" placeholder="e.g. Bravado Buffalo S" autocomplete="off" maxlength="40"></label>
          <label class="qc-field qc-plate${uses.includes("plate") ? " used" : ""}"><span>Plate</span><input id="qcPlate" value="${esc(s.plate)}" placeholder="e.g. 12ABC345" autocomplete="off" maxlength="12">`}</label>`}
        </div>
      </section>`;

    const tabs = `<div class="qc-tabs">${qcCats().map((c) => {
      const n = qcShown(c).reduce((t, x) => t + x.sec.lines.length, 0);
      const on = cat && (qc.draft ? qc.draft._origId === c.id : c.id === cat.id);
      return `<button type="button" class="chip${on ? " active" : ""}" data-qc-cat="${esc(c.id)}" ${qc.draft ? "disabled" : ""}>${icon(c.icon || "chat")}${esc(c.name)}<span>${n}</span></button>`;
    }).join("")}${qcIsAdmin() && !qc.draft ? `<button type="button" class="chip qc-add" data-qc="new-cat">${icon("plus")}New scenario</button>` : ""}${qc.draft && !qc.draft._origId ? `<button type="button" class="chip active">${icon(qc.draft.icon || "chat")}${esc(qc.draft.name || "New scenario")}</button>` : ""}</div>`;

    let body;
    if (!cat) {
      body = `<section class="panel lb-empty"><div class="build-art">${icon("chat")}</div><h2>No scenarios yet</h2><p>${qcIsAdmin() ? "Add the first scenario with New scenario." : "An admin hasn't added any lines yet."}</p></section>`;
    } else if (qc.draft) {
      body = qcEditor(qc.draft);
    } else {
      // Sections for the other outfit pick are left out; si stays the section's real index.
      const shown = qcShown(cat);
      const total = shown.reduce((t, x) => t + x.sec.lines.length, 0);
      const done = shown.reduce((t, x) => t + x.sec.lines.filter((_, li) => qc.sent.has(`${cat.id}|${x.si}|${li}`)).length, 0);
      const missingFields = uses.filter((u) => !s[u].trim()).map((u) => QC_FIELDS[u].toLowerCase());
      body = `
        <section class="panel qc-cat">
          <div class="qc-cat-head">
            <span class="detail-icon">${icon(cat.icon || "chat")}</span>
            <div class="qc-cat-title"><h2>${esc(cat.name)}</h2><small>${plural(total, "line")} in ${plural(shown.length, "section")}. Click a line to copy it.</small></div>
            <div class="qc-cat-actions">
              <div class="qc-progress" title="Lines copied for this subject"><div class="bar"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div><span>${done} of ${total} copied</span></div>
              ${done ? `<button type="button" class="btn sm" data-qc="reset-sent">Reset</button>` : ""}
              ${qcIsAdmin() ? `<button type="button" class="btn sm qc-edit" data-qc="edit" title="Edit these lines">${icon("pencil")}Edit</button>` : ""}
            </div>
          </div>
          ${missingFields.length ? `<div class="qc-hint">${icon("user")}<span>No ${esc(missingFields.join(" or "))} set yet, so those spots say <b>the subject</b> or <b>the vehicle</b>. Fill in the bar above to use the real details.</span></div>` : ""}
          ${shown.map(({ sec, si }, n) => `
            <div class="qc-sec">
              <div class="qc-sec-head"><span class="qc-step">${n + 1}</span><h3>${esc(sec.title)}</h3><em>${sec.lines.length}</em></div>
              <ol class="qc-lines">${sec.lines.map((line, li) => {
                const k = qcKind(line);
                const f = qcFill(k.body, vals);
                const key = `${cat.id}|${si}|${li}`;
                return `<li><button type="button" class="qc-line ${k.kind}${qc.sent.has(key) ? " sent" : ""}" data-qc-copy="${si}:${li}" title="Copy">
                  <span class="qc-kind">${esc(k.label)}</span><span class="qc-text">${f.html}</span><span class="qc-copy">${icon(qc.sent.has(key) ? "check" : "copy")}</span>
                </button></li>`;
              }).join("")}</ol>
            </div>`).join("")}
          ${qc.meta.updatedAt ? `<p class="qc-foot">Lines last edited by ${esc(qc.meta.updatedBy || "an admin")} on ${esc(fmtDate(qc.meta.updatedAt))}.</p>` : ""}
        </section>`;
    }

    app.innerHTML = `
      <header class="detail-head qc-head">
        <span class="detail-icon">${icon("chat")}</span>
        <div>
          <div class="card-sec">Roleplay lines</div>
          <h1>Quick Copy</h1>
          <p>Ready made /me lines and talking points for stops, searches and booking. Set who you're roleplaying with, then click any line to copy it.</p>
        </div>
      </header>
      ${qc.draft || !uses.length ? "" : subjectBar}
      ${tabs}
      ${body}`;
  }

  // ---------- Quick Copy editor (admins) ----------
  function qcEditor(d) {
    const hasDefault = d._origId && qc.defaults && qc.defaults.categories.some((c) => c.id === d._origId);
    return `
      <section class="panel qc-editor">
        <div class="qc-cat-head">
          <span class="detail-icon">${icon("pencil")}</span>
          <div class="qc-cat-title"><h2>${d._origId ? "Editing " + esc(d.name) : "New scenario"}</h2><small>Changes are shared with every officer once you save. One line per row; each row is one chat message.</small></div>
        </div>
        <div class="qc-edit-meta">
          <label class="qc-field"><span>Scenario name</span><input data-qe="name" value="${esc(d.name)}" maxlength="60" placeholder="e.g. Felony Stop"></label>
          <div class="qc-field"><span>Icon</span><div class="qc-icon-pick">${QC_ICONS.map((ic) => `<button type="button" class="icon-btn${d.icon === ic ? " on" : ""}" data-qe-icon="${ic}" title="${ic}">${icon(ic)}</button>`).join("")}</div></div>
          <div class="qc-field"><span>Highlight in the subject bar</span><div class="qc-uses">${Object.entries(QC_FIELDS).map(([k, l]) => `<label class="qc-check"><input type="checkbox" data-qe-use="${k}" ${d.uses.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div></div>
        </div>
        <div class="qc-tokens"><span>Click to insert:</span>${QC_TOKENS.map(([t, l]) => `<button type="button" class="qc-token" data-qe-token="${t}" title="${esc(l)}">${t}</button>`).join("")}</div>
        <div class="qc-edit-secs">${d.sections.map((sec, si) => `
          <div class="qc-edit-sec">
            <div class="qc-edit-sec-head">
              <span class="qc-step">${si + 1}</span>
              <input data-qe-title="${si}" value="${esc(sec.title)}" maxlength="60" placeholder="Section name, e.g. Wrap up">
              <select data-qe-when="${si}" title="Show this section always, or only for one Upper Body / Lower Body pick">${[["", "Always"], ["shirt", "Shirt only"], ["hoodie", "Hoodie only"], ["pants", "Pants only"], ["shorts", "Shorts only"]].map(([k, l]) => `<option value="${k}"${(sec.when || "") === k ? " selected" : ""}>${l}</option>`).join("")}</select>
              <button type="button" class="icon-btn" data-qe-move="${si}:-1" title="Move up" ${si === 0 ? "disabled" : ""}>${icon("up")}</button>
              <button type="button" class="icon-btn" data-qe-move="${si}:1" title="Move down" ${si === d.sections.length - 1 ? "disabled" : ""}>${icon("down")}</button>
              <button type="button" class="icon-btn danger" data-qe-del="${si}" title="Delete this section">${icon("trash")}</button>
            </div>
            <textarea data-qe-lines="${si}" rows="${Math.max(3, sec.lines.length + 1)}" spellcheck="true" placeholder="/me does something with {name}.">${esc(sec.lines.join("\n"))}</textarea>
          </div>`).join("")}
          <button type="button" class="btn qc-add-sec" data-qe="add-sec">${icon("plus")}Add a section</button>
        </div>
        <div class="qc-edit-bar">
          ${d._origId ? `<button type="button" class="btn danger-ghost" data-qe="delete-cat">${icon("trash")}Delete scenario</button>` : ""}
          ${hasDefault ? `<button type="button" class="btn" data-qe="restore" title="Put back the built-in lines for this scenario">Restore default lines</button>` : ""}
          <span class="spacer"></span>
          <button type="button" class="btn" data-qe="cancel">Cancel</button>
          <button type="button" class="btn primary" data-qe="save" ${qc.saving ? "disabled" : ""}>${qc.saving ? "Saving…" : "Save changes"}</button>
        </div>
      </section>`;
  }

  // Reads the editor fields back into the draft (called before any re-render or save).
  function qcReadDraft() {
    const d = qc.draft;
    if (!d) return;
    const n = app.querySelector('[data-qe="name"]'); if (n) d.name = n.value;
    app.querySelectorAll("[data-qe-title]").forEach((el) => { d.sections[+el.dataset.qeTitle].title = el.value; });
    app.querySelectorAll("[data-qe-lines]").forEach((el) => {
      d.sections[+el.dataset.qeLines].lines = el.value.split("\n").map((l) => l.trim()).filter(Boolean);
    });
    app.querySelectorAll("[data-qe-when]").forEach((el) => {
      const sec = d.sections[+el.dataset.qeWhen];
      if (el.value) sec.when = el.value; else delete sec.when;
    });
    d.uses = [...app.querySelectorAll("[data-qe-use]")].filter((el) => el.checked).map((el) => el.dataset.qeUse);
  }

  async function qcSave(nextCats, message) {
    qc.saving = true; renderQuickCopy();
    const library = { version: 1, categories: nextCats.map(({ _origId, ...c }) => c) };
    const r = await postJSON("/api/quickcopy?action=save", { library, base: qc.meta.updatedAt });
    qc.saving = false;
    if (!r.ok) { showToast(r.body.error || "Couldn't save.", true); if (r.body.conflict) { qc.draft = null; await qcLoad(); } renderQuickCopy(); return false; }
    qc.lib = r.body.library;
    qc.meta = { isDefault: r.body.isDefault, updatedAt: r.body.updatedAt, updatedBy: r.body.updatedBy };
    qc.draft = null;
    showToast(message || "Saved for everyone");
    renderQuickCopy();
    return true;
  }

  let qcLastArea = null;
  app.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches("[data-qe-lines]")) qcLastArea = e.target; });

  app.addEventListener("input", (e) => {
    if (location.hash !== "#/quickcopy" || qc.draft) return;
    const map = { qcName: "name", qcVehicle: "vehicle", qcPlate: "plate" };
    const k = map[e.target.id];
    if (!k) return;
    qc.subject[k] = e.target.value;
    qcSaveSubject();
    // Re-render the lines only, so the cursor stays in the field.
    const pos = e.target.selectionStart, id = e.target.id;
    renderQuickCopy();
    const el = document.getElementById(id);
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) { /* ignore */ } }
  });

  app.addEventListener("click", async (e) => {
    if (location.hash !== "#/quickcopy") return;
    const t = e.target.closest("[data-qc],[data-qc-cat],[data-qc-pron],[data-qc-upper],[data-qc-lower],[data-qc-copy],[data-qe],[data-qe-icon],[data-qe-token],[data-qe-move],[data-qe-del]");
    if (!t) return;
    const cat = qcCurrent();

    if (t.dataset.qcCopy) {
      const [si, li] = t.dataset.qcCopy.split(":").map(Number);
      const line = cat.sections[si].lines[li];
      const k = qcKind(line);
      const f = qcFill(k.body, qcValues());
      const text = (k.kind === "say" && k.label === "Say" ? "" : k.label + " ") + f.plain;
      await copy(text);
      qc.sent.add(`${cat.id}|${si}|${li}`);
      renderQuickCopy();
      showToast(f.missing ? "Copied, but the subject details aren't set" : "Copied", f.missing);
      return;
    }
    if (t.dataset.qcCat) { qc.cat = t.dataset.qcCat; try { localStorage.setItem(QC_CAT_KEY, qc.cat); } catch (err) { /* ignore */ } renderQuickCopy(); return; }
    if (t.dataset.qcPron) { qc.subject.pron = t.dataset.qcPron; qcSaveSubject(); renderQuickCopy(); return; }
    if (t.dataset.qcUpper) { qc.subject.upper = t.dataset.qcUpper; qcSaveSubject(); renderQuickCopy(); return; }
    if (t.dataset.qcLower) { qc.subject.lower = t.dataset.qcLower; qcSaveSubject(); renderQuickCopy(); return; }
    const a = t.dataset.qc;
    if (a === "retry") { qc.error = null; renderQuickCopy(); return; }
    if (a === "new-subject") {
      qc.subject = { name: "", pron: qc.subject.pron, vehicle: "", plate: "", upper: "shirt", lower: "pants" }; qc.sent.clear(); qcSaveSubject(); renderQuickCopy();
      const n = document.getElementById("qcName"); if (n) n.focus();
      return;
    }
    if (a === "reset-sent") { [...qc.sent].filter((k) => k.startsWith(cat.id + "|")).forEach((k) => qc.sent.delete(k)); renderQuickCopy(); return; }
    if (a === "edit" && qcIsAdmin()) { qc.draft = Object.assign(JSON.parse(JSON.stringify(cat)), { _origId: cat.id }); renderQuickCopy(); window.scrollTo(0, 0); return; }
    if (a === "new-cat" && qcIsAdmin()) { qc.draft = { id: "", name: "", icon: "chat", uses: ["name"], sections: [{ title: "First section", lines: [] }], _origId: null }; renderQuickCopy(); return; }

    // ----- editor -----
    if (!qc.draft) return;
    const d = qc.draft;
    if (t.dataset.qeIcon) { qcReadDraft(); d.icon = t.dataset.qeIcon; renderQuickCopy(); return; }
    if (t.dataset.qeToken) {
      const ta = qcLastArea && document.body.contains(qcLastArea) ? qcLastArea : app.querySelector("[data-qe-lines]");
      if (!ta) return;
      const s0 = ta.selectionStart, s1 = ta.selectionEnd;
      ta.value = ta.value.slice(0, s0) + t.dataset.qeToken + ta.value.slice(s1);
      ta.focus(); ta.setSelectionRange(s0 + t.dataset.qeToken.length, s0 + t.dataset.qeToken.length);
      return;
    }
    if (t.dataset.qeMove) {
      qcReadDraft();
      const [i, dir] = t.dataset.qeMove.split(":").map(Number);
      const j = i + dir;
      if (j < 0 || j >= d.sections.length) return;
      [d.sections[i], d.sections[j]] = [d.sections[j], d.sections[i]];
      renderQuickCopy(); return;
    }
    if (t.dataset.qeDel) {
      qcReadDraft();
      const i = +t.dataset.qeDel;
      if (d.sections[i].lines.length && !confirm(`Delete the section "${d.sections[i].title}" and its ${d.sections[i].lines.length} lines?`)) return;
      d.sections.splice(i, 1); renderQuickCopy(); return;
    }
    const q = t.dataset.qe;
    if (q === "add-sec") { qcReadDraft(); d.sections.push({ title: "", lines: [] }); renderQuickCopy(); const ins = app.querySelectorAll("[data-qe-title]"); if (ins.length) ins[ins.length - 1].focus(); return; }
    if (q === "cancel") { qc.draft = null; renderQuickCopy(); return; }
    if (q === "restore") {
      const def = qc.defaults.categories.find((c) => c.id === d._origId);
      if (def && confirm(`Replace the ${d.name} lines with the built-in defaults? Your edits to this scenario will be lost once you save.`)) {
        qc.draft = Object.assign(JSON.parse(JSON.stringify(def)), { _origId: d._origId }); renderQuickCopy();
      }
      return;
    }
    if (q === "delete-cat") {
      if (!confirm(`Delete the ${d.name} scenario and all its lines for everyone?`)) return;
      await qcSave(qcCats().filter((c) => c.id !== d._origId), `${d.name} deleted`);
      return;
    }
    if (q === "save") {
      qcReadDraft();
      if (!d.name.trim()) { showToast("Give the scenario a name first", true); return; }
      d.sections = d.sections.filter((x) => x.title.trim() || x.lines.length).map((x) => Object.assign({ title: x.title.trim() || "Untitled", lines: x.lines }, x.when ? { when: x.when } : {}));
      const slugged = d._origId || d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const next = d._origId
        ? qcCats().map((c) => (c.id === d._origId ? Object.assign({}, d, { id: d._origId }) : c))
        : qcCats().concat([Object.assign({}, d, { id: slugged })]);
      if (await qcSave(next)) { qc.cat = d._origId || slugged; renderQuickCopy(); }
      return;
    }
  });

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
  const lbValue = (r) => (lb.metric === "fines" ? r.fines : lb.metric === "warnings" ? r.warnings : r.total);
  const lbFmt = (v) => (lb.metric === "fines" ? plural(v, "fine") : lb.metric === "warnings" ? plural(v, "warning") : usd(v));
  const isWarn = () => lb.metric === "warnings";
  // "40% of stops": the share of an officer's traffic stops that ended in a written warning.
  const discText = (r) => (r.discretion == null ? "" : `${r.discretion}% of stops`);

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
    if (!mine && isWarn()) {
      const first = rows[0];
      return `<div class="lb-standing"><span class="ls-ico">${icon("ticket")}</span><div>
        <strong>You haven't logged a written warning ${esc(when)}.</strong>
        <span>${first ? `${esc(first.name)} leads with ${lbFmt(lbValue(first))}. ` : ""}Use Copy &amp; Log on the Warnings tab of the <a href="#/citations">Citation Generator</a> and it shows up here.</span>
      </div></div>`;
    }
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
      <strong>${isWarn()
        ? `You're ${ordinal(mine.pos)} ${esc(when)} with ${plural(mine.warnings, "written warning")}${mine.discretion != null ? `, ${mine.discretion}% of your traffic stops` : ""}.`
        : `You're ${ordinal(mine.pos)} ${esc(when)} with ${usd(mine.total)} from ${plural(mine.fines, "fine")}.`}</strong>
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
        <div class="pod-value">${isWarn() ? num(r.warnings) : lb.metric === "fines" ? num(r.fines) : usd(r.total)}</div>
        <div class="pod-label">${isWarn() ? (r.warnings === 1 ? "written warning" : "written warnings") : lb.metric === "fines" ? (r.fines === 1 ? "fine issued" : "fines issued") : "in fines"}</div>
        <div class="pod-meta">${isWarn() ? `${discText(r) || "No citations"} · ${plural(r.citations, "citation stop")}` : `${lb.metric === "fines" ? usd(r.total) : plural(r.fines, "fine")} · ${plural(r.reports, "report")}`}</div>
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
          <th class="num ${isWarn() ? "sorted" : "hide-sm"}">Warnings</th>
          <th class="num hide-sm">Reports</th><th class="num hide-sm">Avg fine</th><th class="hide-md">Most cited</th>
        </tr></thead>
        <tbody>${rows.map((r) => `
          <tr class="${r.me ? "is-me" : ""}">
            <td class="c-pos"><span class="pos p${r.pos <= 3 ? r.pos : "x"}">${r.pos}</span></td>
            ${showMv ? `<td class="c-mv">${movement(r)}</td>` : ""}
            <td><div class="lb-officer">${officerCell(r)}</div>
              <div class="lb-bar"><i style="width:${Math.max(2, (lbValue(r) / lead) * 100).toFixed(1)}%"></i></div></td>
            <td class="num">${num(r.fines)}</td>
            <td class="num strong">${usd(r.total)}${r.carry ? `<small title="Starting total set by an admin. Reports filed after it add on top.">from ${usd(r.carry)} starting total</small>` : ""}</td>
            <td class="num ${isWarn() ? "strong" : "hide-sm"}">${num(r.warnings)}${r.warnings && discText(r) ? `<small title="Share of this officer's traffic stops (citations and warnings) that ended in a written warning">${esc(discText(r))}</small>` : ""}</td>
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
    const metricSeg = [["total", "Total fines ($)"], ["fines", "Number of fines"], ["warnings", "Warnings"]]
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
          <div class="lb-kpi"><span>Written warnings</span><b>${num(t.warnings)}</b>${delta(t.warnings || 0, p && p.warnings)}${t.warnings ? `<div class="kpi-delta">${Math.round((t.warnings / (t.warnings + t.citations)) * 100)}% of traffic stops</div>` : ""}</div>
          <div class="lb-kpi"><span>Officers on the board</span><b>${num(t.officers)}<small> of ${num(t.roster)}</small></b><div class="kpi-delta">${t.fines ? "Avg " + usd((t.reportTotal != null ? t.reportTotal : t.total) / t.fines) + " per fine" : "&nbsp;"}</div></div>
        </div>
        ${lbStanding()}
        ${d.rows.length ? podium(d.rows) + lbTable(d.rows) : `
          <section class="panel lb-empty">
            <div class="build-art">${icon("trophy")}</div>
            <h2>No ${isWarn() ? "written warnings" : "fines"} ${d.isCurrent ? esc(LB_UNIT[d.period]) + " yet" : "in this period"}</h2>
            <p>${isWarn()
              ? (d.isCurrent ? "The first officer to log a written warning takes the top spot." : "Nobody logged a written warning in this period.")
              : (d.isCurrent ? "The first officer to generate a citation or parking ticket takes the top spot." : "Nobody generated a citation or parking ticket in this period.")}</p>
            ${d.isCurrent ? `<a class="btn primary" href="#/citations">Open the Citation Generator</a>` : ""}
          </section>`}
        ${d.idle.length ? `<section class="lb-idle"><div class="lb-idle-head">No ${isWarn() ? "warnings" : "reports"} ${d.isCurrent ? esc(LB_UNIT[d.period]) : "in this period"} <em>${d.idle.length}</em></div>
          <div class="lb-idle-list">${d.idle.map((r) => `<span class="idle-chip${r.me ? " is-me" : ""}"><span class="avatar sm">${esc(initials(r.name))}</span>${esc(r.name)}</span>`).join("")}</div></section>` : ""}
        <p class="lb-foot">Updated ${esc(agoText(d.generatedAt))}. Counts every citation and parking ticket generated in the Citation Generator, plus written warnings logged with Copy &amp; Log, by the stop's date and time (server time). Warnings carry no fines, so they only count on the Warnings board. ${d.period === "all" && t.carry ? `All time includes officers' starting totals (everything up to when the total was set); reports filed after that add on top. ` : ""}${d.period !== "all" ? "Days, weeks and months reset at 4 AM Eastern time, so a report at 2 AM still counts for the day before. " : ""}Editing or deleting a report there updates the board.</p>`;
    }

    app.innerHTML = `
      <section class="hero lb-hero">
        <div class="hero-text">
          <div class="eyebrow"><span class="dot"></span>Traffic Division · Leaderboard</div>
          ${isWarn()
            ? `<h1>Not every stop <span class="accent">needs a ticket.</span></h1>
          <p>Written warnings logged by every officer on the hub, with the share of their traffic stops that ended in one.</p>`
            : `<h1>Who's writing <span class="accent">the most paper?</span></h1>
          <p>Fines issued by every officer on the hub, ranked by ${lb.metric === "fines" ? "how many fines they've written" : "total dollars issued"}.</p>`}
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

  // Send a message to every open tool (e.g. the generator reloading edited narratives).
  function broadcast(msg) {
    Object.values(frames).forEach((f) => {
      try { f.contentWindow.postMessage(msg, location.origin); } catch (e) { /* not loaded yet */ }
    });
  }

  // Tabs across the top of the admin pages.
  function adminTabs(active) {
    return `<nav class="qc-tabs admin-tabs">
      <a class="chip${active === "accounts" ? " active" : ""}" href="#/admin">${icon("users")}Accounts</a>
      <a class="chip${active === "narratives" ? " active" : ""}" href="#/admin/narratives">${icon("doc")}Citation narratives</a>
    </nav>`;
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
      acts.push(`<button class="btn sm" data-admin="set-carryover" data-user="${esc(u.username)}" data-carry="${u.carryover || 0}" title="Their all-time total as of now; later reports add on top">${u.carryover ? "All-time total " + usd(u.carryover) : "Set all-time total"}</button>`);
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

    app.innerHTML = adminTabs("accounts") + pageHead("users", "Account management", "Approve new FTOs, manage admins, reset passwords and remove accounts.") + notice + `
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
    "reset-leaderboard": (u) => `Clear ${u}'s leaderboard? Every report they've synced so far stops counting. Their all-time carry-over is removed too. Their reports in the Citation Generator aren't touched, and new reports they write will count.`,
  };

  async function adminAction(action, username, extra) {
    if (CONFIRM[action] && !window.confirm(CONFIRM[action](username))) return;
    const r = await postJSON("/api/admin", Object.assign({ action, username }, extra || {}));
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
    const onCases = h.startsWith("#/cases");
    if (!onCases && window.LSPDCases) window.LSPDCases.leave();
    const onGrill = h.startsWith("#/grill");
    if (!onGrill && window.LSPDGrill) window.LSPDGrill.leave();
    if (h !== "#/admin/narratives" && window.LSPDNarratives) window.LSPDNarratives.leave();
    if (onCases) { if (window.LSPDCases) window.LSPDCases.render(h, scrollTop); }
    else if (onGrill) { if (window.LSPDGrill) window.LSPDGrill.render(h, scrollTop); }
    else if (h === "#/admin") renderAdmin();
    else if (h === "#/admin/narratives" && window.LSPDNarratives) window.LSPDNarratives.render();
    else if (h === "#/account" && me) renderAccount();
    else if (id) renderDetail(id);
    else if (h === "#/ftp") renderGrid();
    else if (h === "#/quickcopy") renderQuickCopy();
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
    if (adm && adm.dataset.admin === "set-carryover") {
      const v = window.prompt(`All-time total for ${adm.dataset.user} as of right now, including reports already on the board. Reports filed after this add on top. Only the All time board uses it. Enter 0 to remove it.`, adm.dataset.carry || "0");
      if (v !== null) adminAction("set-carryover", adm.dataset.user, { amount: v });
      return;
    }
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
      const onList = h === "#/" || h === "#" || h === "#/ftp" || h.startsWith("#/cases") || h.startsWith("#/grill");
      if (!onList && searchInput.value.trim()) {
        location.hash = h.startsWith("#/ftp") ? "#/ftp" : "#/";
      } else {
        render(false);
      }
    }, 120);
  });

  document.addEventListener("keydown", (e) => {
    const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    // "/" jumps to search, but only when you're not already typing in a field
    // (lines like "/me ..." in the Quick Copy editor need the slash).
    if (e.key === "/" && !typing(document.activeElement) && !e.ctrlKey && !e.metaKey && !e.altKey) {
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

  // ---------- bridge for tools in their own files (cases.js) ----------
  window.LSPDHub = {
    app, searchInput, icon, esc, hl, setCrumbs, api, postJSON, showToast, copy, fmtDate, tcStyle, toolById, profileComplete, broadcast, adminTabs,
    getMe: () => me,
  };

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
