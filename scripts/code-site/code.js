// The code pages work without this. It fetches the next page when a link is pointed at or touched, answers searches while
// typing, shows a chosen change beside the list, copies a file, and puts the visitor's own device first among the downloads.
(() => {
  const $ = (s, from = document) => from.querySelector(s);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ── The next page, ahead of time ────────────────────────────────────────
  const fetched = new Set([location.pathname]);
  const saving = navigator.connection?.saveData;
  /** The page has rules for it then (build.mjs), and draws the next page instead of only fetching it. */
  const draws = HTMLScriptElement.supports?.("speculationrules");
  const ahead = (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || saving || draws || a.origin !== location.origin || !a.pathname.startsWith("/code/") || /\.\w+$/.test(a.pathname) || fetched.has(a.pathname)) return;
    fetched.add(a.pathname);
    const l = el("link");
    l.rel = "prefetch";
    l.href = a.pathname;
    document.head.append(l);
  };
  let wait;
  document.addEventListener("pointerover", (e) => {
    clearTimeout(wait);
    if (e.pointerType === "mouse") wait = setTimeout(() => ahead(e), 60);
  });
  for (const on of ["pointerdown", "touchstart", "focusin"]) document.addEventListener(on, ahead, { passive: true });

  // "/" goes to the search, as on many pages with code.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, textarea, select, [contenteditable]")) return;
    const box = [...document.querySelectorAll(".seek input")].find((i) => i.offsetParent);
    if (!box) return;
    e.preventDefault();
    box.focus();
  });

  // ── A file ──────────────────────────────────────────────────────────────
  const copy = $("[data-copy]");
  if (copy && navigator.clipboard && $(".listing")) {
    copy.hidden = false;
    copy.addEventListener("click", async () => {
      const text = [...document.querySelectorAll(".listing .l")].map((l) => l.textContent.replace(/\n$/, "")).map((l) => (l === " " ? "" : l)).join("\n");
      const said = copy.textContent;
      copy.textContent = await navigator.clipboard.writeText(`${text}\n`).then(() => "Copied", () => "Couldn't copy it");
      setTimeout(() => (copy.textContent = said), 2000);
    });
  }

  // ── What's new: the chosen change beside the list, where there's room ────
  const pane = $("#pane");
  if (pane) {
    const wide = matchMedia("(min-width: 1000px)");
    let latest = 0;
    const mark = (a) => {
      for (const o of document.querySelectorAll(".entries a.on")) {
        o.classList.remove("on");
        o.removeAttribute("aria-current");
      }
      a?.classList.add("on");
      a?.setAttribute("aria-current", "true");
    };
    if (wide.matches) mark($(".entries a[data-change]"));
    document.addEventListener("click", async (e) => {
      const a = e.target.closest(".entries a[data-change]");
      if (!a || !wide.matches || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const mine = ++latest;
      mark(a);
      try {
        const res = await fetch(a.href);
        if (!res.ok) throw new Error();
        const doc = new DOMParser().parseFromString(await res.text(), "text/html");
        if (mine !== latest) return;
        const more = el("p");
        const go = el("a", "btn btn-primary", "See the code of this change");
        go.href = a.href;
        more.append(go);
        pane.replaceChildren(el("h2", "big", doc.querySelector("h1").textContent), ...doc.querySelector("#detail").childNodes, more);
        pane.scrollTop = 0;
        pane.focus({ preventScroll: true });
      } catch {
        location.href = a.href;
      }
    });
    // With the keyboard, back from the change to where one was in the list.
    pane.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" && !(e.key === "Tab" && e.shiftKey && e.target === pane)) return;
      const a = $(".entries a.on");
      if (!a) return;
      e.preventDefault();
      a.focus();
    });
  }

  // ── Downloads ───────────────────────────────────────────────────────────
  const devices = $("#devices");
  if (devices) {
    const ua = navigator.userAgent;
    const os = /android/i.test(ua) ? "android" : /iphone|ipad|ipod/i.test(ua) || (/mac/i.test(ua) && navigator.maxTouchPoints > 1) ? "web" : /mac/i.test(ua) ? "mac" : /windows/i.test(ua) ? "windows" : /linux/i.test(ua) ? "linux" : null;
    const mine = os && $(`[data-os="${os}"]`, devices);
    if (mine) {
      mine.classList.add("mine");
      mine.querySelector(".btn").classList.replace("btn-secondary", "btn-primary");
      devices.prepend(mine);
    }
  }
  if ($("[data-version]")) {
    fetch("/api/latest")
      .then((r) => (r.ok ? r.json() : null))
      .then((rel) => {
        const version = /^v(\d+\.\d+\.\d+)$/.exec(rel?.tag_name ?? "")?.[1];
        if (!version) return;
        for (const e of document.querySelectorAll("[data-version]")) e.textContent = version;
        for (const a of document.querySelectorAll("[data-file]")) {
          const file = rel.assets.find((f) => f.name.endsWith(a.dataset.file) && f.browser_download_url.startsWith("https://github.com/KingCreeper531/StormCentral/releases/download/"));
          if (!file) continue;
          a.href = file.browser_download_url;
          if (file.size) $("small", a).textContent = `${Math.round(file.size / 1048576)} MB`;
        }
      })
      .catch(() => {});
  }

  // ── Search ──────────────────────────────────────────────────────────────
  const results = $("#results");
  if (!results) return;
  const box = $("#find");
  const found = $("#found");
  results.className = "results";
  const kept = new Map();
  const load = (url) => {
    if (!kept.has(url))
      kept.set(
        url,
        fetch(url).then((r) => {
          if (!r.ok) throw new Error(url);
          return r.json();
        }).catch((e) => {
          kept.delete(url);
          throw e;
        }),
      );
    return kept.get(url);
  };
  const names = () => load("/code/search/names.json");
  const at = (p) => `/code/files/${p.replace(/(^|\/)index\.html$/, "$1index-html").split("/").map(encodeURIComponent).join("/")}/`;

  /** Letters without their signs, as many as before: the pieces of the search are made the same way (search-index.mjs). */
  const bare = (s) => s.toLowerCase().replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0]);

  /** Text with what was searched for marked. Built from text nodes: what is found can never become a tag. */
  const marked = (text, terms, into) => {
    const low = bare(text);
    let i = 0;
    while (i < text.length) {
      let from = -1;
      let length = 0;
      for (const t of terms) {
        const k = low.indexOf(t, i);
        if (k >= 0 && (from < 0 || k < from)) [from, length] = [k, t.length];
      }
      if (from < 0) break;
      into.append(text.slice(i, from), el("mark", "", text.slice(from, from + length)));
      i = from + length;
    }
    into.append(text.slice(i));
    return into;
  };
  const group = (title, rows) => {
    const s = el("section");
    const ul = el("ul", "list");
    ul.append(...rows);
    s.append(el("h2", "", title), ul);
    return s;
  };
  const row = (href, title, text, terms, cls) => {
    const li = el("li", cls);
    const a = el("a");
    a.href = href;
    a.append(marked(title, terms, el("b")), marked(text ?? "", terms, el("span")));
    li.append(a);
    return li;
  };

  /** Files that have every term in a word of theirs: Map path → line of the last term's first place. */
  async function inside(terms, shards) {
    let all = null;
    let many = false;
    for (const t of terms.filter((x) => /^[a-z][a-z0-9_]{2,}$/.test(x))) {
      // The piece whose name is the longest start of the word, and those with more letters while the word is still short.
      const start = shards.filter((k) => t.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      const keys = [...(start ? [start] : []), ...shards.filter((k) => k.startsWith(t) && k !== start)].slice(0, 6);
      const here = new Map();
      for (const s of await Promise.all(keys.map((k) => load(`/code/search/w/${k}.json`))))
        for (const [word, places] of Object.entries(s.w)) {
          if (!word.startsWith(t)) continue;
          if (places[0] > (places.length - 1) / 2) many = true;
          for (let i = 1; i < places.length; i += 2) {
            const p = s.p[places[i]];
            const exact = word === t;
            const had = here.get(p);
            if (!had || (exact && !had.exact)) here.set(p, { line: places[i + 1], exact });
          }
        }
      all = all ? new Map([...here].filter(([p]) => all.has(p))) : here;
    }
    return { files: all ?? new Map(), many };
  }

  /** The lines themselves, from the files' own pages, for the first few. */
  async function lines(list, terms, mine) {
    for (const { path, line, li } of list) {
      try {
        const kept = `${at(path)}#text`;
        if (!pages.has(kept)) pages.set(kept, fetch(at(path)).then((r) => r.text()).then((t) => new DOMParser().parseFromString(t, "text/html")));
        const doc = await pages.get(kept);
        if (mine !== run) return;
        const text = doc.getElementById(`L${line}`)?.textContent.trim().slice(0, 220);
        if (text) $("span", li).replaceChildren(`Line ${line}`, marked(text, terms, el("span", "line")));
      } catch {
        // The number of the line stays.
      }
    }
  }
  const pages = new Map();
  let run = 0;

  async function look(q) {
    const mine = ++run;
    // Quotes and a question mark around a word aren't searched for.
    const terms = [...new Set(bare(q).split(/\s+/).map((t) => t.replace(/^[^\p{L}\p{N}#_./]+|[^\p{L}\p{N}_/+]+$/gu, "")).filter(Boolean))].slice(0, 6);
    const said = q.trim().length > 60 ? `${q.trim().slice(0, 60)} …` : q.trim();
    if (!terms.length || q.trim().length < 2) {
      results.replaceChildren();
      found.textContent = "Type a word, such as tornado, snow or widget.";
      return;
    }
    results.classList.add("old");
    let n;
    try {
      n = await names();
    } catch {
      if (mine === run) found.textContent = "The search can't be loaded right now. Check your connection and try again.";
      return;
    }
    if (mine !== run) return;
    const every = (s) => {
      const low = bare(s);
      return terms.every((t) => low.includes(t));
    };
    const out = [];
    const texts = [...n.folders.map(([p, name, w]) => [at(p), name, w]), ...n.texts].filter(([, a, b]) => every(`${a} ${b}`));
    if (texts.length) out.push(group("Parts and texts", texts.slice(0, 6).map(([to, a, b]) => row(to, a, b, terms))));
    const changes = n.changes.filter(([id, t]) => every(t) || (terms.length === 1 && terms[0].replace("#", "") === id));
    if (changes.length) out.push(group(changes.length > 8 ? `What's new, 8 of ${changes.length}` : "What's new", changes.slice(0, 8).map(([id, t, d]) => row(`/code/change/${id}/`, t, d, terms, "change"))));
    const base = (p) => p.split("/").pop().toLowerCase();
    const files = n.files.filter(([p, t]) => every(`${p} ${t ?? ""}`)).sort((a, b) => /test\./.test(a[0]) - /test\./.test(b[0]) || terms.some((t) => base(b[0]).startsWith(t)) - terms.some((t) => base(a[0]).startsWith(t)) || a[0].length - b[0].length);
    if (files.length) out.push(group(files.length > 12 ? `Files, 12 of ${files.length}` : "Files", files.slice(0, 12).map(([p, t]) => row(at(p), t ?? p.split("/").pop(), p, terms, "file"))));
    const show = (more, waiting) => {
      results.replaceChildren(...out, ...more);
      results.classList.remove("old");
      const count = texts.length + changes.length + files.length;
      found.textContent = waiting ? "Looking inside the code …" : count || more.length ? `Found for "${said}".` : `Nothing found for "${said}". Try one shorter word.`;
    };
    show([], true);
    try {
      const { files: hits, many } = await inside(terms, n.shards);
      if (mine !== run) return;
      const list = [...hits].map(([path, h]) => ({ path, ...h })).sort((a, b) => b.exact - a.exact || /test\./.test(a.path) - /test\./.test(b.path) || a.path.length - b.path.length);
      const first = list.slice(0, 15).map((h) => ({ ...h, li: row(`${at(h.path)}#L${h.line}`, h.path.split("/").pop(), `Line ${h.line}, ${h.path}`, terms, "file") }));
      show(first.length ? [group(list.length > 15 ? `In the code, 15 of ${many ? "more than " : ""}${list.length}` : "In the code", first.map((h) => h.li))] : [], false);
      if (!saving) void lines(first.slice(0, 5), terms, mine);
    } catch {
      if (mine !== run) return;
      show([], false);
      found.textContent = "Looking inside the code didn't work. Check your connection and try again.";
    }
  }

  let typing;
  const now = () => {
    const q = box.value;
    const url = new URL(location.href);
    if (q.trim()) url.searchParams.set("q", q.trim());
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
    void look(q);
  };
  box.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(now, 90);
  });
  box.addEventListener("focus", () => void names().catch(() => {}), { once: true });
  box.form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(typing);
    now();
  });
  box.value = new URLSearchParams(location.search).get("q") ?? "";
  void look(box.value);
  if (!box.value && matchMedia("(pointer: fine)").matches) box.focus();
})();
