/*
 * Weather news on the website: the homepage's #news section (the newest few)
 * and news.html (all of them, with topic filters). The stories come from the
 * web app's /api/news, which vercel.json proxies here as /api/news, so there's
 * no cross-site request. Everything is drawn with textContent: nothing from a
 * feed is ever parsed as HTML.
 *
 * Markup: an element with data-news="<how many, or all>" holding .news-list,
 * and optionally .news-filters and .news-note. Public-domain stories (NOAA,
 * NASA: the feed carries their full text) open on article.html; an element
 * with data-article there gets the story whose id is in ?id=.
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
    const readHere = Array.isArray(item.body) && item.body.length > 0;
    const li = el("li");
    const a = el("a", "news-card");
    if (readHere) a.href = `/article?id=${encodeURIComponent(item.id)}`;
    else {
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    const meta = el("p", "news-meta");
    meta.append(el("span", "news-publisher", item.publisher), el("span", "news-dot", "·"));
    const time = el("time", null, ago(item.published));
    time.dateTime = item.published;
    meta.append(time);
    if (readHere) meta.append(el("span", "news-read", "Read here"));
    a.append(meta, el("h3", "news-title", item.title));
    if (item.summary) a.append(el("p", "news-summary", item.summary));
    if (item.topics && item.topics.length) {
      const tags = el("p", "news-tags");
      for (const t of item.topics.slice(0, 3)) if (TOPICS[t]) tags.append(el("span", "news-tag", TOPICS[t]));
      a.append(tags);
    }
    if (!readHere) a.append(el("span", "sr-only", "(opens in a new tab)"));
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

  /** article.html: the story in ?id=, its text as plain blocks. */
  function article(root) {
    const id = new URLSearchParams(location.search).get("id");
    const body = root.querySelector(".article-body");
    const show = (item) => {
      const href = safe(item.url);
      root.querySelector(".article-meta").textContent = `${item.publisher} · ${new Date(item.published).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
      root.querySelector(".article-title").textContent = item.title;
      document.title = `${item.title} | Storm Central`;
      body.replaceChildren(
        ...item.body.map((b) => {
          if (b.type === "h") return el("h2", null, b.text);
          if (b.type === "quote") return el("blockquote", null, b.text);
          return el("p", b.type === "li" ? "article-li" : null, b.text);
        }),
      );
      const credit = root.querySelector(".article-credit");
      if (item.source === "stormcentral") {
        credit.textContent = "Storm Central wrote this story automatically from official weather data. Always follow the National Weather Service and local officials. Sources: ";
        (item.sourceLinks || []).forEach((l, i) => {
          const url = safe(l.url);
          if (!url) return;
          const a = el("a", null, l.name);
          a.href = url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          credit.append(...(i ? [", ", a] : [a]));
        });
        credit.append(".");
      } else credit.textContent = `This story was published by ${item.publisher}, a U.S. government agency. Its text is in the public domain. `;
      if (href && item.source !== "stormcentral") {
        const a = el("a", null, `Read the original, with photos, at ${item.publisher}`);
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        credit.append(a, ".");
      }
      credit.hidden = false;
      body.removeAttribute("aria-busy");
    };
    load().then(
      (data) => {
        const item = (data.items || []).find((i) => i.id === id);
        if (item && Array.isArray(item.body) && item.body.length) return show(item);
        body.replaceChildren(el("p", "news-empty", "This story isn't available anymore. Stories stay in the news for a week."));
        body.removeAttribute("aria-busy");
      },
      () => {
        body.replaceChildren(el("p", "news-empty", "The story couldn't be loaded right now."));
        body.removeAttribute("aria-busy");
      },
    );
  }
  document.querySelectorAll("[data-article]").forEach(article);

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
