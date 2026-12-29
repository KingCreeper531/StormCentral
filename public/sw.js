/*
 * Storm Central service worker — persistent radar tile cache, plus an offline
 * app shell (see the end of this file).
 *
 * IEM RIDGE tiles addressed by scan timestamp (ridge::SITE-PROD-YYYYMMDDHHMM)
 * are immutable, so they're served cache-first. That makes radar loops
 * re-buffer from disk after pans, zooms, product flips and reloads, instead
 * of re-hitting the network. NOAA's pictures are kept the same way, in a store
 * of their own, so the last loop still plays without a connection. Both are
 * bounded by entry count and age (radar is only interesting for a few hours).
 */

// Warnings that our server sends while the app is closed (src/lib/push/worker.ts, built by scripts/build-push-worker.mjs).
// Everything else here works without it, and it's only loaded where that is offered or was switched on (src/app/providers.tsx).
try {
  if (/^\?push\b/.test(self.location.search)) importScripts("/sw-push.js");
} catch {
  /* An older copy of the server, or a build without it. */
}

const CACHE = "radar-tiles-v1";
const MAX_ENTRIES = 4000;
const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const STAMP = "x-sw-cached-at";
/**
 * NOAA's radar pictures, each addressed by its scan's time as well. The browser keeps them itself for up to 2.5 hours,
 * but throws them away as it likes: the last loop has to be there when the connection is gone (src/lib/radar/last-loop.ts).
 * They're 512 px wide, about 20 KB: this is some 12 MB, and a loop with the map moved four times.
 */
const PICTURES = "radar-pictures-v1";
const MAX_PICTURES = 600;
const PICTURE_AGE_MS = 2.5 * 60 * 60 * 1000;
const PICTURE = /^https:\/\/opengeo\.ncep\.noaa\.gov\/geoserver\/\w+\/ows\?.*request=GetMap&.*&time=\d{4}-/;
/** What the radar has kept: each store's most entries and longest age. */
const RADAR = { [CACHE]: [MAX_ENTRIES, MAX_AGE_MS], [PICTURES]: [MAX_PICTURES, PICTURE_AGE_MS] };
const IMMUTABLE_TILE = /\/cache\/tile\.py\/1\.0\.0\/ridge::[A-Z]{3,6}-[A-Z0-9]{3}-\d{12}\/\d+\/\d+\/\d+\.png$/;

const putsSinceTrim = { [CACHE]: 0, [PICTURES]: 0 };

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // The "server isn't answering" page has to be on hand before it's needed. "reload": browsers keep the icon for hours.
  event.waitUntil(
    caches
      .open(FALLBACK)
      .then((cache) => cache.addAll(FALLBACK_FILES.map((url) => new Request(url, { cache: "reload" }))))
      .catch(() => {}),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("radar-") && !RADAR[name]) await caches.delete(name);
        if (name.startsWith("app-shell-") && name !== SHELL) await caches.delete(name);
      }
      // Earlier versions kept the icon here for good.
      const shell = await caches.open(SHELL);
      await shell.delete(ICON);
      // And pages that nobody may keep.
      for (const key of await shell.keys()) {
        if (APP_FILE.test(new URL(key.url).pathname)) continue;
        const page = await shell.match(key);
        if (page && isPrivate(page)) await shell.delete(key);
      }
      for (const name of Object.keys(RADAR)) await trim(name, true);
      await self.clients.claim();
    })(),
  );
});

// Tapping a weather notification (mobile browsers show them through this worker) opens the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => "focus" in c);
      return open ? open.focus() : self.clients.openWindow("/");
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const radar = IMMUTABLE_TILE.test(request.url) ? CACHE : PICTURE.test(request.url) ? PICTURES : null;
  if (radar) {
    event.respondWith(cacheFirst(radar, request, event));
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Somebody comes back from signing in elsewhere (/api/auth/google/callback): that only the server can answer.
  if (request.mode === "navigate" && url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(shellPage(request, event));
  else if (url.pathname + url.search === ICON) event.respondWith(appIcon(event));
  else if (APP_FILE.test(url.pathname)) {
    event.respondWith(shellAsset(request, event));
  }
});

/** A store of the browser's, or null when it refuses (no room, a broken profile): then everything comes from the server. */
const store = (name) => caches.open(name).catch(() => null);
/** What a store has kept; nothing when it can't be read. */
const kept = async (cache, request, how) => cache?.match(request, how).catch(() => undefined);

