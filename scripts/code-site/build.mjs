/**
 * Makes the code pages of the website (www.stormcentralwx.com/code/) from git: the files with colors, every change, what's new,
 * the versions, how it works, Stormy, and the search. Cloudflare Pages runs it (cloudflare.sh) when the website or a version's notes change;
 * what it makes is never committed. No package is needed, only Node and git.
 *
 *   node scripts/code-site/build.mjs [--out website/code] [--repo .] [--ref HEAD] [--offline]
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { changes, contents, dayOf, difference, files, monthOf, timeOf } from "./history.mjs";
import { index } from "./search-index.mjs";
import { esc, highlight, languageOf, markdown, opening, slug } from "./text.mjs";
import { EXPLAINED, FOLDERS, HELD_BACK, HOW, PARTS, POINTS, PROGRAMS, TEXTS, TITLES } from "./words.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const SITE = path.join(ROOT, "website");
const option = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const OUT = path.resolve(ROOT, option("--out", "website/code"));
const REF = option("--ref", "HEAD");
/** Where git reads the history: a full one, not a shallow copy. */
const REPO = path.resolve(ROOT, option("--repo", "."));
const HOME = "https://www.stormcentralwx.com";
const GITHUB = "https://github.com/KingCreeper531/StormCentral";
/** Cloudflare's free plan takes 20,000 files. Well before that this stops, so somebody sees it coming. */
const MOST_FILES = 17_000;

const started = Date.now();
if (path.basename(OUT) !== "code") throw new Error(`Not emptying ${OUT}: the folder has to be called "code"`);
rmSync(OUT, { recursive: true, force: true });

let made = 0;
const write = (at, text) => {
  const to = path.join(OUT, at);
  if (!to.startsWith(OUT + path.sep)) throw new Error(`Outside the pages: ${at}`);
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, text);
  made++;
};
const hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 8);
/** A file of the website, with its version as the other pages have it. */
const asset = (file) => `/${file}?v=${hash(readFileSync(path.join(SITE, file)))}`;
const own = (file) => {
  const text = readFileSync(path.join(HERE, file));
  const [name, end] = file.split(".");
  write(`assets/${name}-${hash(text)}.${end}`, text);
  return `/code/assets/${name}-${hash(text)}.${end}`;
};
const STYLES = own("code.css");
const SCRIPT = own("code.js");
const TRY = own("try.js");
const REPORTS = own("reports.js");
/** The app's server, which keeps the reports, and where to write when it doesn't answer (the same as in the privacy policy). */
const APP = option("--app", "https://app.stormcentralwx.com");
const MAIL = "stormcentralwxofficial@gmail.com";
const FONT = readFileSync(path.join(SITE, "styles.css"), "utf8").match(/url\("(assets\/fonts\/geist\.woff2\?v=\w+)"\)/)[1];

// ── What there is ────────────────────────────────────────────────────────
const all = files(REPO, REF);
const log = changes(REPO, REF);
/** Text we have a page for. Long lists of numbers are data: they are named in their folder, not shown. */
const TEXT = /\.(?:tsx?|mjs|cjs|js|jsx|json|py|java|kt|css|sh|ya?ml|stormy|html|md|xml|gradle|txt|toml|properties|webmanifest)$|(?:^|\/)(?:LICENSE|Dockerfile|Caddyfile|_headers|_redirects|\.gitignore|\.env\.example)$/;
const readable = all.filter((f) => TEXT.test(f.path) && !HELD_BACK.test(f.path) && f.size > 0 && f.size <= 400_000 && !(f.path.endsWith(".json") && f.size > 60_000));
const texts = await contents(REPO, [...new Set(readable.map((f) => f.sha))]);
const textOf = new Map(readable.map((f) => [f.path, texts.get(f.sha).toString("utf8").replace(/\r\n/g, "\n")]));
const has = new Set(textOf.keys());
const past = new Map();
for (const c of log) for (const f of c.files) if (has.has(f.path)) {
  if (!past.has(f.path)) past.set(f.path, []);
  past.get(f.path).push(c);
}

const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
/** "index.html" is what a folder's own page is called, so a file of that name gets another address. */
const place = (p) => p.replace(/(^|\/)index\.html$/, "$1index-html");
const fileUrl = (p) => `/code/files/${enc(place(p))}/`;
const changeUrl = (c) => `/code/change/${c.id}/`;
const about = new Map([...textOf].map(([p, t]) => {
  const tested = p.split("/").pop().match(/^(.+)\.test\.\w+$/)?.[1];
  return [p, p.endsWith(".md") ? "" : opening(t, languageOf(p)) || (tested ? `Tests of ${tested}.` : "")];
}));
const sentence = (s) => {
  const first = s.match(/^.{20,}?[.:!?](?=\s|$)/)?.[0].replace(/:$/, ".") ?? s;
  return first.length > 150 ? `${first.slice(0, first.lastIndexOf(" ", 140))} …` : first;
};
const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// ── A page ───────────────────────────────────────────────────────────────
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const SEARCH = icon("m21 21-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z");
const TABS = [["Look inside", "/code/files/", "files"], ["What's new", "/code/new/", "new"], ["Versions", "/code/versions/", "versions"], ["How it works", "/code/how/", "how"], ["Stormy", "/code/stormy/", "stormy"], ["Reports", "/code/reports/", "reports"]];
const search = (id, words, more = "") => `<form class="seek ${more}" action="/code/search/" role="search"><label class="sr" for="${id}">${words}</label>${SEARCH}<input id="${id}" name="q" type="search" placeholder="${words}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></form>`;
const crumbs = (list) => `<nav class="crumbs" aria-label="Where you are"><ol>${list.map(([name, to]) => `<li>${to ? `<a href="${to}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`}</li>`).join("")}</ol></nav>`;

