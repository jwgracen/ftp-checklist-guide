// P1 Checklist Teaching Guide
// All content lives in data/checklist.json. This file only renders it.

(function () {
  const main = document.getElementById("main");
  const sidebar = document.getElementById("sidebar");
  const searchInput = document.getElementById("search");
  const toast = document.getElementById("toast");

  let data = null;
  const sent = new Set(); // "itemId:lineIndex" for lines already copied this visit

  // ---------- helpers ----------
  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Escape text and wrap every match of `q` in <mark>.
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
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1400);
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

  function scriptLines(item) {
    const lines = [];
    (item.script || []).forEach((part) => (part.lines || []).forEach((l) => lines.push(l)));
    return lines;
  }

  function itemText(item) {
    const parts = [item.title, item.summary || ""];
    (item.requirements || []).forEach((r) => {
      parts.push(r.heading || "", r.text || "", ...(r.points || []));
    });
    parts.push(...scriptLines(item), ...(item.trainerNotes || []));
    return parts.join(" \n ").toLowerCase();
  }

  // ---------- rendering ----------
  function renderSidebar(q) {
    let html = "";
    data.sections.forEach((sec) => {
      const items = sec.items.filter((it) => !q || itemText(it).includes(q.toLowerCase()));
      if (!items.length) return;
      html += `<div class="nav-section"><div class="nav-section-title">${esc(sec.title)}</div>`;
      items.forEach((it) => {
        html += `<a class="nav-link" href="#${esc(it.id)}" data-id="${esc(it.id)}">${esc(it.title)}</a>`;
      });
      html += `</div>`;
    });
    sidebar.innerHTML = html || `<p class="empty" style="padding:0 8px">No matches.</p>`;
  }

  function renderItem(sec, item, q) {
    const scriptMatch = q && scriptLines(item).some((l) => l.toLowerCase().includes(q.toLowerCase()));
    const notesMatch = q && (item.trainerNotes || []).some((l) => l.toLowerCase().includes(q.toLowerCase()));
    const totalLines = scriptLines(item).length;

    let reqs = "";
    (item.requirements || []).forEach((r) => {
      reqs += `<div class="req">`;
      // Heading punctuation: keep "Heading:" as is, run "Heading are conducted..." into the sentence,
      // otherwise end the heading with a period.
      let head = "";
      if (r.heading) {
        const h = r.heading;
        const runOn = r.text && /^[a-z]/.test(r.text);
        const punct = /[:.]$/.test(h) || runOn ? "" : ".";
        head = `<strong>${hl(h, q)}${punct}</strong>${r.text ? " " : ""}`;
      }
      reqs += `<p>${head}${hl(r.text || "", q)}</p>`;
      if (r.points && r.points.length) {
        reqs += `<ul>${r.points.map((p) => `<li>${hl(p, q)}</li>`).join("")}</ul>`;
      }
      reqs += `</div>`;
    });

    let script = "";
    if (totalLines) {
      let n = 0;
      script += `<details class="drop script" ${scriptMatch ? "open" : ""}>
        <summary>What to say in-game <span class="count">· ${totalLines} lines</span></summary>
        <div class="drop-body">
          <div class="script-tools">
            <button class="btn primary" data-action="copy-all" data-id="${esc(item.id)}">Copy full script</button>
            <button class="btn" data-action="reset" data-id="${esc(item.id)}">Reset sent lines</button>
          </div>
          <p class="hint" style="color:var(--muted);font-size:13px;margin:0 0 4px">Click any line to copy it. Copied lines fade so you can keep your place.</p>`;
      item.script.forEach((part) => {
        if (part.heading) script += `<div class="part-title">${esc(part.heading)}</div>`;
        (part.lines || []).forEach((line) => {
          const key = item.id + ":" + n;
          const ooc = /^\/(b|ooc|pm)\b/i.test(line.trim());
          script += `<div class="line${ooc ? " ooc" : ""}${sent.has(key) ? " sent" : ""}" data-key="${esc(key)}" data-line="${esc(line)}" title="Click to copy">
            <span class="num">${n + 1}</span>
            <span class="txt">${hl(line, q)}</span>
            <span class="copy-ico">${sent.has(key) ? "✓" : "copy"}</span>
          </div>`;
          n++;
        });
      });
      script += `</div></details>`;
    }

    let notes = "";
    if (item.trainerNotes && item.trainerNotes.length) {
      notes = `<details class="drop notes" ${notesMatch ? "open" : ""}>
        <summary>Trainer notes &amp; answers</summary>
        <div class="drop-body"><ul>${item.trainerNotes.map((t) => `<li>${hl(t, q)}</li>`).join("")}</ul></div>
      </details>`;
    }

    return `<article class="item" id="${esc(item.id)}">
      <div class="item-header"><div>
        <div class="item-tag">${esc(sec.title)}</div>
        <h2>${hl(item.title, q)}</h2>
      </div></div>
      ${item.summary ? `<p class="summary">${hl(item.summary, q)}</p>` : ""}
      ${reqs}
      ${script}
      ${notes}
    </article>`;
  }

  function render() {
    const q = searchInput.value.trim();
    renderSidebar(q);
    let html = "";
    data.sections.forEach((sec) => {
      const items = sec.items.filter((it) => !q || itemText(it).includes(q.toLowerCase()));
      if (!items.length) return;
      html += `<h3 class="section-title">${esc(sec.title)}</h3>`;
      items.forEach((it) => (html += renderItem(sec, it, q)));
    });
    main.innerHTML = html || `<p class="empty">Nothing on the checklist matches "${esc(q)}".</p>`;
  }

  // ---------- events ----------
  main.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (btn) {
      const id = btn.dataset.id;
      const item = data.sections.flatMap((s) => s.items).find((i) => i.id === id);
      if (!item) return;
      if (btn.dataset.action === "copy-all") {
        await copy(scriptLines(item).join("\n"));
        showToast("Full script copied");
      } else if (btn.dataset.action === "reset") {
        [...sent].forEach((k) => { if (k.startsWith(id + ":")) sent.delete(k); });
        document.querySelectorAll(`#${CSS.escape(id)} .line`).forEach((el) => {
          el.classList.remove("sent");
          el.querySelector(".copy-ico").textContent = "copy";
        });
        showToast("Lines reset");
      }
      return;
    }
    const line = e.target.closest(".line");
    if (line) {
      await copy(line.dataset.line);
      sent.add(line.dataset.key);
      line.classList.add("sent");
      line.querySelector(".copy-ico").textContent = "✓";
      showToast("Line copied");
    }
  });

  let searchTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 120);
  });

  document.getElementById("menuBtn").addEventListener("click", () => sidebar.classList.toggle("open"));
  sidebar.addEventListener("click", (e) => {
    if (e.target.closest(".nav-link")) sidebar.classList.remove("open");
  });

  // Highlight the nav link for the card currently on screen.
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        document.querySelectorAll(".nav-link").forEach((a) => a.classList.toggle("active", a.dataset.id === en.target.id));
      });
    },
    { rootMargin: "-80px 0px -70% 0px" }
  );
  const mo = new MutationObserver(() => {
    observer.disconnect();
    document.querySelectorAll(".item").forEach((el) => observer.observe(el));
  });
  mo.observe(main, { childList: true });

  // ---------- load ----------
  fetch("data/checklist.json", { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((json) => {
      data = json;
      if (json.title) {
        document.getElementById("siteTitle").textContent = json.title;
      }
      if (json.subtitle) {
        document.getElementById("siteSubtitle").textContent = json.subtitle;
      }
      render();
      if (location.hash) {
        const el = document.querySelector(location.hash);
        if (el) el.scrollIntoView();
      }
    })
    .catch(() => {
      main.innerHTML = `<p class="empty">Couldn't load the checklist data.</p>`;
    });
})();
