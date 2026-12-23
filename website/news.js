/*
 * Weather news on the website: the homepage's #news section (the newest few)
 * and news.html (all of them, with topic filters). The stories come from the
 * web app's /api/news, which vercel.json proxies here as /api/news, so there's
 * no cross-site request. Everything is drawn with textContent: nothing from a
 * feed is ever parsed as HTML. Pictures are ours (from the web app) or the
 * government's own (from its servers), never an outlet's.
 *
 * Markup: an element with data-news="<how many, or all>" holding .news-list,
 * and optionally .news-filters and .news-note. Every story opens on
 * article.html, where an element with data-article gets the one whose id is
 * in ?id=: our own stories and the government's in full, an outlet's with its
 * headline and a button that leads to the outlet.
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
  const APP = "https://app.stormcentralwx.com";
  const FALLBACK = `${APP}/news`;
  const OWN = "stormcentral";

  let request = null;
  const get = (url) =>
    fetch(url, { headers: { Accept: "application/json" } }).then((res) => {
      if (!res.ok) throw new Error(`News: ${res.status}`);
      return res.json();
    });
  const load = () => (request ??= get(API));
  /** One story: from the list, or asked for by itself, since the list has places for only so many. Null when there is none anymore. */
  const story = async (id, items) => (id ? (items.find((i) => i.id === id) ?? (await get(`${API}?id=${encodeURIComponent(id)}`)).item ?? null) : null);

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

  /** An outside link, opened in a new tab. */
  function link(url, className, ...content) {
    const a = el("a", className);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.append(...content, el("span", "sr-only", " (opens in a new tab)"));
    return a;
  }

  /** A picture's address: ours come from the web app, the others from noaa.gov and weather.gov only. */
  function pictureUrl(src) {
    if (typeof src !== "string") return null;
    if (/^\/api\/news\/pictures\/[a-z0-9-]+\.webp$/.test(src)) return APP + src;
    try {
      const u = new URL(src);
      return u.protocol === "https:" && /(^|\.)(noaa|weather)\.gov$/.test(u.hostname) ? u.href : null;
    } catch {
      return null;
    }
  }

  /** The words under a map, with its {date} and {time} filled in as people write them. */
  function pictureText(words, vars) {
    return String(words || "").replace(/\{(\w+)\}/g, (gap, name) => {
      const value = vars && vars[name];
      if (typeof value !== "string") return gap;
      if (/^\d{4}-\d\d-\d\d$/.test(value)) return new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
      if (/^\d{4}-\d\d-\d\dT/.test(value)) return new Date(value).toLocaleString("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
      return value;
    });
  }

  function image(picture, alt) {
    const img = el("img");
    // Before src, so the browser knows all of it when it starts to load.
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.width = picture.width;
    img.height = picture.height;
    img.alt = alt;
    return img;
  }

  /** The small picture in a card. The headline says it all, so it has no description; when it fails, its place stays empty. */
  function thumb(picture) {
    const src = picture && pictureUrl(picture.small);
    if (!src) return null;
    const box = el("span", "news-thumb");
    const img = image(picture, "");
    img.addEventListener("error", () => box.classList.add("gone"));
    img.src = src;
    box.append(img);
    return box;
  }

  /** A picture in a story, whole and in its own shape from the start, with what it shows and whose it is. */
  function figure(picture, item, lead) {
    const src = picture && picture.width > 0 && picture.height > 0 && pictureUrl(picture.src);
    if (!src) return null;
    const source = safe(picture.creditUrl) || safe(item.url);
    const box = el("div", "picture-box");
    box.style.aspectRatio = `${picture.width} / ${picture.height}`;
    const img = image(picture, pictureText(picture.alt, picture.vars));
    if (lead) img.loading = "eager";
    img.addEventListener("error", () => {
      const p = el("p", "picture-gone", "This picture didn't load. ");
      if (source) p.append(link(source, null, "See it at the source"), ".");
      box.replaceChildren(p);
    });
    const medium = pictureUrl(picture.medium);
    if (medium) {
      img.sizes = "(min-width: 640px) 680px, 60vw";
      img.srcset = `${medium} 800w, ${src} ${picture.width}w`;
    }
    img.src = src;
    box.append(img);
    const caption = el("figcaption");
    if (picture.caption) caption.append(el("span", null, `${pictureText(picture.caption, picture.vars)} `));
    const credit = safe(picture.creditUrl);
    caption.append("Picture: ", credit ? link(credit, null, picture.credit) : picture.credit);
    const f = el("figure", "article-picture");
    f.append(box, caption);
    return f;
  }

  const isFull = (item) => Array.isArray(item.body) && item.body.length > 0;
  const pageOf = (item) => `/article?id=${encodeURIComponent(item.id)}`;

  function card(item) {
    const li = el("li");
    const a = el("a", "news-card");
    a.href = pageOf(item);
    const words = el("div", "news-words");
    const meta = el("p", "news-meta");
    meta.append(el("span", "news-publisher", item.publisher), el("span", "news-dot", "·"));
    const time = el("time", null, ago(item.published));
    time.dateTime = item.published;
    meta.append(time);
    if (!isFull(item)) meta.append(el("span", "news-elsewhere", "On their site"));
    words.append(meta, el("h3", "news-title", item.title));
    if (item.summary) words.append(el("p", "news-summary", item.summary));
    if (item.topics && item.topics.length) {
      const tags = el("p", "news-tags");
      for (const t of item.topics.slice(0, 3)) if (TOPICS[t]) tags.append(el("span", "news-tag", TOPICS[t]));
      words.append(tags);
    }
    const picture = thumb(item.picture);
    a.append(words, ...(picture ? [picture] : []));
    li.append(a);
    return li;
  }

  function render(list, items) {
    list.replaceChildren(...items.map(card));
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

  /** "Sources: …", with a link to each: under the headline and at the end. */
  function sources(item) {
    const links = (item.source === OWN ? item.sourceLinks || [] : [{ name: item.publisher, url: item.url }]).filter((l) => l && safe(l.url));
    if (!links.length) return [];
    return [item.source === OWN ? "Sources: " : "Original: ", ...links.flatMap((l, i) => [...(i ? [", "] : []), link(safe(l.url), null, l.name)])];
  }

  function block(b, item) {
    if (b.type === "picture") return figure(b.picture, item);
    if (b.type === "h") return el("h2", null, b.text);
    if (b.type === "quote") return el("blockquote", null, b.text);
    return el("p", b.type === "li" ? "article-li" : null, b.text);
  }

  function storyLinks(title, items) {
    const list = el("ul", "article-more-list");
    for (const i of items) {
      const li = el("li");
      const a = el("a", null, i.title);
      a.href = pageOf(i);
      li.append(a, el("span", null, `${i.publisher} · ${ago(i.published)}`));
      list.append(li);
    }
    const section = el("section", "article-more");
    section.append(el("h2", null, title), list);
    return section;
  }

  /** A story that can only be read at the outlet: its text and pictures belong to it. */
  function elsewhere(item, items, ours) {
    const out = [];
    if (item.summary) out.push(el("p", null, item.summary));
    out.push(el("p", "article-whose", `${item.publisher} wrote this story, so its text and pictures are on their site.`));
    const href = safe(item.url);
    if (href) out.push(link(href, "btn btn-primary article-go", `Read the story at ${item.publisher}`));
    if (ours) out.push(storyLinks("Our story about this", [ours]));
    const topic = (item.topics || []).find((t) => TOPICS[t]);
    const more = topic ? items.filter((i) => isFull(i) && i.id !== item.ours && (i.topics || []).includes(topic)).slice(0, 4) : [];
    if (more.length) out.push(storyLinks(`Other stories you can read here: ${TOPICS[topic]}`, more));
    return out;
  }

  /** article.html: the story in ?id=. */
  function article(root) {
    const id = new URLSearchParams(location.search).get("id");
    const body = root.querySelector(".article-body");
    const show = (item, items, ours) => {
      root.querySelector(".article-meta").textContent = `${item.publisher} · ${new Date(item.published).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}`;
      root.querySelector(".article-title").textContent = item.title;
      document.title = `${item.title} | Storm Central`;
      const picture = figure(item.picture, item, true);
      body.replaceChildren(...(picture ? [picture] : []), ...(isFull(item) ? item.body.map((b) => block(b, item)).filter(Boolean) : elsewhere(item, items, ours)));
      body.removeAttribute("aria-busy");
      if (!isFull(item)) return;
      const top = root.querySelector(".article-source");
      top.replaceChildren(...sources(item));
      top.hidden = !top.childNodes.length;
      const credit = root.querySelector(".article-credit");
      const whose =
        item.source === OWN
          ? "Storm Central wrote this story automatically from official weather data. Always follow the National Weather Service and local officials."
          : `This was published by ${item.publisher}, part of the U.S. government. It is in the public domain.`;
      const where = el("p");
      where.append(...sources(item));
      credit.replaceChildren(el("p", null, whose), where);
      credit.hidden = false;
    };
    const say = (words) => {
      body.replaceChildren(el("p", "news-empty", words));
      body.removeAttribute("aria-busy");
    };
    const open = async () => {
      const items = (await load()).items || [];
      const item = await story(id, items);
      if (!item) return say("This story isn't available anymore. Our own stories stay for a week. Forecasts stay until they're over, and other outlets' stories while they're in the news.");
      // Ours about the same storm or fire, before anything is drawn, so that nothing moves.
      show(item, items, isFull(item) ? null : await story(item.ours, items).catch(() => null));
    };
    open().catch(() => say("The story couldn't be loaded right now."));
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