/** Browsers that can (Chrome, Edge) draw the next page while a link is pointed at or touched, so it's there at once. For others code.js fetches it.
 *  Not the report form: it asks Cloudflare whether somebody is a person, and that only when it was opened. */
const AHEAD = JSON.stringify({ prerender: [{ where: { and: [{ href_matches: "/code/*" }, { not: { href_matches: ["/code/*.xml", "/code/reports/new/*", "/code/reports/new/*\\?*"] } }] }, eagerness: "moderate" }] });

/** The pages people read, for search engines. The thousands of others (a file, a change) are for those who come from here: they say so. */
const LISTED = new Set(["", "files/", "new/", "versions/", "how/", "reports/", "stormy/", "stormy/language/", ...TEXTS.map(([to]) => `how/${to}/`)]);

function page(at, { title, about: words, tab, body, cls = "", head = "", find = true }) {
  const link = ([name, to, id]) => `<a href="${to}"${id === tab ? ' class="on" aria-current="page"' : ""}>${name}</a>`;
  const address = `/code/${at}`.replace(/index\.html$/, "");
  write(
    at,
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)} | Storm Central Code</title>
<meta name="description" content="${esc(words)}">
<meta name="theme-color" content="#000000">
<meta name="color-scheme" content="dark">
${LISTED.has(at.replace(/index\.html$/, "")) ? "" : `<meta name="robots" content="noindex, follow">\n`}<link rel="canonical" href="${HOME}${esc(address)}">
<link rel="icon" href="${asset("assets/icon.svg")}" type="image/svg+xml">
<link rel="preload" href="/${FONT}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset("styles.css")}">
<link rel="stylesheet" href="${STYLES}">
<link rel="alternate" type="application/rss+xml" title="What's new in Storm Central" href="/code/new/feed.xml">
<script src="${asset("menu.js")}" defer></script>
<script type="speculationrules">${AHEAD}</script>
<script src="${SCRIPT}" defer></script>${head}
</head>
<body class="code-site ${cls}">
<a class="skip" href="#main">Skip to content</a>
<header class="nav scrolled" id="nav"><div class="nav-inner">
<a class="brand" href="/code/" aria-label="Storm Central Code, first page"><img src="${asset("assets/icon.svg")}" alt="" width="28" height="28"><span>Storm Central <em>Code</em></span></a>
<nav class="nav-links" aria-label="Sections">${TABS.map(link).join("")}</nav>
<div class="nav-end">${find ? search("find-top", "Search the code", "small") : ""}<a class="btn btn-primary btn-sm get" href="/code/versions/">Get the app</a>
<details class="menu" id="menu"><summary aria-label="Menu"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path class="lines" d="M4 7h16M4 12h16M4 17h16"/><path class="cross" d="M6 6l12 12M18 6L6 18"/></svg></summary>
<nav class="menu-panel" aria-label="Menu"><a href="/code/search/">Search</a>${TABS.map(link).join("")}<a class="more" href="/">Storm Central's website</a><a class="more" href="https://app.stormcentralwx.com/">Web app</a></nav></details>
</div></div></header>
<main id="main" tabindex="-1">${body}</main>
<footer class="footer"><div class="footer-inner"><div class="footer-brand"><a class="brand" href="/"><img src="${asset("assets/icon.svg")}" alt="" width="28" height="28"><span>Storm Central</span></a><p>Storm Central is not an official warning system. Always follow the National Weather Service and your local emergency management.</p></div>
<nav class="footer-links" aria-label="More"><a href="/">Website</a><a href="https://app.stormcentralwx.com/">Web app</a><a href="/code/new/feed.xml">News feed (RSS)</a><a href="/code/how/license/">License</a><a href="https://app.stormcentralwx.com/privacy">Privacy</a></nav></div>
<p class="footer-fine">The code is free to use under the MIT license. Want to change something yourself? Changes come in <a href="${GITHUB}">on GitHub</a>.</p></footer>
</body>
</html>
`,
  );
}

// ── The newest version ───────────────────────────────────────────────────
const versions = [...textOf.keys()].flatMap((p) => p.match(/^release-notes\/(\d+)\.(\d+)\.(\d+)\.md$/) ?? []).filter((x) => String(x).startsWith("release-notes/")).map((p) => p.slice(14, -3))
  .sort((a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; });
const { newest } = await import(`data:text/javascript;base64,${readFileSync(path.join(SITE, "functions/api/latest.js")).toString("base64")}`);
const latest = process.argv.includes("--offline") ? null : await newest((url, o) => fetch(url, { ...o, signal: AbortSignal.timeout(10_000) }));
/** Without an answer the buttons lead to where GitHub always has the newest, and the page's script fills them in later. */
const version = latest?.tag_name.slice(1) ?? versions[0];
const file = (end) => latest?.assets.find((a) => a.name.endsWith(end));
const mb = (n) => (n ? `${Math.round(n / 1048576)} MB` : "");
const get = (end, label, cls = "btn-secondary btn-sm") => {
  const f = file(end);
  return `<a class="btn ${cls}" href="${esc(f?.browser_download_url ?? `${GITHUB}/releases/latest`)}" data-file="${end}">${label} <small data-size="${end}">${mb(f?.size)}</small></a>`;
};
/** The day a version's notes came into the project. */
const born = (v) => log.filter((c) => c.files.some((f) => f.path === `release-notes/${v}.md`)).at(-1);

// ── Folders and files ────────────────────────────────────────────────────
const folders = new Map([["", { dirs: new Set(), files: [] }]]);
for (const f of all) {
  const parts = f.path.split("/");
  for (let i = 0; i < parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    if (!folders.has(dir)) folders.set(dir, { dirs: new Set(), files: [] });
    if (i === parts.length - 1) folders.get(dir).files.push(f);
    else folders.get(dir).dirs.add(parts.slice(0, i + 1).join("/"));
  }
}
const partOf = new Map(PARTS.map(([p, name, text]) => [p, { name, text }]));
const trail = (p) => [["Look inside", "/code/files/"], ...p.split("/").map((name, i, a) => [name, i === a.length - 1 ? null : fileUrl(a.slice(0, i + 1).join("/"))])];
const size = (n) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);

/** Where a link in one of our Markdown files leads on these pages. */
const linkFrom = (from) => (to) => {
  if (/^http:/.test(to)) return null;
  if (/^https:\/\//.test(to)) {
    const inside = to.match(/^https:\/\/github\.com\/KingCreeper531\/StormCentral\/(?:blob|tree)\/main\/([^#?]+)/)?.[1];
    return inside && (has.has(inside) || folders.has(inside)) ? fileUrl(inside) : to;
  }
  if (/^[a-z][\w+.-]*:/i.test(to)) return /^mailto:/i.test(to) ? to : null;
  if (to.startsWith("#")) return to;
  const p = path.posix.normalize(path.posix.join(path.posix.dirname(from), to.split("#")[0])).replace(/\/$/, "");
  const text = TEXTS.find(([, f]) => f === p);
  if (text) return `/code/how/${text[0]}/`;
  if (p === "docs/STORMY.md") return "/code/stormy/language/";
  return has.has(p) || folders.has(p) ? fileUrl(p) : null;
};

for (const [dir, { dirs, files: inside }] of folders) {
  const readme = `${dir ? `${dir}/` : ""}README.md`;
  const known = partOf.get(dir);
  const words = known?.text ?? FOLDERS[dir] ?? "";
  const row = (to, name, text, kind) => `<li class="${kind}"><${to ? `a href="${to}"` : "div"}><b>${esc(name)}</b><span>${esc(text)}</span></${to ? "a" : "div"}></li>`;
  const list = [
    ...[...dirs].sort().map((d) => row(fileUrl(d), `${d.split("/").pop()}/`, partOf.get(d)?.text ?? FOLDERS[d] ?? "", "dir")),
    ...inside.sort((a, b) => (a.path < b.path ? -1 : 1)).map((f) => (has.has(f.path) ? row(fileUrl(f.path), f.path.split("/").pop(), TITLES[f.path] ?? sentence(about.get(f.path) ?? ""), "file") : row(null, f.path.split("/").pop(), HELD_BACK.test(f.path) ? "Not shown here. It is on GitHub." : size(f.size), "data"))),
  ];
  const intro = dir && has.has(readme) ? markdown(textOf.get(readme), { link: linkFrom(readme), level: 1 }).html : "";
  page(`files/${dir ? `${dir}/` : ""}index.html`, {
    title: dir || "Look inside",
    about: words || `The files of Storm Central in ${dir || "its first folder"}.`,
    tab: "files",
    body: `<div class="wrap">${dir ? crumbs(trail(dir)) : ""}<h1 class="${dir && !known ? "path" : ""}">${esc(known?.name ?? (dir ? dir.split("/").pop() : "Look inside"))}</h1>${words ? `<p class="intro">${esc(words)}</p>` : dir ? "" : `<p class="intro">Every file Storm Central is made of. Folders have a slash after their name.</p>`}<ul class="list">${list.join("")}</ul>${intro ? `<section class="prose readme" aria-label="About this folder">${intro}</section>` : ""}</div>`,
  });
}

const LONG = 2000;
/** The lines of a file, a hundred to a block, so the browser only draws the blocks that are in sight. */
const listing = (lines, from = 1) => {
  let out = "";
  for (let i = 0; i < lines.length; i += 100) out += `<span class="block" style="--n:${Math.min(100, lines.length - i)}"><span class="from" style="counter-reset:line ${from + i - 1}">${lines.slice(i, i + 100).map((l, j) => `<span class="l" id="L${from + i + j}">${l || " "}\n</span>`).join("")}</span></span>`;
  return `<pre class="listing" tabindex="0"><code>${out}</code></pre>`;
};
const colored = (source, lang) => {
  const whole = source.split("\n").map((l) => (l.length > LONG ? `${l.slice(0, LONG)} … (${(l.length - LONG).toLocaleString("en-US")} more characters on this line)` : l)).join("\n");
  return highlight(whole, lang);
};
const changeRow = (c) => `<li><a href="${changeUrl(c)}"><time datetime="${new Date(c.at).toISOString()}">${dayOf(c.at)}</time><span>${esc(c.title)}</span></a></li>`;

for (const [p, source] of textOf) {
  const told = EXPLAINED[p];
  const title = told?.title ?? TITLES[p];
  const lines = colored(source, languageOf(p));
  const changed = past.get(p) ?? [];
  const words = about.get(p);
  let code;
  if (told) {
    const raw = source.split("\n");
    const at = told.parts.map((x) => raw.findIndex((l) => l.startsWith(x.from)));
    if (at.some((n, i) => n < 0 || (i && n <= at[i - 1]))) throw new Error(`${p} has changed: its explanation in words.mjs has to follow`);
    code = told.parts
      .map((x, i) => {
        const part = lines.slice(at[i], at[i + 1] ?? lines.length);
        while (part.length && !part.at(-1)) part.pop();
        return `<section class="explain"><div><h2>${x.name}</h2><p>${esc(x.text)}</p></div>${listing(part, at[i] + 1)}</section>`;
      })
      .join("");
    code += `<p class="fine">${esc(told.note)}</p>`;
  } else code = `<h2 class="sr">The code</h2>${listing(lines)}`;
  const chapters = p === "ARCHITECTURE.md";
  const md = chapters ? `<p><a class="btn btn-primary" href="/code/how/architecture/">Read it chapter by chapter</a></p>` : p.endsWith(".md") ? `<section class="prose readme">${markdown(source, { link: linkFrom(p), level: 1 }).html}</section>` : "";
  page(`files/${place(p)}/index.html`, {
    title: title ?? p.split("/").pop(),
    about: words || `${p} in the code of Storm Central.`,
    tab: "files",
    cls: "file",
    body: `<div class="wrap wide">${crumbs(trail(p))}<h1 class="${title ? "" : "path"}">${esc(title ?? p.split("/").pop())}</h1>${words && !told ? `<p class="intro">${esc(words)}</p>` : ""}