async function cacheFirst(name, request, event) {
  const cache = await store(name);
  const hit = await kept(cache, request);
  if (hit) {
    const at = Number(hit.headers.get(STAMP));
    if (!at || Date.now() - at < RADAR[name][1]) return hit;
  }
  const response = await fetch(request);
  // Only cache readable (CORS) successes; opaque responses would poison the cache. NOAA says "OK" to its error pages too.
  if (cache && response.ok && response.type !== "opaque" && /^image\//.test(response.headers.get("Content-Type") || "")) {
    const copy = response.clone();
    event.waitUntil(
      (async () => {
        const headers = new Headers(copy.headers);
        headers.set(STAMP, String(Date.now()));
        // One whose question was called off half way has no whole body: this throws then, and nothing is kept.
        const body = await copy.arrayBuffer();
        // No room on the device: the older half goes, and the next picture has some.
        await cache.put(request, new Response(body, { status: copy.status, statusText: copy.statusText, headers })).catch(() => trim(name, false, 0.5));
        if (++putsSinceTrim[name] >= 100) {
          putsSinceTrim[name] = 0;
          await trim(name, false);
        }
      })().catch(() => {}),
    );
  }
  return response;
}

/** Evict oldest-inserted entries over budget (Cache.keys() is insertion-ordered). `share`: keep no more than that of what's there. */
async function trim(name, purgeExpired, share = 1) {
  const [most, age] = RADAR[name];
  const cache = await caches.open(name);
  const keys = await cache.keys();
  const excess = Math.max(0, keys.length - Math.min(most, Math.floor(keys.length * share)));
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
  if (!purgeExpired) return;
  const now = Date.now();
  for (const req of keys.slice(excess)) {
    const res = await cache.match(req);
    const at = Number(res && res.headers.get(STAMP));
    if (!at || now - at > age) await cache.delete(req);
  }
}

/** Keeps a page or a file of the app. When the device has no room, the radar's pictures make some: without the app nobody sees a warning. */
const keepShell = (cache, name, response) => {
  const again = response.clone();
  return cache.put(name, response).catch(async () => {
    for (const radar of Object.keys(RADAR)) await caches.delete(radar);
    await cache.put(name, again);
  });
};

// ─── Offline app shell ──────────────────────────────────────────────────────
//
// Pages are network-first (always the latest when online) and kept as a
// fallback; Next's hashed /_next/static files never change, so they're
// cache-first. With no signal the app still opens and shows the forecast the
// page saved on the device, labelled with when it was saved. API calls are
// never cached here.
//
// The same when the server answers a page with an error (Cloudflare's 52x while
// it's down), when another's page comes in its place, or nothing for a few
// seconds: the kept app asks the weather service itself, so the warnings for the
// place come without our server. Only a device without a kept page gets
// offline.html in its website mode: it says that the server isn't answering and
// reloads once it's back.

const SHELL = "app-shell-v1";
const SHELL_MAX = 400;
/** The files kept with it. */
const APP_FILE = /^\/(_next\/static|icons|vendor|fonts\/map|water)\//;
const FALLBACK = "fallback-v1";
/** The app's icon, on every page and on the "server isn't answering" page. */
const ICON = "/icon.svg";
const FALLBACK_FILES = ["/offline.html", ICON];

/** A page that hasn't begun to come after this long is opened as it was kept. */
const PAGE_MS = 4000;
/** A server that says nothing at all gets this long before a page opens that is old, or that somebody wanted anew. */
const GONE_MS = 15_000;
/** Our server keeps a version's files for three days after the next one (vps/app-deploy.sh): an older page can't get what this device never loaded. */
const YOUNG_MS = 2 * 86_400_000;
const isYoung = (page) => Math.abs(Date.now() - Date.parse(page.headers.get("Date") || "")) < YOUNG_MS;

/** Kept once for each page, not for each place in its address: the newest is the one that opens. (Earlier versions kept them all.) */
const pageOf = (request) => {
  const { origin, pathname } = new URL(request.url);
  return origin + pathname;
};

/** The files a page can't start without, as they're kept (nameOf). */
const filesOf = async (page) =>
  [...(await page.clone().text()).matchAll(/<(?:script(?![^>]*\snomodule)|link(?=[^>]*rel="stylesheet"))[^>]*?\s(?:src|href)="(\/_next\/static\/[^"?]+)/gi)].map((m) => self.location.origin + m[1]);

