// LSPD Hub: Case Board
// Each officer's own investigation cases, saved to their account through /api/cases.
// Routes (app.js hands every "#/cases..." hash to render() below):
//   #/cases                 the case list
//   #/cases/<id>            a case (Overview)
//   #/cases/<id>/<view>     timeline | people | vehicles | evidence | places | board | report
//
// A case is one JSON document:
//   { title, number, type, incidentLabel, location, occurredAt, status: "active"|"closed", summary,
//     people:   [{ id, name, role, status, alias, dob, phone, address, affiliation, description, charges, notes, media[], statements[] }],
//     vehicles: [{ id, model, color, plate, status, owner, description, notes, media[] }],
//     evidence: [{ id, exhibit, kind, title, foundAt, collectedAt, collectedBy, status, description, notes, media[] }],
//     places:   [{ id, name, kind, address, description, notes, media[] }],
//     events:   [{ id, at, approx, kind, text, details, refs[], unrefs[], created }],   the timeline
//     links:    [{ id, a, b, label }],        "a <label> b", e.g. John Doe "Driver of" Buffalo
//     leads:    [{ id, text, done }],
//     nextExhibit, report: { kind, arrestee, only, format, style, sec{} } }
// statements[]: { id, at, by, text, link }. media[]: { id, kind: "upload", mid } or { id, kind: "url", url }.
// Times are server time (UTC) as "YYYY-MM-DDTHH:MM", shown as "15/DEC/2026 14:32" like the reports.

