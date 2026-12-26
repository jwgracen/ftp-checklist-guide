// LSPD Hub: Citation narratives (admins only), at #/admin/narratives.
// Lists the wording the Traffic Citation Generator uses to write each infraction's narrative
// (as the Primary, as the Secondary, and as a 3rd or later infraction) with a pencil to edit it.
// Saved through /api/narratives; the generator loads the edited set every time it opens, and the
// hub tells an open generator to reload it after a save. Tokens like {last} are filled in by the
// generator, so editing a template never touches the officer's own details.

(function () {
  "use strict";

  const hub = () => window.LSPDHub;
  const esc = (s) => hub().esc(s == null ? "" : String(s));
  const icon = (n) => hub().icon(n);
  const toast = (m, err) => hub().showToast(m, err);

  // Penal code order, matching the generator's dropdowns.
  const INFRACTIONS = [
    { key: "no-license", code: "IC 403", name: "Failure to Produce Driver's License" },
    { key: "unregistered", code: "IC 406", name: "Unregistered Vehicle" },
    { key: "no-insurance", code: "IC 407", name: "No Insurance" },
    { key: "speeding-410", code: "IC 410", name: "Speeding" },
    { key: "excessive-speeding", code: "IC 411", name: "Excessive Speeding" },
    { key: "failure-to-stop", code: "IC 412", name: "Failure to Yield/Stop to a Traffic Control Device" },
    { key: "failure-to-yield", code: "IC 413", name: "Failure to Yield at Intersection" },
    { key: "crosswalk", code: "IC 415", name: "Failure to Yield for Crosswalk" },
    { key: "emergency-vehicle", code: "IC 416", name: "Failure to Yield to an Emergency Vehicle" },
    { key: "lane-entry", code: "IC 417", name: "Improper Lane Entry while Turning" },
    { key: "headlights", code: "IC 421", name: "Drive Without Headlights" },
    { key: "unsafe-reversing", code: "IC 422", name: "Unsafe Reversing" },
    { key: "obstructing-traffic", code: "IC 423", name: "Obstructing Traffic" },
    { key: "one-way", code: "IC 424", name: "Driving Against One-Way Traffic" },
    { key: "imprudent-driving", code: "IC 425", name: "Imprudent Driving" },
    { key: "electronic-device", code: "IC 426", name: "Use of an Electronic Device while Driving" },
    { key: "noise", code: "IC 427", name: "Vehicular Noise Violation" },
    { key: "tinted-windows", code: "IC 429", name: "Tinted Windows" },
    { key: "unsafe-vehicle", code: "IC 436", name: "Operation of Unsafe Motor Vehicle" },
    { key: "vespucci-beach", code: "IC 442", name: "Operation of an Unauthorized Vehicle on Vespucci Beach" },
  ];
  // In the order they're listed under each infraction.
  const PARTS = [
    { part: "primary", label: "As the Primary: opening", desc: "Starts the narrative when this is the Primary Infraction." },
    { part: "primaryLeniency", label: "As the Primary: opening with Leniency", desc: "Used instead of the opening when Leniency is ticked and the stop is cited down to IC 410. Speeding." },
    { part: "impounded", label: "Impounded line", desc: "Added right after this charge's line (Primary, Secondary or later) when Impounded is ticked." },
    { part: "notImpounded", label: "Not impounded line", desc: "Added right after this charge's line when Impounded is not ticked." },
    { part: "closing", label: "As the Primary: closing sentence", desc: "Ends the narrative when this is the Primary. Leave it empty for no closing line." },
    { part: "secondary", label: "As the Secondary infraction", desc: "The line added when this is the second infraction on the citation." },
    { part: "additional", label: "As a 3rd or later infraction", desc: "The line added when this is the third to sixth infraction. {connector} becomes \"Furthermore,\", then \"On top of that,\" and \"Beyond that,\", with \"Lastly,\" on the final one once there are two or more." },
  ];
  const GENERAL = [
    { key: "general.suspension", label: "License suspended line", desc: "Added near the end when License Suspended is ticked, for any charge." },
    { key: "general.impound", label: "Vehicle impounded line", desc: "Added near the end when Impounded is ticked for a charge other than No Insurance." },
  ];
  const TOKENS = [
    ["time", "Time of the stop", "14:32"],
    ["date", "Date of the stop", "26/DEC/2026"],
    ["name", "Driver's full name", "John Doe"],
    ["last", "Driver's last name", "Doe"],
    ["last's", "Last name, possessive", "Doe's"],
    ["vehicle", "Make and model", "Bravado Buffalo"],
    ["plate", "Identification plate", "4ABC123"],
    ["street", "Street of the stop", "Vinewood Boulevard"],
    ["street1", "Intersection street #1", "Elgin Avenue"],
    ["street2", "Intersection street #2", "Vinewood Boulevard"],
    ["mph", "Speed detected", "95"],
    ["days", "Days, for suspension and impound lines", "3 days"],
    ["connector", "Opening word for 3rd+ lines", "Furthermore,"],
  ];
  const TOKEN_NAMES = TOKENS.map((t) => t[0]);
  const SAMPLE = Object.fromEntries(TOKENS.map((t) => [t[0], t[2]]));

  // { templates, defaults, edits } from the API; editing = key being edited; draft = its text.
  let S = null;
  let loading = false;
  let editing = null;
  let draft = "";
  let saving = false;

  const labelFor = (key) => {
    if (key.startsWith("general.")) return GENERAL.find((g) => g.key === key).label;
    const [inf, part] = key.split(".");
    const i = INFRACTIONS.find((x) => x.key === inf);
    const p = PARTS.find((x) => x.part === part);
    return `${i ? i.name : inf}: ${p ? p.label : part}`;
  };

  // Template text as HTML with the tokens shown as chips.
  function tokenHtml(text) {
    if (!text) return `<em class="nv-empty">Empty: nothing is added</em>`;
    return esc(text).replace(/\{([^{}]+)\}/g, (m, k) => {
      const raw = k.replace(/&#39;|&#x27;/g, "'");
      return TOKEN_NAMES.includes(raw) ? `<span class="nv-tok">{${k}}</span>` : `<span class="nv-tok bad" title="Unknown placeholder">{${k}}</span>`;
    });
  }
  const fillSample = (text) => String(text || "").replace(/\{([^{}]+)\}/g, (m, k) => (k in SAMPLE ? SAMPLE[k] : m));
  const unknownTokens = (text) => (String(text).match(/\{[^{}]*\}/g) || []).map((t) => t.slice(1, -1)).filter((t) => !TOKEN_NAMES.includes(t));
  const clean = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s{2,}/g, " ").trim();

  function rowHtml(key, label, desc) {
    if (!S || !(key in S.defaults)) return "";
    const text = S.templates[key];
    const edit = S.edits[key];
    const status = edit
      ? `<span class="nv-badge edited" title="${esc("Edited by " + (edit.updatedBy || "an admin") + " on " + hub().fmtDate(edit.updatedAt))}">Edited</span>`
      : `<span class="nv-badge">Default</span>`;
    if (editing === key) {
      const bad = unknownTokens(draft);
      return `<div class="nv-row editing" data-key="${esc(key)}">
        <div class="nv-row-head"><div><strong>${esc(label)}</strong><small>${esc(desc)}</small></div>${status}</div>
        <div class="nv-tokens"><span>Insert</span>${TOKENS.map((t) => `<button type="button" class="nv-token" data-nv-token="${esc(t[0])}" title="${esc(t[1])}">{${esc(t[0])}}</button>`).join("")}</div>
        <textarea class="nv-input" id="nvInput" rows="5" maxlength="2000" spellcheck="true">${esc(draft)}</textarea>
        <div class="nv-preview"><span>Preview with example details</span><p id="nvPreview">${esc(fillSample(draft)) || "<em>Empty: nothing is added</em>"}</p></div>
        <p class="nv-warn" id="nvWarn"${bad.length ? "" : " hidden"}>${bad.length ? `Unknown placeholder: {${esc(bad[0])}}. Use one from the Insert row.` : ""}</p>
        <div class="nv-actions">
          <button type="button" class="btn primary sm" data-nv="save"${saving ? " disabled" : ""}>${icon("check")}Save</button>
          <button type="button" class="btn sm" data-nv="cancel">Cancel</button>
          ${draft !== S.defaults[key] ? `<button type="button" class="btn sm" data-nv="use-default" title="Put the built-in wording back in the box">Use built-in wording</button>` : ""}
          ${edit ? `<small class="nv-edited-by">Last edited by ${esc(edit.updatedBy || "an admin")} on ${esc(hub().fmtDate(edit.updatedAt))}</small>` : ""}
        </div>
      </div>`;
    }
    return `<div class="nv-row" data-key="${esc(key)}">
      <div class="nv-row-head"><div><strong>${esc(label)}</strong><small>${esc(desc)}</small></div>${status}
        <button type="button" class="nv-pencil" data-nv="edit" data-key="${esc(key)}" title="Edit this wording" aria-label="Edit ${esc(labelFor(key))}">${icon("pencil")}</button></div>
      <p class="nv-text">${tokenHtml(text)}</p>
    </div>`;
  }

  function render() {
    const me = hub().getMe();
    if (!me || me.role !== "admin") { location.hash = "#/"; return; }
    hub().setCrumbs([["Dashboard", "#/"], ["Accounts", "#/admin"], ["Citation narratives"]], "Citation narratives");
    const app = hub().app;
    const gen = hub().toolById("citations");
    const head = `<div style="${hub().tcStyle(gen && gen.color)}">${hub().adminTabs("narratives")}
      <header class="detail-head">
        <span class="detail-icon">${icon("doc")}</span>
        <div><div class="card-sec">Traffic Citation Generator</div><h1>Citation narratives</h1>
        <p>The wording the generator writes for each infraction. Click the pencil to change it. Words in braces, like {last} or {plate}, are filled in from the officer's report, so the driver's name, vehicle, plate and location always stay correct. Changes apply to every officer the next time they open the generator.</p></div>
      </header>`;
    if (!S) {
      app.innerHTML = head + `<p class="loading">Loading narratives…</p></div>`;
      load();
      return;
    }
    const edited = Object.keys(S.edits).length;
    const legend = `<section class="panel nv-legend">
        <div class="panel-title"><span class="panel-ico">${icon("bolt")}</span>Placeholders</div>
        <div class="nv-legend-grid">${TOKENS.map((t) => `<div><span class="nv-tok">{${esc(t[0])}}</span><small>${esc(t[1])}, e.g. <b>${esc(t[2])}</b></small></div>`).join("")}</div>
        <p class="hint">How a narrative is put together: the Primary's opening, then the Secondary's line, then one line for each 3rd or later infraction, then the License Suspended and Impounded lines, then the Primary's closing sentence. ${edited ? `${edited} ${edited === 1 ? "line has" : "lines have"} been edited.` : "Every line is using the built-in wording."}</p>
      </section>`;
    const cards = INFRACTIONS.map((inf) => {
      const rows = PARTS.map((p) => rowHtml(inf.key + "." + p.part, p.label, p.desc)).join("");
      return `<section class="panel nv-card" id="nv-${esc(inf.key)}">
        <div class="nv-card-head"><span class="nv-code">${esc(inf.code)}</span><h2>${esc(inf.name)}</h2></div>
        ${rows}
      </section>`;
    }).join("");
    const general = `<section class="panel nv-card" id="nv-general">
        <div class="nv-card-head"><span class="nv-code">All charges</span><h2>Suspension and impound lines</h2></div>
        ${GENERAL.map((g) => rowHtml(g.key, g.label, g.desc)).join("")}
      </section>`;
    const jump = `<div class="qc-tabs nv-jump">${INFRACTIONS.map((i) => `<a class="chip" href="#/admin/narratives" data-nv-jump="nv-${esc(i.key)}">${esc(i.code.replace("IC ", ""))}. ${esc(i.name)}</a>`).join("")}<a class="chip" href="#/admin/narratives" data-nv-jump="nv-general">Suspension and impound</a></div>`;
    app.innerHTML = head + legend + jump + `<div class="nv-list">${cards}${general}</div></div>`;
    if (editing) {
      const ta = document.getElementById("nvInput");
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
  }

  async function load() {
    if (loading) return;
    loading = true;
    const r = await hub().api("/api/narratives", { cache: "no-store" });
    loading = false;
    if (!r.ok) {
      const l = hub().app.querySelector(".loading");
      if (l) l.textContent = r.body.error || "Couldn't load the narratives.";
      return;
    }
    S = r.body;
    if (location.hash === "#/admin/narratives") render();
  }

  // Keep the page where it is while one row re-renders.
  function rerenderKeepingScroll() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }

  async function save(action) {
    if (!editing || saving) return;
    const key = editing;
    const text = clean(draft);
    if (action === "save") {
      const bad = unknownTokens(text);
      if (bad.length) { toast(`Unknown placeholder: {${bad[0]}}`, true); return; }
      if (text === clean(S.templates[key])) { editing = null; rerenderKeepingScroll(); return; }
    }
    saving = true;
    const r = await hub().postJSON("/api/narratives?action=" + action, { key, text, base: S.templates[key] });
    saving = false;
    if (!r.ok) {
      toast(r.body.error || "Couldn't save.", true);
      if (r.status === 409) { S = null; editing = null; render(); }
      return;
    }
    S = r.body;
    editing = null;
    rerenderKeepingScroll();
    toast(S.edits[key] ? "Narrative saved" : "Back to the built-in wording");
    hub().broadcast({ type: "lspdhub:narratives" });
  }

  function insertToken(name) {
    const ta = document.getElementById("nvInput");
    if (!ta) return;
    const t = "{" + name + "}";
    const a = ta.selectionStart, b = ta.selectionEnd;
    ta.value = ta.value.slice(0, a) + t + ta.value.slice(b);
    ta.focus();
    ta.setSelectionRange(a + t.length, a + t.length);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }

  document.addEventListener("click", (e) => {
    if (location.hash !== "#/admin/narratives" || !S) return;
    const jump = e.target.closest("[data-nv-jump]");
    if (jump) {
      e.preventDefault();
      const el = document.getElementById(jump.dataset.nvJump);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const tok = e.target.closest("[data-nv-token]");
    if (tok) { e.preventDefault(); insertToken(tok.dataset.nvToken); return; }
    const btn = e.target.closest("[data-nv]");
    if (!btn) return;
    const a = btn.dataset.nv;
    if (a === "edit") {
      if (editing && clean(draft) !== clean(S.templates[editing]) && !window.confirm("Discard your changes to the line you're editing?")) return;
      editing = btn.dataset.key;
      draft = S.templates[editing] || "";
      rerenderKeepingScroll();
    } else if (a === "cancel") {
      editing = null;
      rerenderKeepingScroll();
    } else if (a === "use-default") {
      draft = S.defaults[editing] || "";
      rerenderKeepingScroll();
    } else if (a === "save") {
      save(clean(draft) === clean(S.defaults[editing]) && S.edits[editing] ? "reset" : "save");
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id !== "nvInput") return;
    draft = e.target.value;
    const p = document.getElementById("nvPreview");
    if (p) p.innerHTML = esc(fillSample(clean(draft))) || "<em>Empty: nothing is added</em>";
    const w = document.getElementById("nvWarn");
    if (w) {
      const bad = unknownTokens(draft);
      w.hidden = !bad.length;
      w.textContent = bad.length ? `Unknown placeholder: {${bad[0]}}. Use one from the Insert row.` : "";
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.id !== "nvInput") return;
    if (e.key === "Escape") { editing = null; rerenderKeepingScroll(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(clean(draft) === clean(S.defaults[editing]) && S.edits[editing] ? "reset" : "save"); }
  });

  window.LSPDNarratives = {
    render,
    // Leaving the page drops any unsaved edit and reloads fresh data next time.
    leave() { editing = null; S = null; },
  };
})();
