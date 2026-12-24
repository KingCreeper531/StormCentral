/*
 * Storm Central service worker — persistent radar tile cache, plus an offline
 * app shell (see the end of this file).
 *
 * IEM RIDGE tiles addressed by scan timestamp (ridge::SITE-PROD-YYYYMMDDHHMM)
 * are immutable, so they're served cache-first. That makes radar loops
 * re-buffer from disk after pans, zooms, product flips and reloads, instead
 * of re-hitting the network. The cache is bounded by entry count and age so
 * it can't grow without limit (radar is only interesting for a few hours).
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
const IMMUTABLE_TILE = /\/cache\/tile\.py\/1\.0\.0\/ridge::[A-Z]{3,6}-[A-Z0-9]{3}-\d{12}\/\d+\/\d+\/\d+\.png$/;

let putsSinceTrim = 0;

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
        if (name.startsWith("radar-tiles-") && name !== CACHE) await caches.delete(name);
        if (name.startsWith("app-shell-") && name !== SHELL) await caches.delete(name);
      }
      // Earlier versions kept the icon here for good.
      await (await caches.open(SHELL)).delete(ICON);
      await trimShell();
      await trim(true);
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
  if (IMMUTABLE_TILE.test(request.url)) {
    event.respondWith(cacheFirst(request, event));
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(shellPage(request, event));
  else if (url.pathname + url.search === ICON) event.respondWith(appIcon(event));
  else if (url.pathname.startsWith("/_next/static/") || /^\/(icons|vendor|fonts\/map)\//.test(url.pathname)) {
    event.respondWith(shellAsset(request, event));
  }
});

async function cacheFirst(request, event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) {
    const at = Number(hit.headers.get(STAMP));
    if (!at || Date.now() - at < MAX_AGE_MS) return hit;
  }
  const response = await fetch(request);
  // Only cache readable (CORS) successes; opaque responses would poison the cache.
  if (response.ok && response.type !== "opaque") {
    event.waitUntil(
      (async () => {
        const headers = new Headers(response.headers);
        headers.set(STAMP, String(Date.now()));
        const body = await response.clone().arrayBuffer();
        await cache.put(request, new Response(body, { status: response.status, statusText: response.statusText, headers }));
        if (++putsSinceTrim >= 200) {
          putsSinceTrim = 0;
          await trim(false);
        }
      })(),
    );
  }
  return response;
}

/** Evict oldest-inserted entries over budget (Cache.keys() is insertion-ordered). */
async function trim(purgeExpired) {
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  const excess = keys.length - MAX_ENTRIES;
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
  if (!purgeExpired) return;
  const now = Date.now();
  for (const req of keys.slice(Math.max(0, excess))) {
    const res = await cache.match(req);
    const at = Number(res && res.headers.get(STAMP));
    if (!at || now - at > MAX_AGE_MS) await cache.delete(req);
  }
}

// ─── Offline app shell ──────────────────────────────────────────────────────
//
// Pages are network-first (always the latest when online) and kept as a
// fallback; Next's hashed /_next/static files never change, so they're
// cache-first. With no signal the app still opens and shows the forecast the
// page saved on the device, labelled with when it was saved. API calls are
// never cached here.
//
// When the server answers a page with an error instead (Cloudflare's 52x
// while it's down), the page is offline.html in its website mode: it says so,
// reloads once the server is back and has a button to the backup server.

const SHELL = "app-shell-v1";
const SHELL_MAX = 400;
const FALLBACK = "fallback-v1";
/** The app's icon, on every page and on the "server isn't answering" page. */
const ICON = "/icon.svg";
const FALLBACK_FILES = ["/offline.html", ICON];

async function shellPage(request, event) {
  const cache = await caches.open(SHELL);
  let response;
  try {
    response = await fetch(request);
  } catch (err) {
    const hit = (await cache.match(request, { ignoreSearch: true })) || (await cache.match("/"));
    if (hit) return hit;
    throw err;
  }
  if (response.ok && response.type === "basic") event.waitUntil(cache.put(request, response.clone()));
  if (response.status >= 500) return (await serverDownPage()) || response;
  return response;
}

/** offline.html marked for the website (sc-web), or null if it isn't cached. */
async function serverDownPage() {
  const page = await caches.match("/offline.html", { cacheName: FALLBACK });
  if (!page) return null;
  const html = (await page.text()).replace("<head>", '<head>\n    <meta name="sc-web" content="1" />');
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

/** The icon keeps its name when it changes: the kept one shows at once, and the newest is fetched for the next time. */
async function appIcon(event) {
  const cache = await caches.open(FALLBACK);
  const newest = fetch(ICON, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await cache.put(ICON, response.clone());
    return response;
  });
  const hit = await cache.match(ICON);
  if (!hit) return newest;
  event.waitUntil(newest.catch(() => {}));
  return hit;
}

/**
 * What a file is kept under. Next adds the version of the app to the address of each of its files (?dpl=), but their
 * names already change with what's in them: kept without it, only what really changed is fetched after an update.
 * Should a wrong file ever be kept, another name for SHELL throws them all away on every device.
 */
const nameOf = (url) => (url.pathname.startsWith("/_next/static/") ? url.origin + url.pathname : url.href);

async function shellAsset(request, event) {
  const cache = await caches.open(SHELL);
  const name = nameOf(new URL(request.url));
  const hit = await cache.match(name);
  // A kept answer has the address it was first asked under, with what's after its #. Next starts all web workers from
  // one script and says there which code to run, so each of them would run the first one's (or an older release's).
  // An answer without an address gets the one that's asked for now.
  if (hit) return request.destination === "worker" ? new Response(hit.body, hit) : hit;
  const response = await fetch(request);
  // Kept across updates, so only what is one of these files: never a page that something on the way sent in its place.
  if (response.ok && response.type === "basic" && !/^text\/html/i.test(response.headers.get("Content-Type") || "")) {
    event.waitUntil(cache.put(name, response.clone()).then(() => (Math.random() < 0.05 ? trimShell() : undefined)));
  }
  return response;
}

/** Keep the shell cache bounded: oldest entries go first (old builds' chunks pile up otherwise). */
async function trimShell() {
  const cache = await caches.open(SHELL);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - SHELL_MAX; i++) await cache.delete(keys[i]);
}