(function () {
  "use strict";

  const hub = () => window.LSPDHub;
  const esc = (s) => hub().esc(s == null ? "" : String(s));
  const icon = (n) => hub().icon(n);
  const toast = (m, err) => hub().showToast(m, err);
  const nl = (s) => esc(s).replace(/\n/g, "<br>");
  const $ = (sel, root) => (root || document).querySelector(sel);

  // ---------- constants ----------
  const ROLES = [
    { id: "suspect", label: "Suspect", plural: "Suspects", rgb: "248, 113, 113" },
    { id: "victim", label: "Victim", plural: "Victims", rgb: "251, 146, 60" },
    { id: "witness", label: "Witness", plural: "Witnesses", rgb: "96, 165, 250" },
    { id: "poi", label: "Person of interest", plural: "Persons of interest", rgb: "251, 191, 36" },
    { id: "officer", label: "Officer", plural: "Officers", rgb: "167, 139, 250" },
    { id: "other", label: "Other", plural: "Others", rgb: "161, 161, 170" },
  ];
  const roleOf = (id) => ROLES.find((r) => r.id === id) || ROLES[ROLES.length - 1];
  const PERSON_STATUS = ["Unknown", "Outstanding", "Detained", "In custody", "Released", "Injured", "Hospitalized", "Deceased", "Cooperative", "Uncooperative"];
  const VEHICLE_STATUS = ["Unknown", "Outstanding", "Located", "Impounded", "Released"];
  const EVIDENCE_STATUS = ["Collected", "Booked into property", "At lab", "Results back", "Released"];
  const EVIDENCE_TYPES = ["Firearm", "Shell casing", "Projectile", "Blood or DNA", "Fingerprint", "Weapon", "Narcotics", "Clothing", "Phone or electronics", "Document", "Photo", "Video footage", "Other"];
  const PLACE_KINDS = ["Scene", "Residence", "Business", "Hospital", "Other"];
  const CASE_TYPES = ["Homicide", "Attempted murder", "Shooting", "Assault with a deadly weapon", "Robbery", "Burglary", "Kidnapping", "Narcotics", "Pursuit", "Traffic collision", "Missing person", "Other"];
  const LINK_LABELS = ["Associate of", "Family of", "Partner of", "Owner of", "Driver of", "Passenger in", "Shot", "Assaulted", "Robbed", "Witnessed", "Identified", "Seen at", "Lives at", "Works at", "Fled in", "Fled to", "Found at", "Recovered from", "Belongs to", "Used by", "Matches", "Linked to"];
  const EVENT_KINDS = [
    { id: "note", label: "General", rgb: "45, 212, 191" },
    { id: "incident", label: "Incident", rgb: "248, 113, 113" },
    { id: "police", label: "Police action", rgb: "96, 165, 250" },
    { id: "info", label: "Information", rgb: "251, 191, 36" },
  ];
  const kindOf = (id) => EVENT_KINDS.find((k) => k.id === id) || EVENT_KINDS[0];
  // Signal colors for statuses: bad (red), warn (amber), good (green), dead (gray, struck), muted.
  const TONE = {
    Outstanding: "bad", Uncooperative: "bad", Detained: "warn", Injured: "warn", Hospitalized: "warn", "At lab": "warn",
    "In custody": "good", Cooperative: "good", Located: "good", Impounded: "good", "Booked into property": "good", "Results back": "good",
    Deceased: "dead",
  };
  const TYPES = {
    person: { list: "people", label: "Person", plural: "People", icon: "user", add: "Add person" },
    vehicle: { list: "vehicles", label: "Vehicle", plural: "Vehicles", icon: "car", add: "Add vehicle" },
    evidence: { list: "evidence", label: "Evidence", plural: "Evidence", icon: "evidence", add: "Add evidence" },
    place: { list: "places", label: "Place", plural: "Places", icon: "pin", add: "Add place" },
  };
  const TYPE_KEYS = Object.keys(TYPES);
  const VIEWS = [
    ["overview", "Overview", "grid"], ["timeline", "Timeline", "clock"], ["people", "People", "users"], ["vehicles", "Vehicles", "car"],
    ["evidence", "Evidence", "evidence"], ["places", "Places", "pin"], ["board", "Board", "board"], ["report", "Report", "doc"],
  ];
  const VIEW_TYPE = { people: "person", vehicles: "vehicle", evidence: "evidence", places: "place" };

  // Editable fields per type. wide = full row; when() hides a field unless it applies.
  const FIELDS = {
    person: [
      { k: "name", label: "Name", ph: "First Last, or Unknown male 1", req: true, wide: true },
      { k: "role", label: "Role", type: "role", wide: true },
      { k: "status", label: "Status", type: "select", opts: PERSON_STATUS },
      { k: "alias", label: "Alias or nickname" },
      { k: "dob", label: "DOB or age", ph: "e.g. 04/MAR/1996 or mid 20s" },
      { k: "phone", label: "Phone" },
      { k: "address", label: "Address" },
      { k: "affiliation", label: "Affiliation", ph: "Gang, crew or employer" },
      { k: "description", label: "Description", type: "textarea", ph: "Height, build, clothing, tattoos, injuries", wide: true },
      { k: "charges", label: "Charges", type: "textarea", ph: "One charge per line", wide: true, when: (d) => d.role === "suspect" },
      { k: "notes", label: "Notes", type: "textarea", wide: true },
    ],
    vehicle: [
      { k: "model", label: "Make and model", ph: "e.g. Bravado Buffalo S" },
      { k: "color", label: "Color", ph: "e.g. Black" },
      { k: "plate", label: "Plate", ph: "e.g. 12ABC345", plate: true },
      { k: "status", label: "Status", type: "select", opts: VEHICLE_STATUS },
      { k: "owner", label: "Registered owner", wide: true },
      { k: "description", label: "Description", type: "textarea", ph: "Damage, tint, rims, anything that stands out", wide: true },
      { k: "notes", label: "Notes", type: "textarea", wide: true },
    ],
    evidence: [
      { k: "exhibit", label: "Exhibit", ph: "E-1" },
      { k: "kind", label: "Type", type: "select", opts: EVIDENCE_TYPES },
      { k: "title", label: "What is it", ph: "e.g. 9mm shell casings x3", req: true, wide: true },
      { k: "foundAt", label: "Where it was found", ph: "e.g. Sidewalk outside the 24/7, Grove Street", wide: true },
      { k: "collectedAt", label: "Collected (server time)", type: "datetime" },
      { k: "collectedBy", label: "Collected by" },
      { k: "status", label: "Status", type: "select", opts: EVIDENCE_STATUS },
      { k: "description", label: "Description", type: "textarea", wide: true },
      { k: "notes", label: "Notes", type: "textarea", wide: true },
    ],
    place: [
      { k: "name", label: "Name", ph: "e.g. 24/7 on Grove Street", req: true, wide: true },
      { k: "kind", label: "Type", type: "select", opts: PLACE_KINDS },
      { k: "address", label: "Address or area", ph: "e.g. Grove Street, Davis" },
      { k: "description", label: "Description", type: "textarea", wide: true },
      { k: "notes", label: "Notes", type: "textarea", wide: true },
    ],
  };
  const CASE_FIELDS = [
    { k: "title", label: "Case title", ph: "e.g. Grove Street shooting", req: true, wide: true },
    { k: "number", label: "Case number", ph: "Optional" },
    { k: "type", label: "Type", list: "cbTypes", ph: "e.g. Homicide" },
    { k: "location", label: "Location", ph: "e.g. Grove Street, Davis", wide: true },
    { k: "occurredAt", label: "When it happened (server time)", type: "datetime" },
    { k: "incidentLabel", label: "Incident for evidence labels", ph: "e.g. Homicide x4", hint: "Used in labels like 15/DEC/2026 14:30 | Grove Street | Homicide x4" },
  ];

  // ---------- state ----------
  const S = {
    list: null, listErr: null, listLoading: false, listFilter: "active",
    id: null, doc: null, version: 0, loadErr: null, loading: false,
    dirty: false, saving: false, again: false, saveErr: null, conflict: false, savedAt: 0,
    stack: [], // drawer history (entity ids); the last one is shown
    modal: null,
    light: null, // { items, i }
    focus: null, boardEvents: true, // board
    tlFilter: "",
    trace: null, // { from, to }
  };
  let saveTimer = null, retryTimer = null;

  // ---------- small helpers ----------
  const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const p2 = (n) => String(n).padStart(2, "0");
  const nowStamp = () => new Date().toISOString().slice(0, 16);
  const parseStamp = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || "");
    return m ? { y: m[1], mo: +m[2], d: m[3], h: m[4], mi: m[5] } : null;
  };
  const fmtDay = (s) => { const p = parseStamp(s); return p ? `${p.d}/${MON[p.mo - 1]}/${p.y}` : ""; };
  const fmtTime = (s) => { const p = parseStamp(s); return p ? `${p.h}:${p.mi}` : ""; };
  const fmtStamp = (s) => (parseStamp(s) ? `${fmtDay(s)} ${fmtTime(s)}` : "");
  // "17:30", "1730" or "9:05" -> "17:30" / "09:05"; null if it isn't a 24 hour time.
  function readTime(v) {
    const m = /^(\d{1,2}):?(\d{2})$/.exec(String(v || "").trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return `${p2(+m[1])}:${m[2]}`;
  }
  const nowHM = () => nowStamp().slice(11, 16);
  const uid = (p) => p + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const initials = (n) => (n || "?").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

  function ago(iso) {
    if (!iso) return "";
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function statusChip(s) {
    if (!s || s === "Unknown") return "";
    return `<span class="cb-status ${TONE[s] || "muted"}">${esc(s)}</span>`;
  }

  // ---------- case data ----------
  function blankCase() {
    return { title: "", number: "", type: "", incidentLabel: "", location: "", occurredAt: nowStamp(), status: "active", summary: "",
      people: [], vehicles: [], evidence: [], places: [], events: [], links: [], leads: [], nextExhibit: 1 };
  }

  function normalize(d) {
    ["people", "vehicles", "evidence", "places", "events", "links", "leads"].forEach((k) => { if (!Array.isArray(d[k])) d[k] = []; });
    d.people.forEach((p) => { p.media = p.media || []; p.statements = p.statements || []; p.role = p.role || "other"; p.status = p.status || "Unknown"; });
    ["vehicles", "evidence", "places"].forEach((k) => d[k].forEach((x) => { x.media = x.media || []; }));
    d.events.forEach((e) => { e.refs = e.refs || []; e.unrefs = e.unrefs || []; });
    if (!d.nextExhibit) d.nextExhibit = d.evidence.length + 1;
    d.report = Object.assign({ kind: "investigation", arrestee: "", only: false, format: "plain", style: "prose" }, d.report || {});
    d.report.sec = Object.assign({ summary: true, narrative: true, persons: true, vehicles: true, statements: true, evidence: true, outstanding: true }, d.report.sec || {});
    return d;
  }

  const listOf = (t) => S.doc[TYPES[t].list];
  function find(id) {
    if (!S.doc || !id) return null;
    for (const t of TYPE_KEYS) {
      const e = listOf(t).find((x) => x.id === id);
      if (e) return { t, e };
    }
    return null;
  }
  const allEntities = () => TYPE_KEYS.flatMap((t) => listOf(t).map((e) => ({ t, e })));

  function nameOf(t, e) {
    if (t === "person") return e.name || "Unnamed person";
    if (t === "vehicle") return [e.color, e.model].filter(Boolean).join(" ") || (e.plate ? "Vehicle" : "Unknown vehicle");
    if (t === "evidence") return e.title || "Evidence";
    return e.name || "Unnamed place";
  }
  // Longer name for chips and pickers: plates and exhibit numbers included.
  function labelOf(t, e) {
    if (t === "vehicle" && e.plate) return `${nameOf(t, e)} (${e.plate})`;
    if (t === "evidence" && e.exhibit) return `${e.exhibit} ${nameOf(t, e)}`;
    return nameOf(t, e);
  }
  function subOf(t, e) {
    if (t === "person") return [roleOf(e.role).label, e.alias ? `"${e.alias}"` : "", e.dob].filter(Boolean).join(" · ");
    if (t === "vehicle") return [e.plate, e.owner ? `Owner: ${e.owner}` : ""].filter(Boolean).join(" · ");
    if (t === "evidence") return [e.exhibit, e.kind, e.foundAt].filter(Boolean).join(" · ");
    return [e.kind, e.address].filter(Boolean).join(" · ");
  }
  const rgbOf = (t, e) => (t === "person" ? roleOf(e.role).rgb : t === "vehicle" ? "56, 189, 248" : t === "evidence" ? "192, 132, 252" : "52, 211, 153");

  function sortedEvents() {
    return S.doc.events.slice().sort((a, b) => (a.at || "").localeCompare(b.at || "") || (a.created || 0) - (b.created || 0));
  }
  const eventsOf = (id) => sortedEvents().filter((ev) => ev.refs.includes(id));

  function connectionsOf(id) {
    return S.doc.links.filter((l) => l.a === id || l.b === id).map((l) => {
      const other = find(l.a === id ? l.b : l.a);
      return other ? { link: l, out: l.a === id, other } : null;
    }).filter(Boolean);
  }

  // Everything tied to an item: direct connections, and (optionally) anything in the same timeline event.
  function tiesOf(id, withEvents) {
    const ties = new Map();
    connectionsOf(id).forEach((c) => { if (!ties.has(c.other.e.id)) ties.set(c.other.e.id, { id: c.other.e.id, kind: "link", label: c.out ? c.link.label : `${c.link.label.toLowerCase()} this` }); });
    if (withEvents) {
      eventsOf(id).forEach((ev) => ev.refs.forEach((r) => {
        if (r !== id && !ties.has(r) && find(r)) ties.set(r, { id: r, kind: "event", label: `Same event, ${fmtTime(ev.at)}` });
      }));
    }
    return [...ties.values()];
  }

  // Shortest chain between two items over connections and shared timeline events.
  function tracePath(from, to) {
    const adj = new Map();
    const add = (a, b, via) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push({ to: b, via }); };
    S.doc.links.forEach((l) => { add(l.a, l.b, { label: l.label }); add(l.b, l.a, { label: `${l.label.toLowerCase()} (reverse)`, rev: l.label }); });
    S.doc.events.forEach((ev) => {
      const refs = ev.refs.filter((r) => find(r));
      refs.forEach((a) => refs.forEach((b) => { if (a !== b) add(a, b, { ev }); }));
    });
    const prev = new Map([[from, null]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === to) break;
      (adj.get(cur) || []).forEach((n) => { if (!prev.has(n.to)) { prev.set(n.to, { from: cur, via: n.via }); queue.push(n.to); } });
    }
    if (!prev.has(to)) return null;
    const steps = [];
    let cur = to;
    while (cur !== from) { const p = prev.get(cur); steps.unshift({ id: cur, via: p.via, from: p.from }); cur = p.from; }
    return steps;
  }

  // Words in a sentence that name something already in the case (names, aliases, plates, places, exhibits).
  function mentionKeys(t, e) {
    const keys = [];
    if (t === "person") {
      keys.push(e.name, e.alias);
      const last = (e.name || "").trim().split(/\s+/).slice(1).join(" ");
      if (last.length >= 4 && !/^unknown/i.test(e.name || "") && S.doc.people.filter((p) => (p.name || "").toLowerCase().endsWith(last.toLowerCase())).length === 1) keys.push(last);
    } else if (t === "vehicle") keys.push(e.plate, (e.model || "").length >= 5 ? e.model : "");
    else if (t === "evidence") keys.push(e.exhibit);
    else keys.push(e.name);
    return keys.filter((k) => k && k.trim().length >= 3);
  }
  function mentionsIn(text) {
    const hay = (text || "").toLowerCase();
    const out = [];
    allEntities().forEach(({ t, e }) => {
      if (mentionKeys(t, e).some((k) => new RegExp(`(^|[^a-z0-9])${reEsc(k.trim().toLowerCase())}(?![a-z0-9])`).test(hay))) out.push(e.id);
    });
    return out;
  }

  function deleteEntity(id) {
    const f = find(id);
    if (!f) return;
    const list = listOf(f.t);
    list.splice(list.indexOf(f.e), 1);
    S.doc.links = S.doc.links.filter((l) => l.a !== id && l.b !== id);
    S.doc.events.forEach((ev) => { ev.refs = ev.refs.filter((r) => r !== id); ev.unrefs = ev.unrefs.filter((r) => r !== id); });
    if (S.doc.report.arrestee === id) S.doc.report.arrestee = "";
    if (S.focus === id) S.focus = null;
    S.stack = S.stack.filter((x) => x !== id);
  }

  function evidenceLabel(e) {
    const d = S.doc;
    return [fmtStamp(e.collectedAt || d.occurredAt) || "DATE TIME", (e.foundAt || d.location || "LOCATION").trim(), (d.incidentLabel || d.type || "INCIDENT").trim()].join(" | ");
  }

  // ---------- media ----------
  function safeUrl(u) {
    try { const x = new URL(String(u).trim()); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; }
  }
  function mediaInfo(m) {
    if (m.kind === "upload") {
      const full = `/api/cases?action=media&id=${encodeURIComponent(m.mid)}`;
      return { type: "image", thumb: full + "&size=thumb", full, href: full, upload: true };
    }
    const url = safeUrl(m.url);
    if (!url) return { type: "link", href: null, host: "Link" };
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    let yt = null;
    if (host === "youtu.be") yt = u.pathname.slice(1).split("/")[0];
    else if (/(^|\.)youtube\.com$/.test(host)) yt = u.searchParams.get("v") || (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/) || [])[1];
    if (yt && /^[\w-]{6,}$/.test(yt)) return { type: "video", thumb: `https://img.youtube.com/vi/${yt}/hqdefault.jpg`, embed: `https://www.youtube.com/embed/${yt}`, href: url, host: "YouTube" };
    if (host === "streamable.com") {
      const sid = (u.pathname.match(/^\/(?:e\/)?(\w+)/) || [])[1];
      if (sid) return { type: "video", thumb: null, embed: `https://streamable.com/e/${sid}`, href: url, host: "Streamable" };
    }
    if (host === "imgur.com" && /^\/\w{5,8}$/.test(u.pathname)) { const full = `https://i.imgur.com${u.pathname}.png`; return { type: "image", thumb: full, full, href: url, host }; }
    if (/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(u.pathname)) return { type: "image", thumb: url, full: url, href: url, host };
    return { type: "link", href: url, host };
  }

  function thumbHTML(m, editing) {
    const info = mediaInfo(m);
    const inner = info.thumb
      ? `<img src="${esc(info.thumb)}" alt="" loading="lazy">`
      : `<span class="cb-thumb-ico">${icon(info.type === "video" ? "film" : "link")}<small>${esc(info.host || "")}</small></span>`;
    const play = info.type === "video" ? `<span class="cb-thumb-play">${icon("film")}</span>` : "";
    const body = editing || info.type !== "link"
      ? `<button type="button" class="cb-thumb-btn" ${editing ? "tabindex=\"-1\"" : `data-cb="view-media" data-mid="${esc(m.id)}"`} title="${esc(info.type === "link" ? info.href || "" : "View")}">${inner}${play}</button>`
      : `<a class="cb-thumb-btn" href="${esc(info.href || "#")}" target="_blank" rel="noopener noreferrer" title="${esc(info.href || "")}">${inner}</a>`;
    return `<div class="cb-thumb ${info.type}">${body}${editing ? `<button type="button" class="cb-thumb-x" data-cb="media-rm" data-mid="${esc(m.id)}" title="Remove">${icon("x")}</button>` : ""}</div>`;
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 2000); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't an image the browser can read.")); };
      img.src = url;
    });
  }
  function drawJpeg(img, max, q) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    x.fillStyle = "#000"; x.fillRect(0, 0, w, h);
    x.drawImage(img, 0, 0, w, h);
    return { data: c.toDataURL("image/jpeg", q).split(",")[1], w, h };
  }
  async function shrink(file) {
    const img = await loadImage(file);
    let r = drawJpeg(img, 1920, 0.85);
    if (r.data.length > 1600000) r = drawJpeg(img, 1600, 0.78);
    if (r.data.length > 2000000) r = drawJpeg(img, 1280, 0.7);
    const t = drawJpeg(img, 420, 0.72);
    return { data: r.data, thumb: t.data, w: r.w, h: r.h };
  }

  async function uploadFiles(files) {
    const m = S.modal;
    if (!m || !m.draft || !m.draft.media) return;
    for (const f of files) {
      if (!/^image\//.test(f.type)) { toast("Only images can be uploaded. Add videos as a link.", true); continue; }
      m.uploading = (m.uploading || 0) + 1;
      if (S.modal === m) drawModal();
      try {
        const img = await shrink(f);
        const r = await hub().postJSON("/api/cases?action=upload", { caseId: S.id, mime: "image/jpeg", data: img.data, thumb: img.thumb, width: img.w, height: img.h });
        if (!r.ok) throw new Error(r.body.error || "The upload didn't go through.");
        m.draft.media.push({ id: uid("m_"), kind: "upload", mid: r.body.id });
      } catch (err) {
        toast(err.message || "Couldn't upload that image.", true);
      }
      m.uploading--;
      if (S.modal === m) drawModal();
    }
  }

  // ---------- saving ----------
  function touch() {
    if (!S.doc) return;
    S.dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
    paintSave();
  }

  async function save() {
    clearTimeout(saveTimer);
    if (S.saving) { S.again = true; return; }
    if (!S.dirty || S.conflict || !S.doc) return;
    S.saving = true; S.dirty = false; S.again = false;
    paintSave();
    const id = S.id;
    const r = await hub().postJSON("/api/cases?action=save", { id, base: S.version, data: S.doc });
    S.saving = false;
    if (id !== S.id) return;
    if (r.ok) {
      S.version = r.body.version; S.saveErr = null; S.savedAt = Date.now();
      S.list = null; // the list summary changed; refetch next time
    } else if (r.status === 409) {
      S.conflict = true;
      redraw();
    } else {
      S.dirty = true;
      S.saveErr = r.body.error || "Couldn't save. Retrying…";
      clearTimeout(retryTimer);
      if (r.status !== 400) retryTimer = setTimeout(save, 5000);
      else toast(S.saveErr, true);
    }
    paintSave();
    if (S.again && !S.conflict) save();
  }

  function paintSave() {
    const el = document.getElementById("cbSave");
    if (!el) return;
    let cls = "ok", text = "Saved";
    if (S.conflict) { cls = "err"; text = "Changed elsewhere"; }
    else if (S.saving || S.dirty) { cls = "busy"; text = "Saving…"; }
    else if (S.saveErr) { cls = "err"; text = "Not saved"; }
    el.className = `cb-save ${cls}`;
    el.innerHTML = `<i></i>${esc(text)}`;
    el.title = S.saveErr || (S.savedAt ? `Saved at ${new Date(S.savedAt).toLocaleTimeString()}` : "Everything is saved to your account");
  }

  window.addEventListener("beforeunload", (e) => {
    if (S.dirty || S.saving) { save(); e.preventDefault(); e.returnValue = ""; }
  });

  // ---------- loading ----------
  async function loadList() {
    S.listLoading = true;
    const r = await hub().api("/api/cases?action=list", { cache: "no-store" });
    S.listLoading = false;
    if (r.ok) { S.list = r.body.cases; S.listErr = null; } else S.listErr = r.body.error || "Couldn't load your cases.";
  }

  async function loadCase(id) {
    S.loading = true; S.loadErr = null;
    const r = await hub().api(`/api/cases?action=get&id=${encodeURIComponent(id)}`, { cache: "no-store" });
    S.loading = false;
    if (S.id !== id) return;
    if (!r.ok) { S.loadErr = r.body.error || "Couldn't open that case."; S.doc = null; return; }
    S.doc = normalize(r.body.case.data);
    S.version = r.body.case.version;
    S.conflict = false; S.saveErr = null; S.dirty = false;
  }

  // ---------- routing ----------
  function parse(hash) {
    const m = /^#\/cases(?:\/([\w-]+))?(?:\/(\w+))?/.exec(hash || "");
    const view = m && VIEWS.some((v) => v[0] === m[2]) ? m[2] : "overview";
    return { id: m && m[1], view };
  }

  async function render(hash, scrollTop) {
    const r = parse(hash);
    const search = hub().searchInput;
    if (!r.id) {
      closeOverlays();
      if (S.dirty) save();
      search.placeholder = "Search your cases";
      return renderList();
    }
    search.placeholder = "Search this case: names, plates, notes";
    if (S.id !== r.id) {
      if (S.dirty) await save();
      closeOverlays();
      Object.assign(S, { id: r.id, doc: null, focus: null, tlFilter: "", trace: null, stack: [] });
      hub().setCrumbs([["Dashboard", "#/"], ["Case Board", "#/cases"], ["Loading…"]], "Case Board");
      hub().app.innerHTML = `<p class="loading">Opening the case…</p>`;
      await loadCase(r.id);
      if (parse(location.hash).id !== r.id) return;
    }
    drawCase(r.view);
    if (scrollTop) window.scrollTo(0, 0);
  }

  const redraw = () => { if (S.doc && parse(location.hash).id === S.id) drawCase(parse(location.hash).view); };

  function closeOverlays() {
    S.stack = []; S.modal = null; S.light = null;
    drawDrawer(); drawModal(); drawLight();
  }

  function leave() {
    if (S.dirty) save();
    closeOverlays();
    const search = hub() && hub().searchInput;
    if (search) search.placeholder = "Search tools and checklist topics";
  }

  // ---------- case list ----------
  async function renderList() {
    const H = hub();
    H.setCrumbs([["Dashboard", "#/"], ["Case Board"]], "Case Board");
    if (!S.list && !S.listErr) {
      H.app.innerHTML = listHead() + `<p class="loading">Loading your cases…</p>`;
      await loadList();
      if (parse(location.hash).id || !location.hash.startsWith("#/cases")) return;
    }
    if (S.listErr) {
      H.app.innerHTML = listHead() + `<div class="notice err"><span>${esc(S.listErr)}</span><button class="btn" data-cb="list-retry">Try again</button></div>`;
      return;
    }
    const q = H.searchInput.value.trim().toLowerCase();
    const counts = { active: S.list.filter((c) => c.status !== "closed").length, closed: S.list.filter((c) => c.status === "closed").length, all: S.list.length };
    const shown = S.list.filter((c) => (S.listFilter === "all" || (S.listFilter === "closed" ? c.status === "closed" : c.status !== "closed"))
      && (!q || [c.title, c.meta.number, c.meta.type, c.meta.location].join(" ").toLowerCase().includes(q)));

    let body;
    if (!S.list.length) {
      body = `<section class="panel cb-empty-big">
        <div class="cb-empty-art">${icon("board")}</div>
        <h2>Open your first case</h2>
        <p>When a scene gets big, put it here. Everything lives in one calm place you can read top to bottom.</p>
        <ol class="cb-how">
          <li><b>1</b><span><strong>Log as it happens.</strong> Type what happened and press Enter. It's stamped with server time.</span></li>
          <li><b>2</b><span><strong>Add the pieces.</strong> People, vehicles, evidence and places, with photos and video links.</span></li>
          <li><b>3</b><span><strong>Tie it together.</strong> Click anything to see everything connected to it.</span></li>
          <li><b>4</b><span><strong>Write the report.</strong> The Report tab builds your narrative, exhibits and statements.</span></li>
        </ol>
        <button class="btn primary cb-btn" data-cb="new-case">${icon("plus")}New case</button>
      </section>`;
    } else {
      body = `<div class="cb-list-bar">
          <div class="seg">${[["active", "Open"], ["closed", "Closed"], ["all", "All"]].map(([k, l]) => `<button type="button" class="seg-btn${S.listFilter === k ? " on" : ""}" data-cb="list-filter" data-f="${k}">${l} <small>${counts[k]}</small></button>`).join("")}</div>
          <button class="btn primary cb-btn" data-cb="new-case">${icon("plus")}New case</button>
        </div>
        ${shown.length ? `<div class="cb-case-grid">${shown.map(caseCard).join("")}</div>`
          : `<div class="empty-mini">${q ? `No cases match "${esc(q)}".` : S.listFilter === "closed" ? "No closed cases yet." : "No open cases. Start one with New case."}</div>`}`;
    }
    H.app.innerHTML = listHead() + body;
  }

  function listHead() {
    return `<header class="detail-head cb-head-list">
      <span class="detail-icon">${icon("board")}</span>
      <div><div class="card-sec">Investigations</div><h1>Case Board</h1>
      <p>Keep every person, vehicle, piece of evidence and event from a complex scene in one place, see how they tie together, and build the report from it. Your cases are private to your account.</p></div>
    </header>`;
  }

  function caseCard(c) {
    const m = c.meta || {};
    const n = m.counts || {};
    const closed = c.status === "closed";
    const count = (ic, v, l) => `<span title="${esc(l)}">${icon(ic)}${v || 0}</span>`;
    return `<a class="cb-case-card${closed ? " closed" : ""}" href="#/cases/${esc(c.id)}">
      <div class="cb-cc-top"><span class="cb-cc-num">${esc(m.number || "No case number")}</span><span class="cb-pill ${closed ? "closed" : "open"}">${closed ? "Closed" : "Open"}</span></div>
      <h3>${esc(c.title)}</h3>
      <div class="cb-cc-meta">${[m.type, m.location, fmtStamp(m.occurredAt)].filter(Boolean).map(esc).join(" · ") || "No details yet"}</div>
      <div class="cb-cc-counts">${count("users", n.people, "People")}${count("car", n.vehicles, "Vehicles")}${count("evidence", n.evidence, "Evidence")}${count("clock", n.events, "Timeline events")}</div>
      <div class="cb-cc-foot">
        ${m.outstanding ? `<span class="cb-status bad">${plural(m.outstanding, "person", "people")} outstanding</span>` : ""}
        ${n.leads ? `<span class="cb-status warn">${plural(n.leads, "open lead")}</span>` : ""}
        <span class="cb-cc-when">Updated ${esc(ago(c.updatedAt))}</span>
      </div>
    </a>`;
  }

  // ---------- case page ----------
  function drawCase(view) {
    const H = hub();
    if (S.loadErr || !S.doc) {
      H.setCrumbs([["Dashboard", "#/"], ["Case Board", "#/cases"], ["Not found"]], "Case Board");
      H.app.innerHTML = `<div class="notice err"><span>${esc(S.loadErr || "Couldn't open that case.")}</span><a class="btn" href="#/cases">Back to cases</a></div>`;
      return;
    }
    const d = S.doc;
    H.setCrumbs([["Dashboard", "#/"], ["Case Board", "#/cases"], [d.title]], d.title);
    const q = H.searchInput.value.trim();
    const counts = { timeline: d.events.length, people: d.people.length, vehicles: d.vehicles.length, evidence: d.evidence.length, places: d.places.length };
    const base = `#/cases/${S.id}`;
    const closed = d.status === "closed";

    const head = `
      ${S.conflict ? `<div class="notice err"><span><strong>This case was changed in another tab or window.</strong> Reload to get the latest version. Changes made here since then won't be saved.</span><button class="btn sm" data-cb="reload-case">Reload case</button></div>` : ""}
      <header class="cb-case-head panel">
        <div class="cb-ch-main">
          <div class="cb-ch-eyebrow">${d.number ? `<span class="cb-ch-num">${esc(d.number)}</span>` : ""}<span class="cb-pill ${closed ? "closed" : "open"}">${closed ? "Closed" : "Open"}</span><span id="cbSave" class="cb-save"></span></div>
          <h1>${esc(d.title)}</h1>
          <div class="cb-ch-meta">
            ${d.type ? `<span>${icon("flag")}${esc(d.type)}</span>` : ""}
            ${d.location ? `<span>${icon("pin")}${esc(d.location)}</span>` : ""}
            ${d.occurredAt ? `<span>${icon("clock")}${esc(fmtStamp(d.occurredAt))}</span>` : ""}
            ${!d.type && !d.location ? `<button type="button" class="cb-link-btn" data-cb="edit-case">Add the type and location</button>` : ""}
          </div>
        </div>
        <div class="cb-ch-actions">
          <details class="cb-menu">
            <summary class="btn primary cb-btn">${icon("plus")}Add</summary>
            <div class="cb-menu-list">
              ${TYPE_KEYS.map((t) => `<button type="button" data-cb="add" data-t="${t}">${icon(TYPES[t].icon)}${esc(TYPES[t].label)}</button>`).join("")}
              <button type="button" data-cb="add-event">${icon("clock")}Timeline event</button>
              <button type="button" data-cb="add-lead">${icon("flag")}Lead or to-do</button>
            </div>
          </details>
          <button type="button" class="btn cb-btn" data-cb="edit-case">${icon("pencil")}Details</button>
          <details class="cb-menu right">
            <summary class="btn cb-icon-btn" title="More">${icon("more")}</summary>
            <div class="cb-menu-list">
              <button type="button" data-cb="toggle-closed">${icon(closed ? "refresh" : "check")}${closed ? "Reopen case" : "Close case"}</button>
              <button type="button" class="danger" data-cb="delete-case">${icon("trash")}Delete case</button>
            </div>
          </details>
        </div>
      </header>
      <nav class="cb-tabs">${VIEWS.map(([k, l, ic]) => `<a class="cb-tab${view === k && !q ? " on" : ""}" href="${k === "overview" ? base : `${base}/${k}`}">${icon(ic)}<span>${l}</span>${counts[k] ? `<em>${counts[k]}</em>` : ""}</a>`).join("")}</nav>`;

    let body;
    if (q) body = viewSearch(q);
    else if (view === "timeline") body = viewTimeline();
    else if (VIEW_TYPE[view]) body = viewList(VIEW_TYPE[view]);
    else if (view === "board") body = viewBoard();
    else if (view === "report") body = viewReport();
    else body = viewOverview();

    H.app.innerHTML = `<div class="cb-page">${head}<div class="cb-body">${body}</div></div>
      <datalist id="cbTypes">${CASE_TYPES.map((t) => `<option value="${esc(t)}">`).join("")}</datalist>`;
    paintSave();
    if (view === "board" && !q) setupBoard();
    autosize();
    if (S.stack.length) drawDrawer();
  }

  function autosize() {
    document.querySelectorAll("textarea.cb-auto").forEach((t) => { t.style.height = "auto"; t.style.height = Math.max(t.scrollHeight + 2, 96) + "px"; });
  }

  // A small, clickable tag for any person, vehicle, evidence or place.
  function chip(id, extra) {
    const f = find(id);
    if (!f) return "";
    const media = f.e.media && f.e.media.find((m) => mediaInfo(m).type === "image");
    const lead = media ? `<img src="${esc(mediaInfo(media).thumb)}" alt="">` : icon(TYPES[f.t].icon);
    return `<button type="button" class="cb-chip" data-cb="open" data-id="${esc(id)}" style="--rc:${rgbOf(f.t, f.e)}" title="${esc(subOf(f.t, f.e) || TYPES[f.t].label)}">${lead}<span>${esc(labelOf(f.t, f.e))}</span>${extra || ""}</button>`;
  }

  function logForm(compact) {
    return `<form class="cb-log${compact ? " compact" : ""}" data-cb-form="log" autocomplete="off">
      <div class="cb-log-row">
        <label class="cb-log-time" title="Server time, 24 hour. Leave it alone to use the time you press Log.">${icon("clock")}<input name="at" value="${esc(nowHM())}" maxlength="5" inputmode="numeric" autocomplete="off"><small>server</small></label>
        <input class="cb-log-text" name="text" placeholder="What happened? e.g. Shots fired reported at Grove Street, 4 down" maxlength="600">
        <button class="btn primary cb-btn" type="submit">${icon("plus")}Log</button>
      </div>
      <small class="cb-log-hint">Press Enter to log it. Times are server time. Anyone or anything you've already added gets linked when you name it.</small>
    </form>`;
  }

  function eventRow(ev, opts = {}) {
    const k = kindOf(ev.kind);
    return `<li class="cb-ev" style="--k:${k.rgb}">
      <div class="cb-ev-time"><b>${esc(fmtTime(ev.at))}</b>${ev.approx ? `<small>approx.</small>` : ""}</div>
      <div class="cb-ev-dot"></div>
      <div class="cb-ev-body">
        <div class="cb-ev-text">${esc(ev.text)}${k.id !== "note" ? `<span class="cb-ev-kind">${esc(k.label)}</span>` : ""}</div>
        ${ev.details && !opts.compact ? `<div class="cb-ev-details">${nl(ev.details)}</div>` : ""}
        ${ev.refs.length ? `<div class="cb-chips">${ev.refs.map((r) => chip(r)).join("")}</div>` : ""}
      </div>
      <button type="button" class="cb-icon-btn ghost" data-cb="edit-event" data-id="${esc(ev.id)}" title="Edit">${icon("pencil")}</button>
    </li>`;
  }

  // ---------- Overview ----------
  function viewOverview() {
    const d = S.doc;
    const evs = sortedEvents();
    const latest = evs.slice(-6);
    const glance = ROLES.map((r) => {
      const ps = d.people.filter((p) => p.role === r.id);
      if (!ps.length) return "";
      return `<div class="cb-glance-row" style="--rc:${r.rgb}">
        <div class="cb-glance-label"><i></i>${esc(r.plural)}<b>${ps.length}</b></div>
        <div class="cb-chips">${ps.map((p) => chip(p.id, p.status !== "Unknown" ? `<em class="cb-dot ${TONE[p.status] || "muted"}" title="${esc(p.status)}"></em>` : "")).join("")}</div>
      </div>`;
    }).join("");
    const other = [["vehicle", "Vehicles"], ["evidence", "Evidence"], ["place", "Places"]].map(([t, l]) => {
      const n = listOf(t).length;
      return n ? `<a class="cb-glance-mini" href="#/cases/${S.id}/${TYPES[t].list}">${icon(TYPES[t].icon)}<b>${n}</b>${esc(l)}</a>` : "";
    }).join("");

    const outstanding = [
      ...d.people.filter((p) => p.status === "Outstanding").map((p) => ({ id: p.id, note: `${roleOf(p.role).label} outstanding` })),
      ...d.vehicles.filter((v) => v.status === "Outstanding").map((v) => ({ id: v.id, note: "Vehicle outstanding" })),
      ...d.evidence.filter((e) => e.status === "At lab").map((e) => ({ id: e.id, note: "Waiting on the lab" })),
    ];
    const open = d.leads.filter((l) => !l.done), done = d.leads.filter((l) => l.done);

    return `<div class="cb-ov">
      <div class="cb-ov-main">
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("doc")}</span>What happened</div>
          <textarea id="cbSummary" class="cb-summary cb-auto" placeholder="A few sentences on what this case is about. It becomes the summary at the top of the report." data-cb-doc="summary">${esc(d.summary || "")}</textarea>
        </section>
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("clock")}</span>Timeline${evs.length ? `<a class="panel-link" href="#/cases/${S.id}/timeline">Full timeline (${evs.length})</a>` : ""}</div>
          ${logForm(true)}
          ${latest.length ? `${evs.length > latest.length ? `<div class="cb-more-note">Latest ${latest.length} of ${evs.length}</div>` : ""}<ol class="cb-tl compact">${latest.map((ev) => eventRow(ev, { compact: true })).join("")}</ol>`
            : `<p class="cb-empty-line">Nothing logged yet. Start with the first thing that happened.</p>`}
        </section>
      </div>
      <div class="cb-ov-side">
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("users")}</span>At a glance</div>
          ${glance || `<p class="cb-empty-line">No people yet.</p>`}
          ${other ? `<div class="cb-glance-minis">${other}</div>` : ""}
          <div class="cb-quick-add">${TYPE_KEYS.map((t) => `<button type="button" class="btn sm" data-cb="add" data-t="${t}">${icon("plus")}${esc(TYPES[t].label)}</button>`).join("")}</div>
        </section>
        <section class="panel cb-attn">
          <div class="panel-title"><span class="panel-ico">${icon("alert")}</span>Still outstanding</div>
          ${outstanding.length ? `<ul class="cb-attn-list">${outstanding.map((o) => `<li>${chip(o.id)}<small>${esc(o.note)}</small></li>`).join("")}</ul>`
            : `<p class="cb-empty-line">Nothing outstanding. Mark people or vehicles as Outstanding and they show up here.</p>`}
        </section>
        <section class="panel">
          <div class="panel-title"><span class="panel-ico">${icon("flag")}</span>Leads and to-dos${open.length ? `<span class="count-pill">${open.length}</span>` : ""}</div>
          <form class="cb-lead-form" data-cb-form="lead" autocomplete="off"><input id="cbLeadInput" name="text" placeholder="e.g. Pull CCTV from the 24/7" maxlength="300"><button class="btn sm" type="submit">Add</button></form>
          <ul class="cb-leads">${open.map(leadRow).join("")}</ul>
          ${done.length ? `<details class="cb-done"><summary>${plural(done.length, "done item")}</summary><ul class="cb-leads">${done.map(leadRow).join("")}</ul></details>` : ""}
        </section>
      </div>
    </div>`;
  }

  function leadRow(l) {
    return `<li class="${l.done ? "done" : ""}"><button type="button" class="cb-check${l.done ? " on" : ""}" data-cb="lead-toggle" data-id="${esc(l.id)}" title="${l.done ? "Mark as not done" : "Mark as done"}">${icon("check")}</button>
      <span>${esc(l.text)}</span><button type="button" class="cb-icon-btn ghost" data-cb="lead-rm" data-id="${esc(l.id)}" title="Remove">${icon("x")}</button></li>`;
  }

  // ---------- Timeline ----------
  function viewTimeline() {
    let evs = sortedEvents();
    const f = S.tlFilter && find(S.tlFilter);
    if (f) evs = evs.filter((ev) => ev.refs.includes(S.tlFilter));
    let lastDay = "";
    const rows = evs.map((ev) => {
      const day = fmtDay(ev.at);
      const head = day !== lastDay ? `<li class="cb-day">${esc(day)}</li>` : "";
      lastDay = day;
      return head + eventRow(ev);
    }).join("");
    const opts = TYPE_KEYS.map((t) => listOf(t).length ? `<optgroup label="${esc(TYPES[t].plural)}">${listOf(t).map((e) => `<option value="${esc(e.id)}"${S.tlFilter === e.id ? " selected" : ""}>${esc(labelOf(t, e))}</option>`).join("")}</optgroup>` : "").join("");
    return `<section class="panel cb-tl-panel">
      ${logForm(false)}
      <div class="cb-tl-bar">
        <label class="cb-select-label">Show<select class="cb-select" data-cb-tlfilter><option value="">Everything</option>${opts}</select></label>
        <span class="cb-tl-count">${plural(evs.length, "event")}${f ? ` involving ${esc(labelOf(f.t, f.e))}` : ""}</span>
        <button type="button" class="btn sm cb-btn" data-cb="add-event">${icon("plus")}Detailed event</button>
      </div>
      ${rows ? `<ol class="cb-tl">${rows}</ol>` : `<p class="cb-empty-line">${f ? "Nothing on the timeline involves this yet." : "Nothing logged yet. Log the first thing that happened above."}</p>`}
    </section>`;
  }

  // ---------- People / Vehicles / Evidence / Places ----------
  function viewList(t) {
    const T = TYPES[t];
    const items = listOf(t);
    const add = `<button type="button" class="btn primary cb-btn" data-cb="add" data-t="${t}">${icon("plus")}${esc(T.add)}</button>`;
    if (!items.length) {
      const why = { person: "Suspects, victims, witnesses and anyone else involved.", vehicle: "Suspect vehicles, victim vehicles, anything seen at the scene.", evidence: "Casings, weapons, footage, DNA. Each one gets an exhibit number and a label.", place: "Scenes, addresses and anywhere else that matters." }[t];
      return `<section class="panel cb-empty-big small"><div class="cb-empty-art">${icon(T.icon)}</div><h2>No ${esc(T.plural.toLowerCase())} yet</h2><p>${esc(why)}</p>${add}</section>`;
    }
    let groups;
    if (t === "person") groups = ROLES.map((r) => ({ title: r.plural, rgb: r.rgb, items: items.filter((p) => p.role === r.id), role: r.id })).filter((g) => g.items.length);
    else if (t === "evidence") groups = [{ title: "Exhibits", items: items.slice().sort((a, b) => (a.exhibit || "").localeCompare(b.exhibit || "", undefined, { numeric: true })) }];
    else groups = [{ title: T.plural, items }];
    return `<div class="cb-list-bar"><span class="cb-list-count">${t === "evidence" ? plural(items.length, "item") : plural(items.length, T.label.toLowerCase(), t === "person" ? "people" : null)}</span>${add}</div>
      ${groups.map((g) => `<section class="cb-group">
        ${groups.length > 1 || t === "person" ? `<div class="cb-group-head" style="--rc:${g.rgb || "45, 212, 191"}"><i></i><h2>${esc(g.title)}</h2><span>${g.items.length}</span></div>` : ""}
        <div class="cb-cards ${t}">${g.items.map((e) => entityCard(t, e)).join("")}</div>
      </section>`).join("")}`;
  }

  function entityCard(t, e) {
    const img = e.media.find((m) => mediaInfo(m).type === "image");
    const ties = tiesOf(e.id, false).length, evs = eventsOf(e.id).length;
    const visual = img ? `<img src="${esc(mediaInfo(img).thumb)}" alt="" loading="lazy">` : t === "person" ? `<b>${esc(initials(e.name))}</b>` : icon(TYPES[t].icon);
    let lines = "";
    if (t === "person") lines = [e.description, e.affiliation].filter(Boolean).slice(0, 1).map((x) => `<p>${esc(x)}</p>`).join("");
    if (t === "vehicle") lines = e.plate ? `<span class="cb-plate">${esc(e.plate)}</span>` : "";
    if (t === "evidence") lines = `<p class="cb-label-line" title="Evidence label">${esc(evidenceLabel(e))}</p>`;
    if (t === "place") lines = e.address ? `<p>${esc(e.address)}</p>` : "";
    return `<button type="button" class="cb-card" data-cb="open" data-id="${esc(e.id)}" style="--rc:${rgbOf(t, e)}">
      <span class="cb-card-visual${img ? " photo" : ""}">${visual}</span>
      <span class="cb-card-body">
        <span class="cb-card-top">${t === "evidence" && e.exhibit ? `<span class="cb-exhibit">${esc(e.exhibit)}</span>` : ""}<strong>${esc(nameOf(t, e))}</strong>${statusChip(e.status)}</span>
        <small>${esc(t === "evidence" ? [e.kind, e.foundAt].filter(Boolean).join(" · ") : subOf(t, e))}</small>
        ${lines}
        <span class="cb-card-foot">${ties ? `<span>${icon("link")}${ties}</span>` : ""}${evs ? `<span>${icon("clock")}${evs}</span>` : ""}${t === "person" && e.statements.length ? `<span>${icon("quote")}${e.statements.length}</span>` : ""}${e.media.length ? `<span>${icon("image")}${e.media.length}</span>` : ""}</span>
      </span>
    </button>`;
  }

  // ---------- Board ----------
  function viewBoard() {
    const cols = TYPE_KEYS.filter((t) => listOf(t).length);
    if (!cols.length) {
      return `<section class="panel cb-empty-big small"><div class="cb-empty-art">${icon("board")}</div><h2>The board is empty</h2><p>Add people, vehicles, evidence or places and they'll show up here, ready to tie together.</p>
        <div class="cb-quick-add center">${TYPE_KEYS.map((t) => `<button type="button" class="btn sm" data-cb="add" data-t="${t}">${icon("plus")}${esc(TYPES[t].label)}</button>`).join("")}</div></section>`;
    }
    const focus = S.focus && find(S.focus) ? S.focus : null;
    S.focus = focus;
    const ties = focus ? tiesOf(focus, S.boardEvents) : [];
    const tied = new Set(ties.map((x) => x.id));
    const node = (t, e) => {
      const img = e.media.find((m) => mediaInfo(m).type === "image");
      const cls = focus ? (e.id === focus ? " is-focus" : tied.has(e.id) ? " is-tied" : " is-dim") : "";
      return `<button type="button" class="cb-node${cls}" data-cb="focus" data-node="${esc(e.id)}" style="--rc:${rgbOf(t, e)}">
        <span class="cb-node-vis">${img ? `<img src="${esc(mediaInfo(img).thumb)}" alt="">` : t === "person" ? esc(initials(e.name)) : icon(TYPES[t].icon)}</span>
        <span class="cb-node-text"><strong>${esc(t === "evidence" && e.exhibit ? `${e.exhibit} ${nameOf(t, e)}` : nameOf(t, e))}</strong><small>${esc(t === "person" ? [roleOf(e.role).label, e.status !== "Unknown" ? e.status : ""].filter(Boolean).join(" · ") : t === "vehicle" ? e.plate || e.status : t === "evidence" ? e.kind || "" : e.kind || "")}</small></span>
      </button>`;
    };
    const colHTML = (t) => {
      let inner;
      if (t === "person") {
        inner = ROLES.map((r) => {
          const ps = S.doc.people.filter((p) => p.role === r.id);
          return ps.length ? `<div class="cb-col-sub" style="--rc:${r.rgb}">${esc(r.plural)}</div>${ps.map((p) => node(t, p)).join("")}` : "";
        }).join("");
      } else inner = listOf(t).map((e) => node(t, e)).join("");
      return `<div class="cb-col"><div class="cb-col-head">${icon(TYPES[t].icon)}${esc(TYPES[t].plural)}<span>${listOf(t).length}</span></div>${inner}</div>`;
    };
    const f = focus && find(focus);
    const bar = f
      ? `<div class="cb-board-bar on">
          <div class="cb-bb-main">${chip(focus)}<span class="cb-bb-text">${ties.length ? `is tied to ${plural(ties.length, "thing")}` : "isn't tied to anything yet"}</span></div>
          ${ties.length ? `<ul class="cb-bb-ties">${ties.map((x) => `<li class="${x.kind}">${chip(x.id)}<small>${esc(x.label)}</small></li>`).join("")}</ul>` : `<p class="cb-bb-hint">Open it and use Connect, or name it in a timeline event.</p>`}
          <div class="cb-bb-actions"><button type="button" class="btn sm" data-cb="open" data-id="${esc(focus)}">Open details</button><button type="button" class="btn sm" data-cb="connect" data-id="${esc(focus)}">${icon("link")}Connect</button><button type="button" class="btn sm" data-cb="unfocus">Clear</button></div>
        </div>`
      : `<div class="cb-board-bar"><span class="cb-bb-hint">${icon("bolt")}Click any card to light up everything it's tied to. Click it again to open it.</span></div>`;
    return `${bar}
      <div class="cb-board-tools">
        <label class="cb-toggle"><input type="checkbox" data-cb-boardevents ${S.boardEvents ? "checked" : ""}><span></span>Include timeline ties</label>
        <span class="cb-legend"><i class="link"></i>Connected <i class="event"></i>Same timeline event</span>
      </div>
      <div class="cb-board" style="--cols:${cols.length}">
        <svg class="cb-lines" aria-hidden="true"></svg>
        ${cols.map(colHTML).join("")}
      </div>`;
  }

  let boardObserver = null;
  function setupBoard() {
    const board = $(".cb-board");
    if (!board) return;
    if (boardObserver) boardObserver.disconnect();
    boardObserver = new ResizeObserver(() => drawLines());
    boardObserver.observe(board);
    board.querySelectorAll("img").forEach((i) => i.addEventListener("load", drawLines, { once: true }));
    requestAnimationFrame(drawLines);
  }

  function drawLines() {
    const board = $(".cb-board");
    if (!board) return;
    const svg = board.querySelector(".cb-lines");
    const br = board.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${br.width} ${br.height}`);
    svg.setAttribute("width", br.width);
    svg.setAttribute("height", br.height);
    if (!S.focus) { svg.innerHTML = ""; return; }
    const src = board.querySelector(`[data-node="${S.focus}"]`);
    if (!src) { svg.innerHTML = ""; return; }
    const rel = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - br.left, r: r.right - br.left, t: r.top - br.top, cy: r.top - br.top + r.height / 2, cx: r.left - br.left + r.width / 2 }; };
    const a = rel(src);
    let out = "";
    tiesOf(S.focus, S.boardEvents).forEach((tie) => {
      const el = board.querySelector(`[data-node="${tie.id}"]`);
      if (!el) return;
      const b = rel(el);
      let d;
      if (Math.abs(b.cx - a.cx) < 20) {
        const bulge = 34 + Math.min(90, Math.abs(b.cy - a.cy) * 0.2);
        d = `M${a.r},${a.cy} C${a.r + bulge},${a.cy} ${b.r + bulge},${b.cy} ${b.r},${b.cy}`;
      } else if (b.cx > a.cx) {
        const dx = (b.l - a.r) / 2;
        d = `M${a.r},${a.cy} C${a.r + dx},${a.cy} ${b.l - dx},${b.cy} ${b.l},${b.cy}`;
      } else {
        const dx = (a.l - b.r) / 2;
        d = `M${a.l},${a.cy} C${a.l - dx},${a.cy} ${b.r + dx},${b.cy} ${b.r},${b.cy}`;
      }
      const end = d.split(" ").pop().split(",");
      out += `<path class="${tie.kind}" d="${d}"/><circle class="${tie.kind}" cx="${end[0]}" cy="${end[1]}" r="3.5"/>`;
    });
    svg.innerHTML = out;
  }
  window.addEventListener("resize", () => { if ($(".cb-board")) drawLines(); });

  // ---------- Search inside a case ----------
  function viewSearch(q) {
    const ql = q.toLowerCase();
    const H = hub();
    const snip = (text) => {
      const i = text.toLowerCase().indexOf(ql);
      if (i < 0) return "";
      const s = Math.max(0, i - 50), e = Math.min(text.length, i + ql.length + 70);
      return (s ? "…" : "") + H.hl(text.slice(s, e), q) + (e < text.length ? "…" : "");
    };
    const strings = (o) => Object.entries(o).filter(([k]) => !["id", "media", "role", "refs", "unrefs"].includes(k))
      .map(([, v]) => (typeof v === "string" ? v : Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? strings(x) : "")).join(" ") : "")).join(" \n ");
    const hits = allEntities().filter(({ e }) => strings(e).toLowerCase().includes(ql));
    const evHits = sortedEvents().filter((ev) => `${ev.text} ${ev.details || ""}`.toLowerCase().includes(ql));
    const leadHits = S.doc.leads.filter((l) => l.text.toLowerCase().includes(ql));
    const total = hits.length + evHits.length + leadHits.length;
    return `<section class="panel cb-search">
      <div class="panel-title"><span class="panel-ico">${icon("search")}</span>${plural(total, "result")} for "${esc(q)}"<button type="button" class="panel-link cb-link-btn" data-cb="clear-search">Clear search</button></div>
      ${hits.length ? `<div class="cb-sr-group"><h3>People, vehicles, evidence and places</h3>${hits.map(({ t, e }) => `<div class="cb-sr">${chip(e.id)}<p>${snip(strings(e).replace(/\s*\n\s*/g, " · "))}</p></div>`).join("")}</div>` : ""}
      ${evHits.length ? `<div class="cb-sr-group"><h3>Timeline</h3><ol class="cb-tl compact">${evHits.map((ev) => eventRow(ev)).join("")}</ol></div>` : ""}
      ${leadHits.length ? `<div class="cb-sr-group"><h3>Leads</h3><ul class="cb-leads">${leadHits.map(leadRow).join("")}</ul></div>` : ""}
      ${!total ? `<p class="cb-empty-line">Nothing in this case mentions that.</p>` : ""}
    </section>`;
  }

  // ---------- Report ----------
  function softLower(text) {
    const w = (text.match(/^[A-Za-z'’]+/) || [""])[0];
    if (!w || w.length < 2 || w === w.toUpperCase() || w[1] !== w[1].toLowerCase()) return text;
    if (/^\s*\d/.test(text.slice(w.length))) return text; // a callsign or unit, like "Air 1"
    const names = allEntities().map(({ t, e }) => nameOf(t, e).toLowerCase());
    if (names.some((n) => n.startsWith(w.toLowerCase()))) return text;
    if (["I", "LSPD", "Officer", "Sergeant", "Detective", "Lieutenant", "Captain", "Deputy", "Trooper"].includes(w)) return text;
    return text[0].toLowerCase() + text.slice(1);
  }
  const sentenceEnd = (s) => { s = (s || "").trim(); return s && !/[.!?"')\]]$/.test(s) ? s + "." : s; };

  function buildReport() {
    const d = S.doc, o = d.report, bb = o.format === "bb";
    const me = hub().getMe();
    const P = (me && me.profile) || {};
    const B = (t) => (bb ? `[b]${t}[/b]` : t);
    const ul = (items) => (bb ? `[list]\n${items.map((i) => `[*]${i}`).join("\n")}\n[/list]` : items.map((i) => `- ${i}`).join("\n"));
    const kv = (k, v) => (v ? `${B(k + ":")} ${v}` : "");
    const arrestee = o.kind === "arrest" ? d.people.find((p) => p.id === o.arrestee) : null;

    // What's in scope: everything, or (arrest report, "only") what's tied to the arrestee.
    let scope = null;
    let events = sortedEvents();
    if (arrestee && o.only) {
      scope = new Set([arrestee.id]);
      connectionsOf(arrestee.id).forEach((c) => scope.add(c.other.e.id));
      events = events.filter((ev) => ev.refs.includes(arrestee.id));
      events.forEach((ev) => ev.refs.forEach((r) => scope.add(r)));
    }
    const inScope = (e) => !scope || scope.has(e.id);
    const officer = [[P.rank, P.name].filter(Boolean).join(" "), P.badge ? `(#${P.badge})` : ""].filter(Boolean).join(" ");
    const mediaLines = (list) => {
      const ext = [], up = list.filter((m) => m.kind === "upload").length;
      list.filter((m) => m.kind === "url").forEach((m) => {
        const i = mediaInfo(m);
        if (!i.href) return;
        ext.push(bb ? (i.type === "image" ? `[img]${i.full}[/img]` : `[url=${i.href}]${i.type === "video" ? "Video" : "Link"}: ${i.href}[/url]`) : `${i.type === "video" ? "Video" : i.type === "image" ? "Photo" : "Link"}: ${i.href}`);
      });
      if (up) ext.push(`${plural(up, "photo")} on file (uploaded to the LSPD Hub, not public)`);
      return ext;
    };
    const sections = [];

    const details = [
      kv("Report", arrestee ? "Arrest report" : o.kind === "arrest" ? "Arrest report (no arrestee picked)" : "Investigation report"),
      kv("Case", d.title), kv("Case number", d.number), kv("Incident", d.type),
      kv("Date and time", d.occurredAt ? `${fmtStamp(d.occurredAt)} (server time)` : ""),
      kv("Location", d.location),
      kv("Reporting officer", [officer, P.callsign ? `callsign ${P.callsign}` : ""].filter(Boolean).join(", ")),
      arrestee ? kv("Arrestee", [arrestee.name, arrestee.dob ? `DOB ${arrestee.dob}` : ""].filter(Boolean).join(", ")) : "",
    ].filter(Boolean);
    sections.push({ id: "details", title: "Report details", text: details.join("\n") });

    if (arrestee) {
      const ch = (arrestee.charges || "").split("\n").map((s) => s.trim()).filter(Boolean);
      sections.push({ id: "charges", title: "Charges", text: ch.length ? ul(ch) : "No charges entered yet. Add them on the arrestee's profile." });
    }
    if (o.sec.summary && (d.summary || "").trim()) sections.push({ id: "summary", title: "Summary", text: d.summary.trim() });

    if (o.sec.narrative) {
      let prevDay = "";
      const paras = events.map((ev) => {
        const day = fmtDay(ev.at), time = fmtTime(ev.at);
        const body = [sentenceEnd(ev.text), sentenceEnd(ev.details)].filter(Boolean).join(" ");
        let line;
        if (o.style === "stamped") line = `${day} ${time}${ev.approx ? " (approx.)" : ""} | ${body}`;
        else {
          const at = `${ev.approx ? "approximately " : ""}${time} hours`;
          line = `${day !== prevDay ? `On ${day} at ${at}` : `At ${at}`}, ${softLower(body)}`;
        }
        prevDay = day;
        return line;
      });
      sections.push({ id: "narrative", title: "Narrative", text: paras.length ? paras.join(o.style === "stamped" ? "\n" : "\n\n") : "Nothing on the timeline yet. Each timeline event becomes part of the narrative, in order." });
    }

    if (o.sec.persons) {
      const blocks = ROLES.map((r) => {
        const ps = d.people.filter((p) => p.role === r.id && inScope(p));
        if (!ps.length) return "";
        return `${B(r.plural)}\n${ul(ps.map((p) => {
          const bits = [p.alias ? `aka "${p.alias}"` : "", p.dob ? `DOB ${p.dob}` : "", p.status !== "Unknown" ? `Status: ${p.status}` : "", p.affiliation ? `Affiliation: ${p.affiliation}` : "", p.phone ? `Phone: ${p.phone}` : "", p.address ? `Address: ${p.address}` : "", p.description ? `Description: ${sentenceEnd(p.description)}` : ""].filter(Boolean);
          return `${p.name}${bits.length ? `. ${bits.join(". ").replace(/\.\./g, ".")}` : ""}`;
        }))}`;
      }).filter(Boolean);
      if (blocks.length) sections.push({ id: "persons", title: "Involved persons", text: blocks.join("\n\n") });
    }

    if (o.sec.vehicles) {
      const vs = d.vehicles.filter(inScope);
      if (vs.length) sections.push({ id: "vehicles", title: "Vehicles", text: ul(vs.map((v) => {
        const bits = [v.plate ? `Plate ${v.plate}` : "Plate unknown", v.status !== "Unknown" ? `Status: ${v.status}` : "", v.owner ? `Registered owner: ${v.owner}` : "", v.description ? sentenceEnd(v.description) : ""].filter(Boolean);
        return `${nameOf("vehicle", v)}. ${bits.join(". ").replace(/\.\./g, ".")}`;
      })) });
    }

    if (o.sec.statements) {
      const blocks = [];
      d.people.filter(inScope).forEach((p) => p.statements.forEach((s) => {
        const who = p.role === "suspect" ? "Suspect" : p.role === "victim" ? "Victim" : p.role === "officer" ? "Officer" : "Witness";
        const taken = [s.at ? `Taken on ${fmtDay(s.at)} at ${fmtTime(s.at)}` : "", s.by ? `by ${s.by}` : ""].filter(Boolean).join(" ");
        blocks.push([B(`${who} Statement Summary — ${p.name}`), taken ? sentenceEnd(taken) : "", (s.text || "").trim(), s.link && safeUrl(s.link) ? (bb ? `[url=${safeUrl(s.link)}]Recording[/url]` : `Recording: ${safeUrl(s.link)}`) : ""].filter(Boolean).join("\n"));
      }));
      if (blocks.length) sections.push({ id: "statements", title: "Statements", text: blocks.join("\n\n") });
    }

    if (o.sec.evidence) {
      const ex = d.evidence.filter(inScope).slice().sort((a, b) => (a.exhibit || "").localeCompare(b.exhibit || "", undefined, { numeric: true }));
      if (ex.length) sections.push({ id: "evidence", title: "Exhibit list", text: ex.map((e) => {
        const lines = [`${B(`Exhibit ${e.exhibit || "?"}`)}: ${e.title}${e.kind ? ` (${e.kind})` : ""}`, `Label: ${evidenceLabel(e)}`,
          e.foundAt ? `Found at: ${e.foundAt}` : "", e.collectedAt || e.collectedBy ? `Collected: ${[fmtStamp(e.collectedAt), e.collectedBy ? `by ${e.collectedBy}` : ""].filter(Boolean).join(" ")}` : "",
          e.status ? `Status: ${e.status}` : "", e.description ? `Description: ${sentenceEnd(e.description)}` : "", ...mediaLines(e.media)].filter(Boolean);
        return lines.join("\n");
      }).join("\n\n") });
    }

    if (o.sec.outstanding) {
      const items = [
        ...d.people.filter((p) => p.status === "Outstanding" && inScope(p)).map((p) => `${roleOf(p.role).label} ${p.name} remains outstanding.`),
        ...d.vehicles.filter((v) => v.status === "Outstanding" && inScope(v)).map((v) => `${labelOf("vehicle", v)} remains outstanding.`),
        ...d.leads.filter((l) => !l.done).map((l) => sentenceEnd(l.text)),
      ];
      if (items.length) sections.push({ id: "outstanding", title: "Outstanding", text: ul(items) });
    }
    const head = (t) => (bb ? `[b][u]${t.toUpperCase()}[/u][/b]` : t.toUpperCase());
    sections.forEach((s) => { s.full = `${head(s.title)}\n${s.text}`; });
    return sections;
  }

  function viewReport() {
    const d = S.doc, o = d.report;
    const me = hub().getMe();
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" class="seg-btn${o[key] === v ? " on" : ""}" data-cb="rep" data-k="${key}" data-v="${v}">${l}</button>`).join("")}</div>`;
    const people = d.people.slice().sort((a, b) => (a.role === "suspect" ? 0 : 1) - (b.role === "suspect" ? 0 : 1));
    const secs = [["summary", "Summary"], ["narrative", "Narrative"], ["persons", "Involved persons"], ["vehicles", "Vehicles"], ["statements", "Statements"], ["evidence", "Exhibit list"], ["outstanding", "Outstanding"]];
    const sections = buildReport();
    return `<div class="cb-report">
      <aside class="panel cb-rep-opts">
        <div class="panel-title"><span class="panel-ico">${icon("wrench")}</span>Build the report</div>
        <div class="cb-opt"><span>Report type</span>${seg("kind", [["investigation", "Investigation"], ["arrest", "Arrest"]])}</div>
        ${o.kind === "arrest" ? `<div class="cb-opt"><span>Arrestee</span>
          <select class="cb-select" data-cb-rep="arrestee"><option value="">Pick a person</option>${people.map((p) => `<option value="${esc(p.id)}"${o.arrestee === p.id ? " selected" : ""}>${esc(p.name)} (${esc(roleOf(p.role).label)})</option>`).join("")}</select>
          <label class="cb-check-label"><input type="checkbox" data-cb-rep="only" ${o.only ? "checked" : ""}>Only what's tied to the arrestee</label></div>` : ""}
        <div class="cb-opt"><span>Format</span>${seg("format", [["plain", "Plain text"], ["bb", "Forum BBCode"]])}</div>
        <div class="cb-opt"><span>Narrative style</span>${seg("style", [["prose", "Written out"], ["stamped", "Time stamped"]])}</div>
        <div class="cb-opt"><span>Include</span><div class="cb-checks">${secs.map(([k, l]) => `<label class="cb-check-label"><input type="checkbox" data-cb-rep="sec:${k}" ${o.sec[k] ? "checked" : ""}>${l}</label>`).join("")}</div></div>
        ${me && !hub().profileComplete(me.profile) ? `<div class="qc-hint">${icon("user")}<span>Your officer profile isn't finished, so the reporting officer line is incomplete. <a href="#/account">Set it up</a>.</span></div>` : ""}
        <p class="cb-rep-tip">The narrative is your timeline, in order. Write each event the way you want it to read, and fix anything here by editing the event.</p>
      </aside>
      <div class="cb-rep-out">
        <div class="cb-rep-bar"><strong>Preview</strong><span>${plural(sections.length, "section")}</span><button type="button" class="btn primary cb-btn" data-cb="copy-report">${icon("copy")}Copy full report</button></div>
        ${sections.map((s) => `<section class="panel cb-rep-sec">
          <div class="cb-rep-sec-head"><h3>${esc(s.title)}</h3><button type="button" class="btn sm cb-btn" data-cb="copy-section" data-s="${esc(s.id)}">${icon("copy")}Copy</button></div>
          <pre class="cb-pre">${esc(s.text)}</pre>
        </section>`).join("")}
      </div>
    </div>`;
  }

  // ---------- Drawer: everything about one item ----------
  function drawDrawer() {
    let el = document.getElementById("cbDrawer");
    const top = S.stack[S.stack.length - 1];
    const f = top && find(top);
    if (!f) {
      S.stack = [];
      if (el) { el.classList.remove("open"); setTimeout(() => { if (!S.stack.length) el.remove(); }, 200); }
      document.body.classList.remove("cb-drawer-open");
      return;
    }
    if (!el) {
      el = document.createElement("aside");
      el.id = "cbDrawer";
      el.className = "cb-drawer";
      el.setAttribute("aria-label", "Details");
      document.body.appendChild(el);
      requestAnimationFrame(() => el.classList.add("open"));
    } else el.classList.add("open");
    document.body.classList.add("cb-drawer-open");
    const scroll = el.querySelector(".cb-dr-scroll");
    const keep = scroll && el.dataset.id === top ? scroll.scrollTop : 0;
    el.dataset.id = top;
    el.innerHTML = drawerHTML(f.t, f.e);
    const ns = el.querySelector(".cb-dr-scroll");
    if (ns) ns.scrollTop = keep;
  }

  function drawerHTML(t, e) {
    const T = TYPES[t];
    const img = e.media.find((m) => mediaInfo(m).type === "image");
    const conns = connectionsOf(e.id);
    const evs = eventsOf(e.id);
    const hidden = new Set(["name", "role", "status", "title", "exhibit", "model", "color", "plate"]);
    const fields = FIELDS[t].filter((f) => !hidden.has(f.k) && e[f.k] && (!f.when || f.when(e)));
    const trace = S.trace && S.trace.from === e.id ? S.trace : null;
    const path = trace && trace.to && find(trace.to) ? tracePath(e.id, trace.to) : undefined;
    const others = allEntities().filter((x) => x.e.id !== e.id);

    return `<div class="cb-dr-top">
        ${S.stack.length > 1 ? `<button type="button" class="cb-icon-btn" data-cb="dr-back" title="Back">${icon("chevL")}</button>` : ""}
        <span class="cb-dr-kind" style="--rc:${rgbOf(t, e)}">${icon(T.icon)}${esc(t === "person" ? roleOf(e.role).label : T.label)}</span>
        <button type="button" class="btn sm cb-btn" data-cb="edit" data-id="${esc(e.id)}">${icon("pencil")}Edit</button>
        <button type="button" class="cb-icon-btn" data-cb="dr-close" title="Close">${icon("x")}</button>
      </div>
      <div class="cb-dr-scroll">
        <div class="cb-dr-hero" style="--rc:${rgbOf(t, e)}">
          <button type="button" class="cb-dr-vis${img ? " photo" : ""}" ${img ? `data-cb="view-media" data-mid="${esc(img.id)}"` : `data-cb="edit" data-id="${esc(e.id)}" title="Add a photo"`}>${img ? `<img src="${esc(mediaInfo(img).thumb)}" alt="">` : t === "person" ? esc(initials(e.name)) : icon(T.icon)}</button>
          <div>
            <h2>${esc(t === "evidence" && e.exhibit ? `${e.exhibit}: ${nameOf(t, e)}` : nameOf(t, e))}</h2>
            <div class="cb-dr-sub">${statusChip(e.status)}${t === "vehicle" && e.plate ? `<span class="cb-plate">${esc(e.plate)}</span>` : ""}${t === "person" && e.alias ? `<span class="cb-muted">"${esc(e.alias)}"</span>` : ""}${t === "evidence" && e.kind ? `<span class="cb-muted">${esc(e.kind)}</span>` : ""}</div>
          </div>
        </div>
        ${t === "evidence" ? `<div class="cb-ev-label"><div><small>Evidence label</small><code>${esc(evidenceLabel(e))}</code></div><button type="button" class="btn sm cb-btn" data-cb="copy-label" data-id="${esc(e.id)}">${icon("copy")}Copy</button></div>` : ""}
        ${e.media.length ? `<div class="cb-dr-media">${e.media.map((m) => thumbHTML(m, false)).join("")}</div>` : ""}
        ${fields.length ? `<dl class="cb-dl">${fields.map((f) => `<div${f.type === "textarea" ? ' class="wide"' : ""}><dt>${esc(f.label)}</dt><dd>${f.type === "datetime" ? esc(fmtStamp(e[f.k])) : nl(e[f.k])}</dd></div>`).join("")}</dl>`
          : `<p class="cb-empty-line">No details yet. <button type="button" class="cb-link-btn" data-cb="edit" data-id="${esc(e.id)}">Add some</button></p>`}

        ${t === "person" ? `<section class="cb-dr-sec">
          <div class="cb-dr-sec-head"><h3>${icon("quote")}Statements<span>${e.statements.length || ""}</span></h3><button type="button" class="btn sm cb-btn" data-cb="add-statement" data-id="${esc(e.id)}">${icon("plus")}Add</button></div>
          ${e.statements.length ? e.statements.map((s) => `<article class="cb-stmt">
              <header><span>${esc([s.at ? fmtStamp(s.at) : "", s.by ? `taken by ${s.by}` : ""].filter(Boolean).join(" · ") || "Statement")}</span>
                <button type="button" class="cb-icon-btn ghost" data-cb="edit-statement" data-id="${esc(e.id)}" data-s="${esc(s.id)}" title="Edit">${icon("pencil")}</button></header>
              <p>${nl(s.text)}</p>
              ${s.link && safeUrl(s.link) ? `<a href="${esc(safeUrl(s.link))}" target="_blank" rel="noopener noreferrer">${icon("film")}Recording</a>` : ""}
            </article>`).join("") : `<p class="cb-empty-line">No statements yet.</p>`}
        </section>` : ""}

        <section class="cb-dr-sec">
          <div class="cb-dr-sec-head"><h3>${icon("link")}Connections<span>${conns.length || ""}</span></h3><button type="button" class="btn sm cb-btn" data-cb="connect" data-id="${esc(e.id)}">${icon("plus")}Connect</button></div>
          ${conns.length ? `<ul class="cb-conns">${conns.map((c) => `<li>${c.out ? `<em>${esc(c.link.label)}</em>${chip(c.other.e.id)}` : `${chip(c.other.e.id)}<em>${esc(c.link.label.toLowerCase())} this</em>`}
            <button type="button" class="cb-icon-btn ghost" data-cb="unlink" data-id="${esc(c.link.id)}" title="Remove this connection">${icon("x")}</button></li>`).join("")}</ul>`
            : `<p class="cb-empty-line">Not connected to anything yet.</p>`}
        </section>

        <section class="cb-dr-sec">
          <div class="cb-dr-sec-head"><h3>${icon("clock")}On the timeline<span>${evs.length || ""}</span></h3><button type="button" class="btn sm cb-btn" data-cb="add-event" data-ref="${esc(e.id)}">${icon("plus")}Event</button></div>
          ${evs.length ? `<ol class="cb-dr-evs">${evs.map((ev) => `<li style="--k:${kindOf(ev.kind).rgb}"><button type="button" data-cb="edit-event" data-id="${esc(ev.id)}"><time>${esc(fmtDay(ev.at).slice(0, 6))} ${esc(fmtTime(ev.at))}</time><span>${esc(ev.text)}</span></button></li>`).join("")}</ol>`
            : `<p class="cb-empty-line">Not on the timeline yet. Name it in a timeline entry and it's linked automatically.</p>`}
        </section>

        ${others.length ? `<section class="cb-dr-sec">
          <div class="cb-dr-sec-head"><h3>${icon("route")}Trace a connection</h3></div>
          <select class="cb-select full" data-cb-trace="${esc(e.id)}"><option value="">How is this tied to…</option>${TYPE_KEYS.map((tt) => { const xs = others.filter((x) => x.t === tt); return xs.length ? `<optgroup label="${esc(TYPES[tt].plural)}">${xs.map((x) => `<option value="${esc(x.e.id)}"${trace && trace.to === x.e.id ? " selected" : ""}>${esc(labelOf(x.t, x.e))}</option>`).join("")}</optgroup>` : ""; }).join("")}</select>
          ${path === undefined ? "" : path === null ? `<p class="cb-empty-line">No chain between them yet. Connect them, or put them in the same timeline event.</p>`
            : `<ol class="cb-path"><li>${chip(e.id)}</li>${path.map((st) => `<li class="via">${st.via.ev ? `${icon("clock")}Same event: ${esc(fmtTime(st.via.ev.at))} ${esc(st.via.ev.text)}` : st.via.rev ? `${icon("up")}${esc(st.via.rev)}` : `${icon("down")}${esc(st.via.label)}`}</li><li>${chip(st.id)}</li>`).join("")}</ol>`}
        </section>` : ""}

        <div class="cb-dr-foot"><button type="button" class="btn sm danger-ghost cb-btn" data-cb="delete" data-id="${esc(e.id)}">${icon("trash")}Delete ${esc(T.label.toLowerCase())}</button></div>
      </div>`;
  }

  function openDrawer(id, push) {
    if (!find(id)) return;
    if (S.stack[S.stack.length - 1] === id) { drawDrawer(); return; }
    if (push && S.stack.length && S.stack[S.stack.length - 1] !== id) S.stack.push(id);
    else if (!push || !S.stack.length) S.stack = [id];
    if (S.trace && S.trace.from !== id) S.trace = null;
    drawDrawer();
  }

  // ---------- Modal (editors) ----------
  function fieldHTML(f, d) {
    if (f.when && !f.when(d)) return "";
    const v = d[f.k] == null ? "" : d[f.k];
    const id = "cbf_" + f.k;
    let input;
    if (f.type === "textarea") input = `<textarea id="${id}" data-cb-k="${f.k}" rows="${f.rows || 3}" placeholder="${esc(f.ph || "")}">${esc(v)}</textarea>`;
    else if (f.type === "select") input = `<select id="${id}" class="cb-select full" data-cb-k="${f.k}">${f.opts.map((o) => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
    else if (f.type === "datetime") input = `<div class="cb-dt"><input id="${id}" type="date" data-cb-sd="${f.k}" value="${esc(String(v).slice(0, 10))}"><input class="cb-time" data-cb-st="${f.k}" value="${esc(String(v).slice(11, 16))}" placeholder="HH:MM" maxlength="5" inputmode="numeric" autocomplete="off" title="24 hour server time"><button type="button" class="btn sm" data-cb="dt-now" data-k="${f.k}">Now</button></div>`;
    else if (f.type === "role") input = `<div class="cb-roles">${ROLES.map((r) => `<button type="button" class="cb-role${d.role === r.id ? " on" : ""}" style="--rc:${r.rgb}" data-cb="role" data-role="${r.id}">${esc(r.label)}</button>`).join("")}</div>`;
    else input = `<input id="${id}" data-cb-k="${f.k}" value="${esc(v)}" placeholder="${esc(f.ph || "")}" ${f.list ? `list="${f.list}"` : ""} ${f.plate ? 'class="cb-plate-input"' : ""} maxlength="${f.wide ? 160 : 80}" autocomplete="off">`;
    return `<div class="cb-field${f.wide ? " wide" : ""}"><label for="${id}">${esc(f.label)}${f.req ? "<i>Required</i>" : ""}</label>${input}${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</div>`;
  }

  function mediaEditor(m) {
    const list = m.draft.media;
    return `<div class="cb-field wide"><label>Photos, video and links</label>
      <div class="cb-drop" data-cb-drop>
        ${list.length || m.uploading ? `<div class="cb-media-grid">${list.map((x) => thumbHTML(x, true)).join("")}${Array.from({ length: m.uploading || 0 }, () => `<div class="cb-thumb uploading"><span class="cb-spin"></span></div>`).join("")}</div>` : ""}
        <div class="cb-drop-row">
          <label class="btn sm cb-btn">${icon("upload")}Upload photos<input type="file" accept="image/*" multiple hidden data-cb-file></label>
          <div class="cb-linkadd"><input data-cb-linkinput placeholder="Or paste a link: imgur, YouTube, Streamable…" autocomplete="off"><button type="button" class="btn sm" data-cb="media-link">Add link</button></div>
        </div>
        <small>Tip: copy a screenshot and press Ctrl+V anywhere in this window to add it. Photos are shrunk before uploading and only you can see them. For the forum, imgur links work best.</small>
      </div></div>`;
  }

  function drawModal() {
    let wrap = document.getElementById("cbModal");
    const m = S.modal;
    if (!m) {
      if (wrap) wrap.remove();
      document.body.classList.remove("cb-modal-open");
      return;
    }
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "cbModal";
      wrap.className = "cb-overlay";
      document.body.appendChild(wrap);
    }
    document.body.classList.add("cb-modal-open");
    const active = document.activeElement && document.activeElement.id;
    const keep = wrap.querySelector(".cb-modal-body");
    const scroll = keep ? keep.scrollTop : 0;
    let title = "", body = "", foot = "";
    const saveBtn = (label) => `<button type="button" class="btn primary cb-btn" data-cb="modal-save" ${m.uploading ? "disabled" : ""}>${m.uploading ? "Uploading…" : esc(label)}</button>`;
    const cancel = `<button type="button" class="btn" data-cb="modal-close">Cancel</button>`;

    if (m.kind === "case") {
      title = m.isNew ? "New case" : "Case details";
      body = `<div class="cb-form">${CASE_FIELDS.map((f) => fieldHTML(f, m.draft)).join("")}</div>`;
      foot = cancel + saveBtn(m.isNew ? "Open case" : "Save");
    } else if (m.kind === "entity") {
      const T = TYPES[m.t];
      title = `${m.isNew ? "Add" : "Edit"} ${T.label.toLowerCase()}`;
      body = `<div class="cb-form">${FIELDS[m.t].map((f) => fieldHTML(f, m.draft)).join("")}${mediaEditor(m)}</div>`;
      foot = (m.isNew ? "" : `<button type="button" class="btn danger-ghost cb-btn" data-cb="delete" data-id="${esc(m.draft.id)}">${icon("trash")}Delete</button><span class="spacer"></span>`) + cancel + saveBtn(m.isNew ? `Add ${T.label.toLowerCase()}` : "Save");
    } else if (m.kind === "event") {
      const d = m.draft;
      const mentioned = new Set(mentionsIn(`${d.text} ${d.details || ""}`));
      title = m.isNew ? "Timeline event" : "Edit timeline event";
      const picker = TYPE_KEYS.map((t) => listOf(t).length ? `<div class="cb-pick-group"><span>${esc(TYPES[t].plural)}</span>${listOf(t).map((e) => {
        const on = d.refs.includes(e.id), hint = !on && mentioned.has(e.id) && !d.unrefs.includes(e.id);
        return `<button type="button" class="cb-pick${on || hint ? " on" : ""}${hint ? " auto" : ""}" style="--rc:${rgbOf(t, e)}" data-cb="ref" data-id="${esc(e.id)}" title="${hint ? "Named in the text, so it'll be linked" : ""}">${icon(on || hint ? "check" : "plus")}${esc(labelOf(t, e))}</button>`;
      }).join("")}</div>` : "").join("");
      body = `<div class="cb-form">
        ${fieldHTML({ k: "at", label: "When (server time)", type: "datetime" }, d)}
        <div class="cb-field"><label>&nbsp;</label><label class="cb-check-label"><input type="checkbox" data-cb-k="approx" ${d.approx ? "checked" : ""}>Approximate time</label></div>
        <div class="cb-field wide"><label>Kind</label><div class="cb-roles">${EVENT_KINDS.map((k) => `<button type="button" class="cb-role${d.kind === k.id ? " on" : ""}" style="--rc:${k.rgb}" data-cb="ev-kind" data-k="${k.id}">${esc(k.label)}</button>`).join("")}</div></div>
        ${fieldHTML({ k: "text", label: "What happened", ph: "e.g. Located the suspect vehicle unoccupied on Forum Drive", req: true, wide: true }, d)}
        ${fieldHTML({ k: "details", label: "More detail", type: "textarea", rows: 4, ph: "Optional. Anything else that belongs in the narrative for this moment.", wide: true }, d)}
        <div class="cb-field wide"><label>Who and what was involved</label>${picker ? `<div class="cb-picker">${picker}</div><small>Anything you name in the text is linked automatically (shown ticked). Click to change.</small>` : `<small>Add people, vehicles, evidence or places to the case and you can link them here.</small>`}</div>
      </div>`;
      foot = (m.isNew ? "" : `<button type="button" class="btn danger-ghost cb-btn" data-cb="delete-event" data-id="${esc(d.id)}">${icon("trash")}Delete</button><span class="spacer"></span>`) + cancel + saveBtn(m.isNew ? "Add to timeline" : "Save");
    } else if (m.kind === "statement") {
      const p = find(m.personId);
      title = `${m.isNew ? "Statement from" : "Edit statement from"} ${p ? p.e.name : "person"}`;
      body = `<div class="cb-form">
        ${fieldHTML({ k: "at", label: "Taken (server time)", type: "datetime" }, m.draft)}
        ${fieldHTML({ k: "by", label: "Taken by", ph: "e.g. Officer J. Doe" }, m.draft)}
        ${fieldHTML({ k: "text", label: "Statement", type: "textarea", rows: 9, ph: "What they said, in your words or theirs. This goes into the report as their Statement Summary.", wide: true, req: true }, m.draft)}
        ${fieldHTML({ k: "link", label: "Recording link", ph: "Optional: Streamable or YouTube link", wide: true }, m.draft)}
      </div>`;
      foot = (m.isNew ? "" : `<button type="button" class="btn danger-ghost cb-btn" data-cb="delete-statement">${icon("trash")}Delete</button><span class="spacer"></span>`) + cancel + saveBtn(m.isNew ? "Add statement" : "Save");
    } else if (m.kind === "connect") {
      const from = find(m.from);
      const others = allEntities().filter((x) => x.e.id !== m.from);
      title = "Connect";
      body = `<div class="cb-form">
        <div class="cb-field wide"><label>From</label><div>${chip(m.from)}</div></div>
        ${fieldHTML({ k: "label", label: "How they're tied", ph: "e.g. Driver of", list: "cbLinkLabels", wide: true, req: true }, m.draft)}
        <div class="cb-field wide"><label for="cbf_to">To<i>Required</i></label><select id="cbf_to" class="cb-select full" data-cb-k="to"><option value="">Pick one</option>${TYPE_KEYS.map((t) => { const xs = others.filter((x) => x.t === t); return xs.length ? `<optgroup label="${esc(TYPES[t].plural)}">${xs.map((x) => `<option value="${esc(x.e.id)}"${m.draft.to === x.e.id ? " selected" : ""}>${esc(labelOf(x.t, x.e))}</option>`).join("")}</optgroup>` : ""; }).join("")}</select></div>
        <div class="cb-field wide"><small id="cbConnPreview">${connPreview(m)}</small></div>
        <datalist id="cbLinkLabels">${LINK_LABELS.map((l) => `<option value="${esc(l)}">`).join("")}</datalist>
      </div>`;
      foot = cancel + saveBtn("Connect");
    } else if (m.kind === "lead") {
      title = "Lead or to-do";
      body = `<div class="cb-form">${fieldHTML({ k: "text", label: "What needs doing", ph: "e.g. Pull CCTV from the 24/7", wide: true, req: true }, m.draft)}</div>`;
      foot = cancel + saveBtn("Add");
    }

    wrap.innerHTML = `<div class="cb-modal ${m.kind}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="cb-modal-head"><h2>${esc(title)}</h2><button type="button" class="cb-icon-btn" data-cb="modal-close" title="Close">${icon("x")}</button></div>
      <div class="cb-modal-body">${m.error ? `<div class="notice err"><span>${esc(m.error)}</span></div>` : ""}${body}</div>
      <div class="cb-modal-foot">${foot}</div>
    </div>`;
    wrap.querySelector(".cb-modal-body").scrollTop = scroll;
    const again = active && document.getElementById(active);
    if (again && wrap.contains(again)) again.focus();
    else if (!m.focused) {
      m.focused = true;
      const first = wrap.querySelector(".cb-modal-body input:not([type=checkbox]):not([type=datetime-local]):not([hidden]), .cb-modal-body textarea");
      if (first) setTimeout(() => first.focus(), 30);
    }
  }

  function connPreview(m) {
    const from = find(m.from), to = m.draft.to && find(m.draft.to);
    return `Reads as: <b>${esc(from ? labelOf(from.t, from.e) : "")}</b> ${esc((m.draft.label || "…").toLowerCase())} <b>${esc(to ? labelOf(to.t, to.e) : "…")}</b>`;
  }

  function openEntityEditor(t, id, preset) {
    let draft;
    if (id) { const f = find(id); if (!f) return; draft = clone(f.e); }
    else {
      draft = { id: uid({ person: "p_", vehicle: "v_", evidence: "e_", place: "l_" }[t]), media: [] };
      if (t === "person") Object.assign(draft, { role: "suspect", status: "Unknown", statements: [] });
      if (t === "vehicle") draft.status = "Unknown";
      if (t === "evidence") Object.assign(draft, { exhibit: `E-${S.doc.nextExhibit || S.doc.evidence.length + 1}`, kind: "Other", status: "Collected", collectedAt: nowStamp(), collectedBy: officerShort() });
      if (t === "place") draft.kind = "Scene";
      Object.assign(draft, preset || {});
    }
    S.modal = { kind: "entity", t, isNew: !id, draft };
    drawModal();
  }

  function officerShort() {
    const me = hub().getMe();
    const p = (me && me.profile) || {};
    return [p.rank, p.name].filter(Boolean).join(" ");
  }

  function saveModal() {
    const m = S.modal;
    if (!m) return;
    const d = m.draft;
    const fail = (msg) => { m.error = msg; drawModal(); };
    if (m.uploading) return;
    if (m.bad && Object.keys(m.bad).length) return fail("Check the date and time. Times are 24 hour server time, like 03:17 or 17:30.");

    if (m.kind === "case") {
      if (!(d.title || "").trim()) return fail("Give the case a title.");
      if (m.isNew) return createCase(d);
      ["title", "number", "type", "location", "occurredAt", "incidentLabel"].forEach((k) => { S.doc[k] = (d[k] || "").trim(); });
    } else if (m.kind === "entity") {
      const t = m.t;
      FIELDS[t].forEach((f) => { if (typeof d[f.k] === "string") d[f.k] = f.type === "textarea" ? d[f.k].replace(/\s+$/, "") : d[f.k].trim(); });
      if (t === "vehicle" && d.plate) d.plate = d.plate.toUpperCase().replace(/\s+/g, "");
      if ((t === "person" || t === "place") && !d.name) return fail(`Give the ${TYPES[t].label.toLowerCase()} a name. For someone you can't identify yet, use something like Unknown male 1.`);
      if (t === "vehicle" && !d.model && !d.plate) return fail("Add the make and model or the plate.");
      if (t === "evidence" && !d.title) return fail("Say what the evidence is.");
      if (t === "person" && d.role !== "suspect") delete d.charges;
      const list = listOf(t);
      const i = list.findIndex((x) => x.id === d.id);
      if (i >= 0) list[i] = d;
      else {
        list.push(d);
        if (t === "evidence") {
          const n = parseInt(String(d.exhibit).replace(/\D+/g, ""), 10);
          S.doc.nextExhibit = Math.max(S.doc.nextExhibit || 1, (Number.isFinite(n) ? n : 0) + 1, S.doc.evidence.length + 1);
        }
        if (m.ref) S.doc.links.push({ id: uid("k_"), a: m.ref.a || d.id, b: m.ref.b || d.id, label: m.ref.label });
      }
      S.modal = null; drawModal(); touch();
      if (m.isNew) openDrawer(d.id, !!S.stack.length);
      else drawDrawer();
      redraw();
      toast(m.isNew ? `${TYPES[t].label} added` : "Saved");
      return;
    } else if (m.kind === "event") {
      if (!(d.text || "").trim()) return fail("Say what happened.");
      d.text = d.text.trim(); d.details = (d.details || "").trim();
      if (!d.at) d.at = nowStamp();
      mentionsIn(`${d.text} ${d.details}`).forEach((id) => { if (!d.refs.includes(id) && !d.unrefs.includes(id)) d.refs.push(id); });
      const i = S.doc.events.findIndex((x) => x.id === d.id);
      if (i >= 0) S.doc.events[i] = d; else S.doc.events.push(d);
    } else if (m.kind === "statement") {
      if (!(d.text || "").trim()) return fail("Write down what they said.");
      const p = find(m.personId);
      if (!p) return;
      d.text = d.text.trim();
      const i = p.e.statements.findIndex((x) => x.id === d.id);
      if (i >= 0) p.e.statements[i] = d; else p.e.statements.push(d);
    } else if (m.kind === "connect") {
      if (!(d.label || "").trim()) return fail("Say how they're tied, e.g. Driver of.");
      if (!d.to || !find(d.to)) return fail("Pick what it's connected to.");
      S.doc.links.push({ id: uid("k_"), a: m.from, b: d.to, label: d.label.trim().replace(/^./, (c) => c.toUpperCase()) });
    } else if (m.kind === "lead") {
      if (!(d.text || "").trim()) return fail("Write the lead.");
      S.doc.leads.push({ id: uid("d_"), text: d.text.trim(), done: false });
    }
    S.modal = null;
    drawModal();
    touch();
    drawDrawer();
    redraw();
  }

  async function createCase(d) {
    const m = S.modal;
    m.uploading = 1; drawModal(); // reuse the busy state on the button
    const doc = Object.assign(blankCase(), { title: d.title.trim(), number: (d.number || "").trim(), type: (d.type || "").trim(), location: (d.location || "").trim(), occurredAt: d.occurredAt || "", incidentLabel: (d.incidentLabel || "").trim() });
    const r = await hub().postJSON("/api/cases?action=create", { data: doc });
    m.uploading = 0;
    if (!r.ok) { m.error = r.body.error || "Couldn't create the case."; drawModal(); return; }
    S.modal = null; drawModal();
    S.list = null;
    Object.assign(S, { id: r.body.case.id, doc: normalize(r.body.case.data), version: r.body.case.version, conflict: false, saveErr: null, dirty: false, stack: [], focus: null, tlFilter: "", trace: null });
    location.hash = `#/cases/${r.body.case.id}`;
  }

  // ---------- Lightbox ----------
  function drawLight() {
    let el = document.getElementById("cbLight");
    if (!S.light) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "cbLight"; el.className = "cb-light"; document.body.appendChild(el); }
    const { items, i } = S.light;
    const info = mediaInfo(items[i]);
    const stage = info.type === "image"
      ? `<img src="${esc(info.full)}" alt="">`
      : `<iframe src="${esc(info.embed)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    el.innerHTML = `<div class="cb-light-stage" data-cb="light-close">${stage}</div>
      <div class="cb-light-bar">
        ${items.length > 1 ? `<button type="button" class="cb-icon-btn" data-cb="light-prev" title="Previous">${icon("chevL")}</button><span>${i + 1} of ${items.length}</span><button type="button" class="cb-icon-btn" data-cb="light-next" title="Next">${icon("chevR")}</button>` : ""}
        ${info.href ? `<a class="btn sm" href="${esc(info.href)}" target="_blank" rel="noopener noreferrer">Open original</a>` : ""}
        <button type="button" class="cb-icon-btn" data-cb="light-close" title="Close">${icon("x")}</button>
      </div>`;
  }

  function viewMedia(mid) {
    const top = S.stack[S.stack.length - 1];
    const f = find(top);
    if (!f) return;
    const items = f.e.media.filter((m) => ["image", "video"].includes(mediaInfo(m).type));
    const i = items.findIndex((m) => m.id === mid);
    if (i < 0) return;
    S.light = { items, i };
    drawLight();
  }

  // ---------- actions ----------
  function confirmDelete(id) {
    const f = find(id);
    if (!f) return;
    const n = connectionsOf(id).length, ev = eventsOf(id).length;
    const extra = [n ? plural(n, "connection") : "", ev ? `its link to ${plural(ev, "timeline event")} (the events stay)` : ""].filter(Boolean).join(" and ");
    if (!window.confirm(`Delete ${labelOf(f.t, f.e)}?${extra ? ` This also removes ${extra}.` : ""}`)) return;
    deleteEntity(id);
    if (S.modal && S.modal.draft && S.modal.draft.id === id) S.modal = null;
    drawModal(); touch(); drawDrawer(); redraw();
    toast("Deleted");
  }

  async function copyText(text, msg) {
    await hub().copy(text);
    toast(msg || "Copied");
  }

  document.addEventListener("click", async (e) => {
    // Close open menus when clicking elsewhere.
    document.querySelectorAll("details.cb-menu[open]").forEach((dt) => { if (!dt.contains(e.target)) dt.removeAttribute("open"); });
    const el = e.target.closest("[data-cb]");
    if (!el) return;
    const a = el.dataset.cb;
    const id = el.dataset.id;
    const menu = el.closest("details.cb-menu");
    if (menu) menu.removeAttribute("open");
    const m = S.modal;

    switch (a) {
      case "list-retry": S.listErr = null; renderList(); break;
      case "list-filter": S.listFilter = el.dataset.f; renderList(); break;
      case "new-case": S.modal = { kind: "case", isNew: true, draft: { title: "", number: "", type: "", location: "", occurredAt: nowStamp(), incidentLabel: "" } }; drawModal(); break;
      case "edit-case": S.modal = { kind: "case", isNew: false, draft: clone({ title: S.doc.title, number: S.doc.number || "", type: S.doc.type || "", location: S.doc.location || "", occurredAt: S.doc.occurredAt || "", incidentLabel: S.doc.incidentLabel || "" }) }; drawModal(); break;
      case "toggle-closed": S.doc.status = S.doc.status === "closed" ? "active" : "closed"; touch(); redraw(); toast(S.doc.status === "closed" ? "Case closed" : "Case reopened"); break;
      case "delete-case": {
        if (!window.confirm(`Delete "${S.doc.title}" and everything in it? This can't be undone.`)) break;
        clearTimeout(saveTimer); S.dirty = false;
        const r = await hub().postJSON("/api/cases?action=delete", { id: S.id });
        if (!r.ok) { toast(r.body.error || "Couldn't delete the case.", true); break; }
        S.list = null; S.id = null; S.doc = null; closeOverlays();
        location.hash = "#/cases";
        toast("Case deleted");
        break;
      }
      case "reload-case": { const cid = S.id; S.id = null; S.conflict = false; S.dirty = false; render(`#/cases/${cid}`); break; }
      case "clear-search": hub().searchInput.value = ""; redraw(); break;

      case "add": openEntityEditor(el.dataset.t); break;
      case "add-event": {
        const ref = el.dataset.ref;
        S.modal = { kind: "event", isNew: true, draft: { id: uid("t_"), at: nowStamp(), approx: true, kind: "note", text: "", details: "", refs: ref ? [ref] : [], unrefs: [], created: Date.now() } };
        drawModal(); break;
      }
      case "add-lead": S.modal = { kind: "lead", isNew: true, draft: { text: "" } }; drawModal(); break;
      case "edit-event": {
        const ev = S.doc.events.find((x) => x.id === id);
        if (ev) { S.modal = { kind: "event", isNew: false, draft: clone(ev) }; drawModal(); }
        break;
      }
      case "delete-event":
        if (!window.confirm("Delete this timeline event?")) break;
        S.doc.events = S.doc.events.filter((x) => x.id !== id);
        S.modal = null; drawModal(); touch(); drawDrawer(); redraw(); toast("Event deleted");
        break;
      case "open": openDrawer(id, !!el.closest("#cbDrawer")); break;
      case "edit": openEntityEditor(find(id) ? find(id).t : null, id); break;
      case "delete": confirmDelete(id); break;
      case "dr-close": S.stack = []; drawDrawer(); break;
      case "dr-back": S.stack.pop(); drawDrawer(); break;
      case "connect": S.modal = { kind: "connect", from: id, draft: { label: "", to: "" } }; drawModal(); break;
      case "unlink": S.doc.links = S.doc.links.filter((l) => l.id !== id); touch(); drawDrawer(); redraw(); break;
      case "add-statement": S.modal = { kind: "statement", isNew: true, personId: id, draft: { id: uid("s_"), at: nowStamp(), by: officerShort(), text: "", link: "" } }; drawModal(); break;
      case "edit-statement": {
        const p = find(id);
        const s = p && p.e.statements.find((x) => x.id === el.dataset.s);
        if (s) { S.modal = { kind: "statement", isNew: false, personId: id, draft: clone(s) }; drawModal(); }
        break;
      }
      case "delete-statement": {
        if (!m || !window.confirm("Delete this statement?")) break;
        const p = find(m.personId);
        if (p) p.e.statements = p.e.statements.filter((x) => x.id !== m.draft.id);
        S.modal = null; drawModal(); touch(); drawDrawer(); redraw();
        break;
      }
      case "copy-label": { const f = find(id); if (f) copyText(evidenceLabel(f.e), "Label copied"); break; }

      case "lead-toggle": { const l = S.doc.leads.find((x) => x.id === id); if (l) { l.done = !l.done; touch(); redraw(); } break; }
      case "lead-rm": S.doc.leads = S.doc.leads.filter((x) => x.id !== id); touch(); redraw(); break;

      case "focus": {
        const nid = el.dataset.node;
        if (S.focus === nid) { openDrawer(nid); break; }
        S.focus = nid; redraw(); break;
      }
      case "unfocus": S.focus = null; redraw(); break;

      case "rep": S.doc.report[el.dataset.k] = el.dataset.v; touch(); redraw(); break;
      case "copy-report": copyText(buildReport().map((s) => s.full).join("\n\n"), "Full report copied"); break;
      case "copy-section": { const s = buildReport().find((x) => x.id === el.dataset.s); if (s) copyText(s.text, `${s.title} copied`); break; }

      // modal
      case "modal-close": S.modal = null; drawModal(); break;
      case "modal-save": saveModal(); break;
      case "role": if (m) { m.draft.role = el.dataset.role; drawModal(); } break;
      case "ev-kind": if (m) { m.draft.kind = el.dataset.k; drawModal(); } break;
      case "dt-now": if (m) { m.draft[el.dataset.k] = nowStamp(); if (m.bad) delete m.bad[el.dataset.k]; drawModal(); } break;
      case "ref": if (m) {
        const d = m.draft;
        const on = d.refs.includes(id) || (mentionsIn(`${d.text} ${d.details || ""}`).includes(id) && !d.unrefs.includes(id));
        d.refs = d.refs.filter((x) => x !== id);
        d.unrefs = d.unrefs.filter((x) => x !== id);
        if (on) d.unrefs.push(id); else d.refs.push(id);
        drawModal();
      } break;
      case "media-rm": if (m) { m.draft.media = m.draft.media.filter((x) => x.id !== el.dataset.mid); drawModal(); } break;
      case "media-link": if (m) addLinkFromInput(); break;

      // media viewer
      case "view-media": viewMedia(el.dataset.mid); break;
      case "light-close": if (e.target.closest("img, iframe")) break; S.light = null; drawLight(); break;
      case "light-prev": S.light.i = (S.light.i - 1 + S.light.items.length) % S.light.items.length; drawLight(); break;
      case "light-next": S.light.i = (S.light.i + 1) % S.light.items.length; drawLight(); break;
    }
  });

  function addLinkFromInput() {
    const m = S.modal;
    const input = document.querySelector("[data-cb-linkinput]");
    if (!m || !input) return;
    const url = safeUrl(input.value);
    if (!url) { toast("That doesn't look like a link. It should start with https://", true); return; }
    m.draft.media.push({ id: uid("m_"), kind: "url", url });
    input.value = "";
    drawModal();
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if ((t.dataset.cbSd || t.dataset.cbSt) && S.modal) {
      const k = t.dataset.cbSd || t.dataset.cbSt;
      const wrap = t.closest(".cb-dt");
      const date = wrap.querySelector("[data-cb-sd]").value;
      const raw = wrap.querySelector("[data-cb-st]").value;
      const time = raw.trim() ? readTime(raw) : "00:00";
      S.modal.bad = S.modal.bad || {};
      if (date && time) { S.modal.draft[k] = `${date}T${time}`; delete S.modal.bad[k]; }
      else if (!date && !raw.trim()) { S.modal.draft[k] = ""; delete S.modal.bad[k]; }
      else S.modal.bad[k] = true;
      return;
    }
    if (t.dataset.cbK && S.modal) {
      const k = t.dataset.cbK;
      if (t.type === "checkbox") S.modal.draft[k] = t.checked;
      else {
        if (t.classList.contains("cb-plate-input")) { const p = t.selectionStart; t.value = t.value.toUpperCase(); t.setSelectionRange(p, p); }
        S.modal.draft[k] = t.value;
      }
      if (S.modal.kind === "connect") { const pv = document.getElementById("cbConnPreview"); if (pv) pv.innerHTML = connPreview(S.modal); }
      return;
    }
    if (t.dataset.cbDoc && S.doc) {
      S.doc[t.dataset.cbDoc] = t.value;
      if (t.classList.contains("cb-auto")) { t.style.height = "auto"; t.style.height = Math.max(t.scrollHeight + 2, 96) + "px"; }
      touch();
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-cb-file]") && t.files.length) { uploadFiles([...t.files]); t.value = ""; return; }
    if (t.dataset.cbK && S.modal && t.tagName === "SELECT") {
      S.modal.draft[t.dataset.cbK] = t.value;
      if (S.modal.kind === "connect") { const pv = document.getElementById("cbConnPreview"); if (pv) pv.innerHTML = connPreview(S.modal); }
      return;
    }
    if (t.matches("[data-cb-tlfilter]")) { S.tlFilter = t.value; redraw(); return; }
    if (t.matches("[data-cb-boardevents]")) { S.boardEvents = t.checked; redraw(); return; }
    if (t.dataset.cbTrace) { S.trace = { from: t.dataset.cbTrace, to: t.value }; drawDrawer(); return; }
    if (t.dataset.cbRep && S.doc) {
      const k = t.dataset.cbRep;
      if (k.startsWith("sec:")) S.doc.report.sec[k.slice(4)] = t.checked;
      else if (k === "only") S.doc.report.only = t.checked;
      else S.doc.report[k] = t.value;
      touch(); redraw();
    }
  });

  document.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-cb-form]");
    if (!form) return;
    e.preventDefault();
    if (!S.doc) return;
    const kind = form.dataset.cbForm;
    if (kind === "log") {
      const input = form.querySelector("[name=text]");
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      const atInput = form.querySelector("[name=at]");
      let at = nowStamp();
      if (atInput.dataset.touched && atInput.value.trim() !== nowHM()) {
        const hm = readTime(atInput.value);
        if (!hm) { toast("Type the time as 24 hour server time, like 03:17.", true); atInput.focus(); return; }
        // Today's server date, or yesterday if that time hasn't happened yet (logging just after midnight).
        at = `${nowStamp().slice(0, 10)}T${hm}`;
        if (new Date(at + ":00Z").getTime() > Date.now() + 3600000) at = new Date(new Date(at + ":00Z").getTime() - 86400000).toISOString().slice(0, 16);
      }
      const refs = mentionsIn(text);
      S.doc.events.push({ id: uid("t_"), at, approx: true, kind: "note", text, details: "", refs, unrefs: [], created: Date.now() });
      touch(); redraw();
      const again = document.querySelector(form.classList.contains("compact") ? ".cb-log.compact .cb-log-text" : ".cb-log .cb-log-text");
      if (again) again.focus();
      toast(refs.length ? `Logged and linked to ${refs.map((r) => { const f = find(r); return labelOf(f.t, f.e); }).join(", ")}` : "Logged");
    } else if (kind === "lead") {
      const input = form.querySelector("[name=text]");
      const text = input.value.trim();
      if (!text) return;
      S.doc.leads.push({ id: uid("d_"), text, done: false });
      touch(); redraw();
      const again = document.getElementById("cbLeadInput");
      if (again) again.focus();
    }
  });

  // The log's time box follows the clock until you change it yourself.
  setInterval(() => {
    document.querySelectorAll(".cb-log [name=at]").forEach((i) => { if (!i.dataset.touched) i.value = nowHM(); });
  }, 10000);
  document.addEventListener("focusin", (e) => {
    if (e.target.matches(".cb-log [name=at]")) e.target.dataset.touched = "1";
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (S.light) { S.light = null; drawLight(); e.preventDefault(); return; }
      if (S.modal) { S.modal = null; drawModal(); e.preventDefault(); return; }
      if (document.activeElement === hub().searchInput) return;
      if (S.stack.length) { S.stack = []; drawDrawer(); e.preventDefault(); return; }
      if (S.focus) { S.focus = null; redraw(); }
      return;
    }
    if (S.light && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      S.light.i = (S.light.i + (e.key === "ArrowLeft" ? -1 : 1) + S.light.items.length) % S.light.items.length;
      drawLight();
      return;
    }
    if (e.key === "Enter" && S.modal) {
      const t = e.target;
      if (t.matches("[data-cb-linkinput]")) { e.preventDefault(); addLinkFromInput(); return; }
      if ((e.ctrlKey || e.metaKey) || (t.tagName === "INPUT" && t.type !== "checkbox" && t.closest(".cb-modal"))) { e.preventDefault(); saveModal(); }
    }
  });

  // Paste a screenshot straight into an editor.
  document.addEventListener("paste", (e) => {
    if (!S.modal || !S.modal.draft || !S.modal.draft.media) return;
    const files = [...(e.clipboardData ? e.clipboardData.items : [])].filter((i) => i.kind === "file" && /^image\//.test(i.type)).map((i) => i.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); uploadFiles(files); }
  });
  document.addEventListener("dragover", (e) => { const z = e.target.closest && e.target.closest("[data-cb-drop]"); if (z) { e.preventDefault(); z.classList.add("over"); } });
  document.addEventListener("dragleave", (e) => { const z = e.target.closest && e.target.closest("[data-cb-drop]"); if (z) z.classList.remove("over"); });
  document.addEventListener("drop", (e) => {
    const z = e.target.closest && e.target.closest("[data-cb-drop]");
    if (!z) return;
    e.preventDefault();
    z.classList.remove("over");
    const files = [...e.dataTransfer.files].filter((f) => /^image\//.test(f.type));
    if (files.length) uploadFiles(files);
    else { const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain"); if (safeUrl(url) && S.modal) { S.modal.draft.media.push({ id: uid("m_"), kind: "url", url: safeUrl(url) }); drawModal(); } }
  });

  // A dead image link shows an icon instead of a broken picture.
  document.addEventListener("error", (e) => {
    const t = e.target;
    if (t && t.tagName === "IMG" && t.closest(".cb-chip, .cb-card-visual, .cb-node-vis, .cb-dr-vis, .cb-thumb")) t.outerHTML = icon("image");
  }, true);

  window.LSPDCases = { render, leave };
})();
