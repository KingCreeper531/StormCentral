/*
 * Weather news on the website: the homepage's #news section (the newest few)
 * and news.html (all of them, with topic filters). The stories come from the
 * web app's /api/news, which vercel.json proxies here as /api/news, so there's
 * no cross-site request. Everything is drawn with textContent: nothing from a
 * feed is ever parsed as HTML.
 *
 * Markup: an element with data-news="<how many, or all>" holding .news-list,
 * and optionally .news-filters and .news-note.
 */
(() => {
  const API = "/api/news";
  const TOPICS = {
    severe: "Severe storms",
    tropical: "Tropical",
    winter: "Winter",
    flood: "Flooding",
    heat: "Heat and drought",
    fire: "Wildfire",
    climate: "Climate",
    science: "Science",
  };
  const FALLBACK = "https://app.stormcentralwx.com/news";

  let request = null;
  const load = () =>
    (request ??= fetch(API, { headers: { Accept: "application/json" } }).then((res) => {
      if (!res.ok) throw new Error(`News: ${res.status}`);
      return res.json();
    }));

  const rtf = "Intl" in window && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" }) : null;
  function ago(iso) {
    const ms = Date.parse(iso);
    const s = Math.round((ms - Date.now()) / 1000);
    const abs = Math.abs(s);
    if (!rtf) return new Date(ms).toLocaleDateString();
    if (abs < 60) return "just now";
    if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(s / 3600), "hour");
    return rtf.format(Math.round(s / 86400), "day");
  }

  const safe = (url) => {
    try {
      const u = new URL(url);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
    } catch {
      return null;
    }
  };

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function card(item) {
    const href = safe(item.url);
    if (!href) return null;
    const li = el("li");
    const a = el("a", "news-card");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const meta = el("p", "news-meta");
    meta.append(el("span", "news-publisher", item.publisher), el("span", "news-dot", "·"));
    const time = el("time", null, ago(item.published));
    time.dateTime = item.published;
    meta.append(time);
    a.append(meta, el("h3", "news-title", item.title));
    if (item.summary) a.append(el("p", "news-summary", item.summary));
    if (item.topics && item.topics.length) {
      const tags = el("p", "news-tags");
      for (const t of item.topics.slice(0, 3)) if (TOPICS[t]) tags.append(el("span", "news-tag", TOPICS[t]));
      a.append(tags);
    }
    a.append(el("span", "sr-only", "(opens in a new tab)"));
    li.append(a);
    return li;
  }

  function render(list, items) {
    list.replaceChildren(...items.map(card).filter(Boolean));
    list.removeAttribute("aria-busy");
  }

  function filters(root, list, items, limit) {
    const bar = root.querySelector(".news-filters");
    if (!bar) return;
    const present = Object.keys(TOPICS).filter((t) => items.some((i) => i.topics && i.topics.includes(t)));
    const choices = [["all", "All"], ...present.map((t) => [t, TOPICS[t]])];
    let current = "all";
    const buttons = choices.map(([id, label]) => {
      const b = el("button", "news-filter", label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(id === current));
      b.addEventListener("click", () => {
        current = id;
        buttons.forEach((x, i) => x.setAttribute("aria-pressed", String(choices[i][0] === current)));
        render(list, (current === "all" ? items : items.filter((i) => i.topics && i.topics.includes(current))).slice(0, limit));
      });
      return b;
    });
    bar.replaceChildren(...buttons);
    bar.hidden = buttons.length < 2;
  }

  function failed(list, note) {
    list.removeAttribute("aria-busy");
    const p = el("p", "news-empty");
    p.append("The news couldn't be loaded right now. ");
    const a = el("a", null, "Read it in the web app");
    a.href = FALLBACK;
    p.append(a, ".");
    list.replaceWith(p);
    if (note) note.hidden = true;
  }

  document.querySelectorAll("[data-news]").forEach((root) => {
    const list = root.querySelector(".news-list");
    const note = root.querySelector(".news-note");
    if (!list) return;
    const limit = root.dataset.news === "all" ? Infinity : Number(root.dataset.news) || 6;
    load().then(
      (data) => {
        const items = Array.isArray(data.items) ? data.items : [];
        if (!items.length) return failed(list, note);
        render(list, items.slice(0, limit));
        filters(root, list, items, limit);
        if (note && data.unavailable && data.unavailable.length) note.append(` Not available right now: ${data.unavailable.join(", ")}.`);
      },
      () => failed(list, note),
    );
  });
})();