/** A kept page with all of those. Without one of them nothing on it would work, and it wouldn't say so. */
async function whole(cache, name, how) {
  const page = await kept(cache, name, how);
  if (!page) return undefined;
  const there = await Promise.all((await filesOf(page)).map((file) => kept(cache, file)));
  return there.every(Boolean) ? page : undefined;
}

/** A page that's made for whoever is signed in (a profile, the moderators' page) says that nobody may keep it. */
const isPrivate = (page) => /no-store/i.test(page.headers.get("Cache-Control") || "");
const mayKeep = (page) => page.ok && page.type === "basic" && !isPrivate(page);

/**
 * Whether an answer is another's in the place of our app: Cloudflare's page while our server is down (52x, 530), or a
 * host's for an app that's switched off (402). The address can lead to such a copy (vps/failover.sh), and with its error
 * in place of the kept app nobody would see a warning.
 *
 * The opposite would be as bad: a kept app in front of a server that's well. So it takes proof, and what is in doubt is
 * shown as it came. Our server marks every answer, a missing page's too, with rules that nobody else has. An extension
 * can take those away, so without them our own page is still known by its files.
 */
async function isAnothers(response) {
  if (response.status >= 500) return true;
  // A redirect, whose place, headers and status a worker isn't told: the browser follows it.
  if (response.type !== "basic" || !response.status) return false;
  if (/open-meteo\.com/.test(response.headers.get("Content-Security-Policy") || "")) return false;
  // Cloudflare wants to see whether it's a person: only its own page can ask that.
  if (response.headers.has("cf-mitigated")) return false;
  if (!/^text\/html/i.test(response.headers.get("Content-Type") || "")) return !response.ok;
  return !(await response.clone().text().catch(() => "/_next/static/")).includes("/_next/static/");
}

async function shellPage(request, event) {
  const cache = await store(SHELL);
  // A tab that the browser had put away comes back with "force-cache": its own old copy would take the place of a newer one here.
  const asked = fetch(request.cache === "force-cache" ? new Request(request, { cache: "no-cache" }) : request);
  const answer = asked.catch(() => null);
  const within = (ms) => Promise.race([answer, new Promise((r) => setTimeout(r, ms))]);
  const mine = async () => (await whole(cache, pageOf(request))) || (await whole(cache, request, { ignoreSearch: true }));
  let response = await within(PAGE_MS);
  // Nothing yet, maybe only a slow line: the kept page, if our server still has the rest of its version. Not in place of
  // a reload: that asks for the newest, and would get the same old one each time.
  if (response === undefined) {
    const hit = !/^(no-cache|reload|no-store)$/.test(request.cache) && (await mine());
    if (hit && isYoung(hit)) return hit;
    response = await within(GONE_MS - PAGE_MS);
  }
  // Our server is gone: then any does, for the warnings.
  if (!response || (await isAnothers(response))) {
    const hit = await mine();
    if (hit) return hit;
    // One that was never opened here: the front page, under its own address.
    if (await whole(cache, "/")) return Response.redirect(`${self.location.origin}/`);
    const down = await serverDownPage();
    if (response) return down || response;
    // Still nothing after a long wait: whatever comes now.
    response = await asked.catch((err) => {
      if (down) return down;
      throw err;
    });
    if (response === down) return down;
    if (await isAnothers(response)) return down || response;
  }
  // Only one that is shown is kept: the files of one that came too late were never loaded.
  if (cache && mayKeep(response)) event.waitUntil(keepShell(cache, pageOf(request), response.clone()).catch(() => {}));
  return response;
}

/**
 * The first visit loads the app before this worker is there. The page then says which files it has (src/lib/tell-files.ts):
 * they're kept from the browser's own store, with the page, so the app opens without the server from the next visit on.
 */
self.addEventListener("message", (event) => {
  const files = event.data && event.data.keep;
  if (!Array.isArray(files)) return;
  event.waitUntil(
    (async () => {
      const cache = await store(SHELL);
      if (!cache) return;
      const ours = files.filter((f) => typeof f === "string" && f.startsWith(`${self.location.origin}/`) && APP_FILE.test(new URL(f).pathname)).slice(0, SHELL_MAX / 2);
      const keepFile = async (url) => {
        const request = new Request(url);
        const name = nameOf(request);
        if (await kept(cache, name)) return;
        const response = await fetch(request);
        if (!(await isTheFile(name, response.clone()))) throw new Error("not the file");
        await keepShell(cache, name, response);
      };
      await Promise.all(ours.map((url) => keepFile(url).catch(() => {})));
      if (await whole(cache, "/")) return;
      // The page itself may be from an update that came since, or the visit began on another one: with its own files, or
      // it wouldn't open without the server.
      const page = await fetch("/");
      if (!mayKeep(page) || (await isAnothers(page))) return;
      await Promise.all((await filesOf(page)).map(keepFile));
      await keepShell(cache, "/", page);
    })().catch(() => {}),
  );
});