<div class="meta">${told?.try ? `<a class="btn btn-primary btn-sm" href="/code/stormy/#try">Try it with your own numbers</a>` : ""}<span>${count(lines.length, "line")}</span>${changed.length ? `<span>Last changed ${dayOf(changed[0].at)}</span>` : ""}<button class="btn btn-secondary btn-sm" type="button" data-copy hidden>Copy the code</button></div>
${changed.length ? `<details class="past"><summary>${count(changed.length, "change")} to this file</summary><ol class="changes">${changed.slice(0, 40).map(changeRow).join("")}</ol>${changed.length > 40 ? `<p class="fine">The ${changed.length - 40} before those aren't listed.</p>` : ""}</details>` : ""}
${md ? `${md}<details class="past"><summary>The text as it is written</summary>${listing(chapters ? lines.slice(0, 200) : lines)}</details>` : code}</div>`,
  });
}

// ── The changes ──────────────────────────────────────────────────────────
/** Made by a program or a long list: named with its size, not shown line by line. */
const DULL = /^package-lock\.json$|\/data\/|\.json$|kernels\/\w+\.ts$|vendor\/|\.svg$|website\/lifeboat\.html$|website\/code-try\.js$/;
/**
 * What a change did is shown only in files that have a page here, and never in documents: what was taken out of the project (notes
 * that weren't for everybody) isn't brought back by these pages. The documents as they are now have pages of their own.
 */
const GONE = (p) => !has.has(p) || /\.md$/i.test(p);
const details = new Map();
for (const c of log) {
  const shown = c.files.filter((f) => f.add !== null && !GONE(f.path) && !DULL.test(f.path) && TEXT.test(f.path) && f.add + f.del > 0).sort((a, b) => /test\./.test(a.path) - /test\./.test(b.path) || b.add + b.del - a.add - a.del);
  const diff = difference(REPO, c.sha, shown.slice(0, 40).map((f) => f.path));
  const order = new Map(shown.map((f, i) => [f.path, i]));
  diff.files.sort((a, b) => order.get(a.path) - order.get(b.path));
  const add = c.files.reduce((s, f) => s + (f.add ?? 0), 0);
  const del = c.files.reduce((s, f) => s + (f.del ?? 0), 0);
  const places = new Map();
  for (const f of c.files) {
    const part = PARTS.find(([p]) => f.path.startsWith(`${p}/`))?.[1] ?? (f.path.startsWith("src/") ? "The rest of the app" : /^(?:\.github|scripts|vps)\//.test(f.path) ? "Servers, tools and tests" : "Texts and other files");
    places.set(part, (places.get(part) ?? 0) + 1);
  }
  const text = c.text ? markdown(c.text, { level: 2 }).html : "";
  const head = `<p class="when"><time datetime="${new Date(c.at).toISOString()}">${dayOf(c.at)}, ${timeOf(c.at)}</time></p>${text ? `<div class="prose">${text}</div>` : ""}<h2 class="small">Where it changed something</h2><ul class="places">${[...places].sort((a, b) => b[1] - a[1]).map(([n, k]) => `<li><span>${esc(n)}</span><span>${count(k, "file")}</span></li>`).join("")}</ul>`;
  details.set(c.id, head);
  const line = (l) => {
    const mark = l[0];
    if (mark === "@") return `<span class="at">${esc(l.replace(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@.*/, "From line $1"))}\n</span>`;
    const cut = l.length > 400 ? `${l.slice(1, 400)} …` : l.slice(1);
    return `<span class="${mark === "+" ? "add" : mark === "-" ? "del" : "same"}">${mark === "+" ? '<b class="sr">New: </b>' : mark === "-" ? '<b class="sr">Gone: </b>' : ""}${esc(cut) || " "}\n</span>`;
  };
  page(`change/${c.id}/index.html`, {
    title: c.title,
    about: c.text ? sentence(c.text.replace(/\s+/g, " ")) : `A change to Storm Central on ${dayOf(c.at)}.`,
    tab: "new",
    cls: "change",
    body: `<div class="wrap">${crumbs([["What's new", "/code/new/"], [c.number ? `Change ${c.number}` : dayOf(c.at), null]])}<h1>${esc(c.title)}</h1><div id="detail">${head}</div>
<h2 class="small">The code</h2><p class="fine">${count(add, "new line")}, ${del.toLocaleString("en-US")} gone, in ${count(c.files.length, "file")}. ${diff.files.length ? "New lines are green with a plus, lines that went are red with a minus." : ""}${c.files.some((f) => f.add !== null && GONE(f.path)) ? " Documents, and files that aren't there any more, are only named." : ""}</p>
${diff.files.map((f) => `<section class="diff"><h3>${has.has(f.path) ? `<a href="${fileUrl(f.path)}">${esc(f.path)}</a>` : esc(f.path)}</h3><pre tabindex="0"><code>${f.lines.map(line).join("")}</code></pre>${f.more ? `<p class="fine">${count(f.more, "more line")} in this file.</p>` : ""}</section>`).join("")}
${diff.cut || shown.length > diff.files.length ? `<p class="fine">This change is too long to show whole. The files as they are now are under <a href="/code/files/">Look inside</a>.</p>` : ""}
<details class="past"><summary>Every file of this change</summary><ul class="plain">${c.files.slice(0, 1500).map((f) => `<li>${has.has(f.path) ? `<a href="${fileUrl(f.path)}">${esc(f.path)}</a>` : esc(f.path)}</li>`).join("")}</ul>${c.files.length > 1500 ? `<p class="fine">And ${count(c.files.length - 1500, "more file")}.</p>` : ""}</details></div>`,
  });
}

// ── What's new (its look is .news-look in code.css) ──────────────────────
const months = [...new Set(log.map((c) => monthOf(c.at)))];
const monthName = (m) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(Date.parse(`${m}-15T00:00Z`));
const perDay = new Map();
for (const c of log) perDay.set(dayOf(c.at), (perDay.get(dayOf(c.at)) ?? 0) + 1);
const span = [];
for (let t = log.at(-1).at; ; t += 864e5) {
  span.push(dayOf(Math.min(t, log[0].at)));
  if (t >= log[0].at) break;
}
const bars = [...new Set(span)].slice(-120);
const most = Math.max(...bars.map((d) => perDay.get(d) ?? 0));
const chart = `<figure class="daybars"><div aria-hidden="true">${bars.map((d) => `<i style="height:${perDay.get(d) ? Math.max(4, Math.round((100 * perDay.get(d)) / most)) : 0}%"></i>`).join("")}</div><figcaption>Changes a day, ${bars[0]} to ${bars.at(-1)}. The most in one day: ${most}.</figcaption></figure>`;
const releases = new Map(versions.map((v) => [born(v)?.id, v]));
function news(at, list, title, first) {
  let day = "";
  const rows = list.map((c) => {
    const d = dayOf(c.at);
    const top = d === day ? "" : `${day ? "</ol>" : ""}<h2 class="day">${d}</h2><ol class="entries">`;
    day = d;
    const v = releases.get(c.id);
    return `${top}${v ? `<li class="version"><a href="/code/versions/#v${v}"><b>Version ${v}</b></a></li>` : ""}<li><a href="${changeUrl(c)}" data-change="${c.id}"><time datetime="${new Date(c.at).toISOString()}">${timeOf(c.at)}</time><span>${esc(c.title)}</span></a></li>`;
  });
  const c = list[0];
  page(at, {
    title,
    about: "Everything that changes in Storm Central, on the day it changes, in plain words.",
    tab: "new",
    cls: "news-look",
    body: `<div class="news-top"><div><h1>${title}</h1><p class="intro">Everything we change, on the day we change it. Every change shows the code behind it. Times are Eastern.</p></div><a class="btn btn-secondary" href="/code/new/feed.xml">Follow in your news reader</a></div>${first ? chart : ""}<div class="panes"><div class="left">${rows.join("")}</ol><nav class="months" aria-label="Months"><h2 class="small">Earlier</h2>${months.map((m) => `<a href="/code/new/${m}/"${title.endsWith(monthName(m)) ? ' aria-current="page"' : ""}>${monthName(m)}</a>`).join("")}</nav></div><section class="right" id="pane" aria-label="The chosen change" tabindex="-1"><h2 class="big">${esc(c.title)}</h2>${details.get(c.id)}<p><a class="btn btn-primary" href="${changeUrl(c)}">See the code of this change</a></p></section></div>`,
  });
}
news("new/index.html", log.slice(0, 80), "What's new in Storm Central", true);
for (const m of months) news(`new/${m}/index.html`, log.filter((c) => monthOf(c.at) === m), `What was new in ${monthName(m)}`, false);

const xml = (s) => esc(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
write(
  "new/feed.xml",
  `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>What's new in Storm Central</title><link>${HOME}/code/new/</link><atom:link href="${HOME}/code/new/feed.xml" rel="self" type="application/rss+xml"/><description>Every change to Storm Central, in plain words.</description><language>en</language>
${log.slice(0, 40).map((c) => `<item><title>${xml(c.title)}</title><link>${HOME}${changeUrl(c)}</link><guid isPermaLink="false">${c.sha}</guid><pubDate>${new Date(c.at).toUTCString()}</pubDate>${c.text ? `<description>${xml(c.text)}</description>` : ""}</item>`).join("\n")}
</channel></rss>
`,
);

// ── Versions ─────────────────────────────────────────────────────────────
const DEVICES = [
  ["windows", "Windows", "Windows 10 and 11", "The installer isn't signed yet, so Windows may warn you. Choose More info, then Run anyway. The Store version installs without that.", `<a class="btn btn-secondary btn-sm" href="https://apps.microsoft.com/detail/9P3SXT2T0CLQ">Microsoft Store</a>${get(".exe", "Installer")}`],
  ["mac", "Mac", "macOS 13 or newer, Apple silicon and Intel", "Open the file and drag Storm Central to Applications. The first time, choose Open Anyway in System Settings, Privacy & Security.", get(".dmg", "Download")],
  ["android", "Android", "Android 7 or newer", "Allow your browser to install apps when asked. After that, it updates itself.", get(".apk", "Download")],
  ["linux", "Linux", "Ubuntu, Debian, Mint and others", "Take the .deb on Ubuntu, Debian and Mint, the AppImage on others.", `${get("-linux-amd64.deb", ".deb")}${get("-linux-x86_64.AppImage", "AppImage")}${get("-linux-arm64.deb", ".deb for ARM64")}${get("-linux-arm64.AppImage", "AppImage for ARM64")}`],
  ["web", "iPhone, iPad and browsers", "Nothing to install", "On an iPhone, choose Share, then Add to Home Screen.", `<a class="btn btn-secondary btn-sm" href="https://app.stormcentralwx.com/">Open Storm Central</a>`],
];
const notes = (v) => {
  const [en, es] = textOf.get(`release-notes/${v}.md`).split(/^## Novedades\s*$/m);
  const md = (t) => markdown(t.replace(/^## What's new\s*$/m, ""), { level: 1 }).html;
  return `<div class="prose">${md(en)}</div>${es ? `<details class="past" lang="es"><summary>En español</summary><div class="prose">${md(es)}</div></details>` : ""}`;
};
const date = (v) => (born(v) ? dayOf(born(v).at) : "");
page("versions/index.html", {
  title: "Get Storm Central",
  about: `Storm Central ${version} for Windows, Mac, Linux, Android and every browser, and what was new in each version.`,
  tab: "versions",
  cls: "versions",
  body: `<div class="wrap"><h1>Get Storm Central</h1><p class="intro">Version <span data-version>${version}</span>. Free, no ads, no account needed.</p>
<ul class="devices" id="devices">${DEVICES.map(([id, name, on, how, buttons]) => `<li data-os="${id}"><div><h2>${name}</h2><p>${on}</p></div><p>${esc(how)}</p><div class="buttons">${buttons}</div></li>`).join("")}</ul>
<p class="fine">The files are built and kept at GitHub, so your browser may show that name while it downloads. If a button doesn't work, all of them are <a href="${GITHUB}/releases/latest">there</a>.</p>
<h2 class="big">What was new</h2>${versions.map((v, i) => `<section class="release" id="v${v}"><h3>Version ${v}</h3><p class="fine">${date(v)}</p>${i < 1 ? notes(v) : `<details class="past"><summary>What was new in ${v}</summary>${notes(v)}</details>`}</section>`).join("")}</div>`,
});

// ── How it works ─────────────────────────────────────────────────────────
page("how/index.html", {
  title: "How it works",
  about: "Where Storm Central's weather comes from and what happens to it on the way to you.",
  tab: "how",
  body: `<div class="wrap"><h1>How it works</h1><p class="intro">From the official sources to your screen, in five steps.</p><ol class="how">${HOW.map(([t, w]) => `<li><h2>${t}</h2><p>${esc(w)}</p></li>`).join("")}</ol><h2 class="big">Read more</h2><ul class="list">${TEXTS.map(([to, , name, w]) => `<li><a href="/code/how/${to}/"><b>${name}</b><span>${esc(w)}</span></a></li>`).join("")}<li><a href="/code/stormy/language/"><b>The Stormy language</b><span>How to write in it.</span></a></li></ul></div>`,
});
const toc = (heads, to = "") => `<nav class="toc" aria-label="On this page"><ul>${heads.map((h) => `<li><a href="${to}#${esc(h.id)}">${h.html.replace(/<\/?a\b[^>]*>/g, "")}</a></li>`).join("")}</ul></nav>`;
for (const [to, from, name, words] of TEXTS) {
  const source = textOf.get(from);
  if (source === undefined) throw new Error(`${from} isn't there any more: words.mjs has to follow`);
  const where = [["How it works", "/code/how/"]];
  const parts = source.split(/^(?=## )/m);
  if (parts.length > 8 && source.length > 100_000) {
    // One page for each chapter: the whole would be slow on a phone.
    const chapters = parts.slice(1).map((t) => ({ name: t.slice(3, t.indexOf("\n")).trim(), text: t }));
    page(`how/${to}/index.html`, { title: name, about: words, tab: "how", body: `<div class="wrap">${crumbs([...where, [name, null]])}<h1>${name}</h1><p class="intro">${esc(words)}</p><ul class="list">${chapters.map((c) => `<li><a href="/code/how/${to}/${slug(c.name)}/"><b>${esc(c.name)}</b></a></li>`).join("")}</ul></div>` });
    for (const c of chapters) {
      const { html, heads } = markdown(c.text.slice(c.text.indexOf("\n")), { link: linkFrom(from) });
      page(`how/${to}/${slug(c.name)}/index.html`, { title: c.name, about: `${name}: ${c.name}.`, tab: "how", body: `<div class="wrap">${crumbs([...where, [name, `/code/how/${to}/`], [c.name, null]])}<h1>${esc(c.name)}</h1>${heads.length > 3 ? toc(heads.filter((h) => h.level <= 3)) : ""}<article class="prose">${html}</article></div>` });
    }
  } else {
    const { html, heads } = from === "LICENSE" ? { html: source.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join(""), heads: [] } : markdown(source.replace(/^# .*\n/, ""), { link: linkFrom(from) });
    page(`how/${to}/index.html`, { title: name, about: words, tab: "how", body: `<div class="wrap">${crumbs([...where, [name, null]])}<h1>${name}</h1>${heads.length > 4 ? toc(heads.filter((h) => h.level === 2)) : ""}<article class="prose">${html}</article></div>` });
  }
}

// ── Stormy (its look is .stormy-look in code.css) ────────────────────────
const kernels = [...has].filter((p) => /^src\/lib\/stormy\/kernels\/[\w-]+\.stormy$/.test(p)).sort();
const example = textOf.get("src/lib/stormy/kernels/debris.stormy");
page("stormy/index.html", {
  title: "Stormy",
  about: "Storm Central's own small language for the heavy radar math, with a place to try it.",
  tab: "stormy",
  cls: "stormy-look",
  head: `\n<script src="${TRY}" data-worker="${asset("code-try.js")}" defer></script>`,
  body: `<div class="wrap wide"><h1>Stormy</h1><p class="intro">Our own small language for the heavy radar math. It knows units, so knots can't be mixed up with meters per second, and it makes you say what happens where a radar has no data.</p><p class="meta"><a class="btn btn-secondary btn-sm" href="/code/stormy/language/">How to write in it</a></p></div>
<section class="try" id="try" aria-labelledby="try-title"><div class="try-code"><h2 id="try-title">Try it</h2><p id="try-help">This is the program that says how much an echo looks like pieces of houses in the air. Move a slider, or change the program: it runs in your browser.</p><label class="sr" for="program">The program</label><textarea id="program" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" aria-describedby="try-help">${esc(example)}</textarea><div class="buttons"><button class="btn btn-secondary btn-sm" type="button" id="again">Start over</button></div></div>
<div class="try-side"><div id="inputs"></div><div id="answer" class="answer" role="status" aria-live="polite"><p>Trying it needs JavaScript.</p></div><p class="fine">An estimate. Follow official warnings.</p></div></section>
<div class="wrap wide"><h2 class="big">The programs in the app</h2><ul class="list">${kernels.map((p) => {
    const name = p.split("/").pop().replace(".stormy", "");
    const [t, w] = PROGRAMS[name] ?? [name, sentence(about.get(p) ?? "")];
    return `<li><a href="${fileUrl(p)}"><b>${esc(t)}</b><span>${esc(w)} ${count(textOf.get(p).trimEnd().split("\n").length, "line")}.</span></a></li>`;
  }).join("")}</ul></div>`,
});
{
  const { html, heads } = markdown(textOf.get("docs/STORMY.md").replace(/^# .*\n/, ""), { link: linkFrom("docs/STORMY.md") });
  page("stormy/language/index.html", { title: "The Stormy language", about: "How to write a program in Stormy.", tab: "stormy", body: `<div class="wrap">${crumbs([["Stormy", "/code/stormy/"], ["The language", null]])}<h1>The Stormy language</h1>${toc(heads.filter((h) => h.level === 2))}<article class="prose">${html}</article></div>` });
}

// ── Reports. Fixed pages: the lists and answers come from the app's server when they're opened, so none needs a build. ──
const REPORT_HEAD = `\n<script src="${REPORTS}" data-app="${esc(APP)}" data-mail="${MAIL}" data-issues="${GITHUB}/issues" defer></script>`;
const NO_SCRIPT = `<noscript><p class="notice">This page needs JavaScript. You can also write to us: <a href="mailto:${MAIL}">${MAIL}</a></p></noscript>`;

page("reports/index.html", {
  title: "Reports",
  about: "Mistakes and ideas people told us about Storm Central, and how far we are with them. No account needed.",
  tab: "reports",
  cls: "reports",
  head: REPORT_HEAD,
  body: `<div class="wrap narrow" id="reports" data-page="list"><h1>Something wrong? Tell us.</h1><p class="intro">You don't need an account. Maybe somebody has told us already.</p>${NO_SCRIPT}<div id="top" role="status"></div><div class="ask"><form class="seek" role="search"><label class="sr" for="find-report">Search the reports</label>${SEARCH}<input id="find-report" type="search" placeholder="Search: radar, widget, snow" autocomplete="off"></form><a class="btn btn-primary" id="write" href="/code/reports/new/">Write a report</a></div><div id="own"></div><div class="tabs" id="states" role="group" aria-label="Which reports"></div><p class="fine" id="said" role="status">Loading the reports …</p><div id="list"></div></div>`,
});
page("reports/view/index.html", { title: "A report", about: "A report about Storm Central, with its answers.", tab: "reports", cls: "reports", head: `${REPORT_HEAD}`, body: `<div class="wrap narrow">${crumbs([["Reports", "/code/reports/"], ["A report", null]])}<h1>A report</h1>${NO_SCRIPT}<div id="reports" data-page="view" aria-live="polite"><p class="fine">Loading …</p></div></div>` });
page("reports/mine/index.html", { title: "Your report", about: "Your own report, with its answers.", tab: "reports", cls: "reports", head: `\n<meta name="referrer" content="no-referrer">${REPORT_HEAD}`, body: `<div class="wrap narrow">${crumbs([["Reports", "/code/reports/"], ["Your report", null]])}<h1>Your report</h1>${NO_SCRIPT}<div id="reports" data-page="mine"><p class="fine">Loading …</p></div></div>` });
const field = (name, label, { rows = 0, max, note = "", id = "", only = "" } = {}) => `<div class="field"${only ? ` data-for="${only}"` : ""}><label for="r-${name}"${id ? ` id="${id}"` : ""}>${label}</label>${rows ? `<textarea id="r-${name}" name="${name}" rows="${rows}" maxlength="${max}"></textarea>` : `<input id="r-${name}" name="${name}" maxlength="${max}" autocomplete="off">`}${note ? `<p class="fine">${note}</p>` : ""}</div>`;
page("reports/new/index.html", {
  title: "Write a report",
  about: "Tell us about a mistake, a wrong or missing warning, or an idea. No account, no email address.",
  tab: "reports",
  cls: "reports",
  head: REPORT_HEAD,
  body: `<div class="wrap form" id="reports" data-page="form">${crumbs([["Reports", "/code/reports/"], ["Write a report", null]])}<h1>Write a report</h1><p class="intro">Two sentences are enough. No account, no email address.</p>${NO_SCRIPT}
<div id="top" role="status"></div>
<form hidden><fieldset class="kinds"><legend>What is it about?</legend>${[["bug", "Something doesn't work"], ["warning", "A warning was wrong or missing"], ["idea", "I have an idea"], ["security", "I found a security problem"]].map(([v, w], i) => `<label><input type="radio" name="kind" value="${v}"${i ? "" : " checked"}> <span>${w}</span></label>`).join("")}</fieldset>
<div class="notice bad" data-for="warning"><p><b>In danger? Don't wait for us.</b> Call 911 and follow official warnings. We read these reports as soon as we can, but at night nobody may be there.</p></div>
${field("place", "Which town or place?", { max: 120, only: "warning", note: "We only know what you type here, and nobody but us can read it." })}
${field("happened", "When was it?", { max: 120, only: "warning" })}
${field("body", "What happened?", { rows: 5, max: 4000, id: "body-label" })}
${field("expected", "What did you expect?", { rows: 2, max: 1000, only: "bug" })}
<div class="field"><label for="r-pick">Pictures, if you like (up to 3)</label><input id="r-pick" name="pick" type="file" accept="image/jpeg,image/png,image/webp" multiple><ul id="shots"></ul><p class="fine">We take the place and time out of the file. Look for names and addresses in the picture yourself.</p></div>
<label class="tick"><input type="checkbox" name="tell"> <span>Send this along: <b id="device">your kind of device</b><small>Only if you tick this. It helps us find the mistake. We never add where you are.</small></span></label>
<div id="person"></div><div class="said" id="said" role="status"></div>
<div class="buttons"><button class="btn btn-primary" type="submit" disabled>Send report</button><span class="fine" id="who-reads">Everybody can read it once we've looked at it.</span></div></form></div>`,
});

// ── The front page ───────────────────────────────────────────────────────
page("index.html", {
  title: "See how Storm Central works",
  about: "The code of Storm Central, the free weather app: look inside, see what's new, and get every version.",
  cls: "front",
  find: false,
  body: `<div class="wrap"><div class="hello"><h1>See how Storm Central works.</h1><div><p>Every line of the app is open: to read, to check, and to use in your own. Start with something you see in the app.</p>${search("find", "Search: tornado, snow")}</div></div>
<figure class="app"><div class="frame"><img src="${asset("assets/shots/storm-culbertson-dark-1600.webp")}" srcset="${asset("assets/shots/storm-culbertson-dark-900.webp")} 900w, ${asset("assets/shots/storm-culbertson-dark-1600.webp")} 1600w" sizes="(min-width: 1200px) 1150px, 100vw" width="1600" height="900" fetchpriority="high" alt="Storm Central's radar with a tornado warning for Culbertson, Nebraska: a rotating storm southwest of the town, due at 5:48 PM.">${POINTS.map(([x, y, , , f], i) => `<a class="dot" href="${fileUrl(f)}" style="left:${x}%;top:${y}%" tabindex="-1" aria-hidden="true">${i + 1}</a>`).join("")}</div><figcaption>Replay of May 17, 2019, in Culbertson, Nebraska. Nobody was hurt.</figcaption></figure>
<ol class="points">${POINTS.map(([, , name, words, f]) => `<li><a href="${fileUrl(f)}"><h2>${name}</h2><p>${esc(words)}</p><code>${esc(f.split("/").pop())}</code></a></li>`).join("")}</ol>
<div class="two"><section><h2 class="big">What's new</h2><ol class="changes">${log.slice(0, 5).map(changeRow).join("")}</ol><p><a class="all" href="/code/new/">All ${count(log.length, "change")} since ${dayOf(log.at(-1).at)}</a></p></section>
<section><h2 class="big">Newest version</h2><p class="number" data-version>${version}</p><p>For Windows, Mac, Linux, Android and every browser.</p><p><a class="btn btn-primary" href="/code/versions/">Get the app</a></p></section></div>
<section class="inside"><h2 class="big">The parts it is made of</h2><ul class="list">${PARTS.filter(([p]) => folders.has(p)).map(([p, name, words]) => `<li><a href="${fileUrl(p)}"><b>${name}</b><span>${esc(words)}</span></a></li>`).join("")}</ul></section></div>`,
});

// ── Search ───────────────────────────────────────────────────────────────
page("search/index.html", {
  title: "Search",
  about: "Search the code, the changes and the texts of Storm Central.",
  find: false,
  body: `<div class="wrap"><h1>Search</h1>${search("find", "A word, a file or a change", "large")}<p class="fine" id="found" role="status" aria-live="polite">Searching needs JavaScript. Without it, start at <a href="/code/files/">Look inside</a>.</p><div id="results"></div></div>`,
});
const words = index(textOf, (p) => languageOf(p) !== "json" && !DULL.test(p));
for (const [key, shard] of words.shards) write(`search/w/${key}.json`, JSON.stringify(shard));
write(
  "search/names.json",
  JSON.stringify({
    shards: [...words.shards.keys()],
    files: [...has].map((p) => (TITLES[p] ? [p, TITLES[p]] : [p])),
    folders: PARTS.map(([p, name, w]) => [p, name, w]),
    changes: log.map((c) => [c.id, c.title, dayOf(c.at)]),
    texts: [...TEXTS.map(([to, , name, w]) => [`/code/how/${to}/`, name, w]), ["/code/stormy/", "Stormy", "Our own language, with a place to try it."], ["/code/stormy/language/", "The Stormy language", "How to write in it."], ["/code/versions/", "Get Storm Central", "Every version and its files."], ["/code/reports/", "Reports", "Mistakes and ideas people told us about."]],
  }),
);

/** The addresses for search engines: the pages people read, not every file. */
write("sitemap.xml", `<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...LISTED].map((u) => `<url><loc>${HOME}/code/${u}</loc></url>`).join("")}</urlset>\n`);
if (made > MOST_FILES) throw new Error(`${made} files: too close to the 20,000 Cloudflare takes. Leave some out.`);
console.log(`${made} files for ${count(log.length, "change")} and ${count(has.size, "file")} in ${((Date.now() - started) / 1000).toFixed(1)} s; newest version ${version}${latest ? "" : " (not asked or no answer: the buttons lead to the newest release)"}`);