/** offline.html marked for the website (sc-web), or null if it isn't cached. */
async function serverDownPage() {
  const page = await kept(await store(FALLBACK), "/offline.html");
  if (!page) return null;
  const html = (await page.text()).replace("<head>", '<head>\n    <meta name="sc-web" content="1" />');
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/** The icon keeps its name when it changes: the kept one shows at once, and the newest is fetched for the next time. */
async function appIcon(event) {
  const cache = await store(FALLBACK);
  const newest = fetch(ICON, { cache: "no-cache" }).then(async (response) => {
    if (cache && response.ok) await cache.put(ICON, response.clone()).catch(() => {});
    return response;
  });
  const hit = await kept(cache, ICON);
  if (!hit) return newest;
  event.waitUntil(newest.catch(() => {}));
  return hit;
}

/**
 * What a file is kept under. Next adds the version of the app to the address of each of its files (?dpl=), but their
 * names already change with what's in them: kept without it, only what really changed is fetched after an update.
 * Not a web worker's: it goes by the Content-Security-Policy its file came with, so each version gets it anew.
 * Should a wrong file ever be kept, another name for SHELL throws them all away on every device.
 */
function nameOf(request) {
  const url = new URL(request.url);
  url.hash = "";
  return url.pathname.startsWith("/_next/static/") && request.destination !== "worker" ? url.origin + url.pathname : url.href;
}

const CODE = /\.(m?js|css)$/;
/** Whether an answer is the file that was asked for, and not something else in its place: it's kept across updates. */
async function isTheFile(name, response) {
  if (!response.ok || response.type !== "basic") return false;
  const type = response.headers.get("Content-Type") || "";
  const code = CODE.exec(new URL(name).pathname);
  if (code ? !type.includes(code[1] !== "css" ? "javascript" : "css") : /^text\/html/i.test(type)) return false;
  return (await response.blob()).size > 0;
}

async function shellAsset(request, event) {
  const cache = await store(SHELL);
  const name = nameOf(request);
  inUse.add(name);
  const hit = await kept(cache, name);
  // A kept answer has the address it was first asked under, with what's after its #. Next starts all web workers from
  // one script and says there which code to run, so each of them would run the first one's.
  // An answer without an address gets the one that's asked for now.
  if (hit) return request.destination === "worker" ? new Response(hit.body, hit) : hit;
  const response = await fetch(request);
  const [seen, copy, whole] = [response.clone(), response.clone(), response.clone()];
  if (cache && response.ok) {
    event.waitUntil(
      isTheFile(name, seen)
        .then((good) => (good ? keepShell(cache, name, copy) : undefined))
        .then(() => (Math.random() < 0.05 ? trimShell() : undefined))
        .catch(() => {}),
    );
  }
  // Code that breaks off half way with the line: handed on as it comes, Chrome runs the half there is and calls the file
  // loaded. Then nothing asks for it again, and nobody is told that the app can't start (src/lib/not-started.ts). Whole
  // or not at all, it fails as it would without this worker.
  if (CODE.test(new URL(name).pathname) && response.ok) return new Response(await whole.blob(), response);
  return response;
}

/** The files that were asked for since this worker started: the app that's open, and with it the kept page, needs them. */
const inUse = new Set();

/** Keep the shell cache bounded: oldest entries go first (old builds' chunks pile up otherwise), but none that's in use. */
async function trimShell() {
  const cache = await caches.open(SHELL);
  const keys = await cache.keys();
  // The worker may have been stopped since the kept pages loaded their files.
  const pages = keys.filter(({ url }) => !APP_FILE.test(new URL(url).pathname)).slice(-10);
  const needed = new Set([...pages.map(({ url }) => url), ...(await Promise.all(pages.map(async (page) => filesOf(await cache.match(page))))).flat()]);
  const old = keys.filter(({ url }) => !inUse.has(url) && !needed.has(url));
  for (const key of old.slice(0, Math.max(0, keys.length - SHELL_MAX))) await cache.delete(key);
}
