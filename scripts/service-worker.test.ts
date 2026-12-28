import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ORIGIN = "https://app.example.com";

// public/sw.js is browser code: run it with a small stand-in for the caches, the browser's own cache and the server.
type Kept = Map<string, string>;
let stores: Map<string, Kept>;
/** What the server has now (null: no connection), and what the browser keeps for hours. */
let server: string | null;
let browser: string;
let listeners: Record<string, (event: unknown) => void>;

const address = (request: string | { url: string }) => new URL(typeof request === "string" ? request : request.url, ORIGIN).href;
/** What's after the # doesn't count for finding an answer, but a kept one still has it. */
const key = (request: string | { url: string }) => address(request).replace(/#.*/, "");
let keptUnder: Map<string, string>;
/** When our server gave out what's kept. */
let cameAt: number | null = null;
/** The line goes in the middle of an answer. */
let breaks = false;
/** In a page that's made for whoever is signed in: the server says that nobody may keep it. */
const FOR_ONE = "signed in as";
/** What the server says its answers are. */
let kind: string;
/** The rules our server sends with everything (next.config.ts): how the worker knows its answers. */
const OURS = { "Content-Security-Policy": "default-src 'self'; connect-src 'self' https://api.open-meteo.com" };
const answer = (body: string, url = "", type = kind) => ({ ok: true, status: 200, type: "basic", body, url, headers: new Headers({ ...OURS, "Content-Type": type, ...(cameAt && { Date: new Date(cameAt).toUTCString() }), ...(body.includes(FOR_ONE) && { "Cache-Control": "private, no-cache, no-store, max-age=0" }) }), blob: async () => (breaks ? refuse() : Object.assign(new Blob([body]), { said: body })), arrayBuffer: async () => body, text: async () => body, clone: () => answer(body, url, type) });
/** Cloudflare's answer while the server is gone, or none at all until `comes` is called. */
let gone: { status: number; body?: string; type?: string; headers?: Record<string, string> } | "hangs" | null;
let comes: () => void;
/** How long the worker has waited for it, ms (here a second takes 5). */
let waits: number[] = [];
/** Something else than `server` for some addresses, and how each was asked for. */
let special: Record<string, string>;
let askedHow: [url: string, cache: string | undefined][];
async function load(request: string | { url: string; cache?: string }, init?: { cache?: string }) {
  askedHow.push([address(request), typeof request === "string" ? undefined : request.cache]);
  if (gone === "hangs") await new Promise<void>((r) => (comes = r));
  else if (gone) {
    const { status, body = "Web server is down", type = "basic", headers = {} } = gone;
    const theirs = (): object => ({ ...answer(body, address(request), "text/html"), ok: status >= 200 && status < 300, status, type, headers: new Headers({ "Content-Type": "text/html", ...headers }), clone: theirs });
    return theirs() as ReturnType<typeof answer>;
  }
  if (server === null) throw new TypeError("Failed to fetch");
  const mode = init?.cache ?? (typeof request === "string" ? undefined : request.cache);
  if (mode === "reload" || mode === "no-cache") browser = server;
  const { pathname } = new URL(address(request));
  return answer(special[pathname] ?? browser, address(request), "/" in special && /\.(js|css)$/.test(pathname) ? (pathname.endsWith("js") ? "application/javascript" : "text/css") : kind);
}
/** Whether the device has no room for more in this store. */
let full: (name: string) => boolean;
const cache = (kept: Kept, name = "") => ({
  match: async (r: string) => (kept.has(key(r)) ? answer(kept.get(key(r))!, keptUnder.get(key(r))) : undefined),
  put: async (r: string, response: { body: string; url: string }) => {
    if (full(name)) throw new DOMException("full", "QuotaExceededError");
    kept.set(key(r), response.body);
    keptUnder.set(key(r), response.url);
  },
  delete: async (r: string) => kept.delete(key(r)),
  keys: async () => [...kept.keys()].map((url) => ({ url })),
  addAll: async (list: string[]) => {
    for (const r of list) kept.set(key(r), (await load(r)).body);
  },
});
/** The browser's store refuses: "open" already when it's opened, "match" when it's read. */
let refuses: "open" | "match" | null;
const refuse = async () => {
  throw new DOMException("no", "UnknownError");
};
const caches = {
  open: async (name: string) => (refuses === "open" ? refuse() : refuses === "match" ? { match: refuse, put: refuse, delete: refuse, keys: refuse } : cache(stores.get(name) ?? stores.set(name, new Map()).get(name)!, name)),
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
};

/** Sends the worker an event and waits for everything it started. */
async function send(type: string, more: object = {}) {
  const work: Promise<unknown>[] = [];
  let shown: Promise<{ body: string; url: string }> | undefined;
  listeners[type]!({ waitUntil: (p: Promise<unknown>) => work.push(p), respondWith: (p: Promise<{ body: string; url: string }>) => (shown = p), ...more });
  const got = await shown;
  await Promise.all(work);
  return got;
}
const icon = async () => (await send("fetch", { request: { method: "GET", mode: "no-cors", url: `${ORIGIN}/icon.svg` } }))?.body;

beforeEach(() => {
  listeners = {};
  keptUnder = new Map();
  kind = "application/javascript; charset=UTF-8";
  refuses = null;
  breaks = false;
  full = () => false;
  gone = null;
  special = {};
  askedHow = [];
  cameAt = Date.now();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, f: (event: unknown) => void) => (listeners[type] = f),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  class Request {
    constructor(
      from: string | { url: string },
      public init: { cache?: string } = {},
    ) {
      this.url = typeof from === "string" ? from : from.url;
    }
    url: string;
    get cache() {
      return this.init.cache;
    }
  }
  /** One made here has no address of its own. */
  class Response {
    url = "";
    body: string;
    constructor(body: string | { said: string }, { headers }: { headers?: Headers } = {}) {
      this.body = typeof body === "string" ? body : body.said;
      if (headers) this.headers = headers;
    }
    headers = new Headers();
    static redirect = (to: string) => new Response(`go to ${to}`);
    clone() {
      return this;
    }
  }
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: load, URL, Request, Response, Headers, Number, Date, Math, setTimeout: (f: () => void, ms: number) => (waits.push(ms), setTimeout(f, ms / 200)) });
  waits = [];
});

describe("warnings from our server", () => {
  it("are only loaded where they're offered or were switched on", () => {
    const loaded = (search: string) => {
      const importScripts = vi.fn();
      runInNewContext(readFileSync("public/sw.js", "utf8"), { self: { location: { origin: ORIGIN, search }, addEventListener: () => {} }, importScripts, caches, URL });
      return importScripts.mock.calls.flat();
    };
    expect([loaded(""), loaded("?push")]).toEqual([[], ["/sw-push.js"]]);
  });
});

describe("the app's icon in the service worker", () => {
  it("replaces the one an earlier version kept for good", async () => {
    stores = new Map([
      ["app-shell-v1", new Map([[`${ORIGIN}/icon.svg`, "old"]])],
      ["fallback-v1", new Map([[`${ORIGIN}/icon.svg`, "old"]])],
    ]);
    server = "new";
    browser = "old";
    await send("install");
    await send("activate");
    expect(await icon()).toBe("new");
  });

  it("shows the kept one at once, has the newest the next time, and still has one offline", async () => {
    stores = new Map([["fallback-v1", new Map([[`${ORIGIN}/icon.svg`, "first"]])]]);
    server = "second";
    browser = "first";
    expect(await icon()).toBe("first");
    expect(await icon()).toBe("second");
    server = null;
    expect(await icon()).toBe("second");
  });
});

describe("the app without its server", () => {
  const open = async (path = "/") => (await send("fetch", { request: { method: "GET", mode: "navigate", url: ORIGIN + path } }))!.body;
  beforeEach(() => {
    stores = new Map([["fallback-v1", new Map([[`${ORIGIN}/offline.html`, "<head></head>the server isn't answering"]])]]);
    kind = "text/html; charset=utf-8";
    server = browser = "monday's app";
  });

  it.each([502, 503, 521, 522, 524])("opens as it was kept when a %i comes in its place", async (status) => {
    await open();
    gone = { status };
    expect(await open()).toBe("monday's app");
    expect(await open("/?mode=severe")).toBe("monday's app");
    // The error was never kept, and the server's next page is shown again.
    gone = null;
    server = browser = "tuesday's app";
    expect(await open()).toBe("tuesday's app");
  });

  it("opens the newest it was seen in, whatever place its address had", async () => {
    await open("/?lat=35.22&lon=-97.44");
    server = browser = "tuesday's app";
    await open("/?lat=25.76&lon=-80.19");
    gone = { status: 521 };
    for (const path of ["/", "/?lat=35.22&lon=-97.44", "/?mode=severe"]) expect(await open(path)).toBe("tuesday's app");
  });

  /** Opens a page while nothing comes from our server, until `comes` is called. */
  function openSlowly(cache = "default", path = "/") {
    gone = "hangs";
    waits = [];
    const work: Promise<unknown>[] = [];
    let shown: Promise<{ body: string }>;
    listeners.fetch!({ request: { method: "GET", mode: "navigate", url: ORIGIN + path, cache }, waitUntil: (p: Promise<unknown>) => work.push(p), respondWith: (p: Promise<{ body: string }>) => (shown = p) });
    return { shown: shown!.then((r) => r.body), done: () => Promise.all(work) };
  }
  const DAY = 86_400_000;
  /** The server is slow: its page comes after the first wait, before the second is over. */
  const late = async () => {
    await vi.waitFor(() => expect(waits).toHaveLength(2), { interval: 1 });
    comes();
  };

  it("opens as it was kept on a slow line, and doesn't keep what comes too late: its files were never loaded", async () => {
    await open();
    cameAt = Date.now() - DAY;
    server = browser = "tuesday's app";
    const { shown, done } = openSlowly();
    expect([await shown, waits]).toEqual(["monday's app", [4000]]);
    comes();
    await done();
    [gone, server] = [null, null];
    expect(await open()).toBe("monday's app");
  });

  it.each([
    ["one kept eight days ago, whose other files our server no longer has", 8, "default", "/"],
    ["one that's loaded anew", 0, "no-cache", "/"],
    ["one that was never opened here", 0, "default", "/settings"],
  ])("waits for the server on a slow line in place of %s", async (_, days, cache, path) => {
    await open();
    cameAt = Date.now() - days * DAY;
    server = browser = "tuesday's app";
    const { shown } = openSlowly(cache, path);
    await late();
    expect([await shown, waits]).toEqual(["tuesday's app", [4000, 11_000]]);
  });

  it("opens as it was kept, however old, when the server says nothing at all or an error", async () => {
    await open();
    cameAt = Date.now() - 8 * DAY;
    for (const cache of ["default", "no-cache"]) {
      expect([await openSlowly(cache).shown, waits]).toEqual(["monday's app", [4000, 11_000]]);
    }
    gone = { status: 521 };
    waits = [];
    expect([await open(), waits]).toEqual(["monday's app", [4000]]);
  });

  describe("with another's page in its place", () => {
    it.each<[string, Exclude<typeof gone, "hangs" | null>]>([
      ["a host's, for an app that's switched off", { status: 402, body: "Payment required" }],
      ["a host's, for an app it doesn't have", { status: 404, body: "DEPLOYMENT_NOT_FOUND" }],
      ["one that says all is well", { status: 200, body: "<html>This deployment is paused</html>" }],
      ["Cloudflare's, for a name it can't find", { status: 530 }],
      ["a refusal that isn't a page", { status: 429, headers: { "Content-Type": "text/plain" } }],
    ])("opens as it was kept, and keeps nothing of it: %s", async (_, theirs) => {
      await open();
      gone = theirs;
      expect(await open()).toBe("monday's app");
      expect([...stores.get("app-shell-v1")!.values()]).toEqual(["monday's app"]);
      // As soon as our server is back, it's the server's.
      gone = null;
      server = browser = "tuesday's app";
      expect(await open()).toBe("tuesday's app");
      // Without a kept one, ours that says so.
      stores.delete("app-shell-v1");
      gone = theirs;
      expect(await open()).toContain("the server isn't answering");
    });

    it.each<[string, Exclude<typeof gone, "hangs" | null>]>([
      ["a page of ours that isn't there", { status: 404, body: "Page not found", headers: OURS }],
      ["our server's refusal", { status: 429, body: "Too many", headers: OURS }],
      ["our page without its rules, which an extension took away", { status: 200, body: '<script src="/_next/static/chunks/start.js"></script>tuesday' }],
      ["the same for one that isn't there", { status: 404, body: '<script src="/_next/static/chunks/start.js"></script>Page not found' }],
      ["a redirect, of which a worker sees nothing", { status: 0, type: "opaqueredirect", body: "", headers: { "Content-Type": "" } }],
      ["Cloudflare's question whether it's a person", { status: 403, body: "Just a moment...", headers: { "cf-mitigated": "challenge" } }],
      ["a file that isn't a page", { status: 200, body: "disk", headers: { "Content-Type": "text/plain" } }],
    ])("never opens as it was kept in front of a server that's well: %s", async (_, ours) => {
      await open();
      gone = ours;
      expect(await open()).toBe(ours.body);
    });

    it("knows our server by rules it really sends with everything", () => {
      const config = readFileSync("next.config.ts", "utf8");
      expect(config).toMatch(/source: "\/:path\*",\s*headers: \[\s*\{ key: "Content-Security-Policy", value: csp \}/);
      expect(config).toContain('"https://api.open-meteo.com"');
      expect(config).toMatch(/`connect-src \$\{CONNECT\.join\(" "\)\}/);
    });
  });

  const START = `${ORIGIN}/_next/static/chunks/start.js`;
  const STYLE = `${ORIGIN}/_next/static/chunks/look.css`;
  const PAGE = `<link rel="preload" as="font" href="/_next/static/media/a.woff2"/><link rel="stylesheet" href="/_next/static/chunks/look.css?dpl=1" data-precedence="next"/><script src="/_next/static/chunks/old-browsers.js?dpl=1" noModule=""></script><script src="/_next/static/chunks/start.js?dpl=1" async=""></script>the app`;

  it.each([
    ["all of its files", [START, STYLE], "the app"],
    ["a script missing", [STYLE], "the server isn't answering"],
    ["its look missing", [START], "the server isn't answering"],
  ])("opens a kept page only when it has all of its files (%s)", async (_, files, shown) => {
    stores.set("app-shell-v1", new Map([[`${ORIGIN}/`, PAGE], ...files.map((f) => [f, "code"] as const)]));
    gone = { status: 502 };
    expect(await open()).toContain(shown);
    // Without any connection it's the same.
    [gone, server] = [null, null];
    expect(await open()).toContain(shown);
  });

  it("goes to the front page, under its own address, for one that was never opened here", async () => {
    await open();
    gone = { status: 502 };
    expect(await open("/settings")).toBe(`go to ${ORIGIN}/`);
  });

  it("doesn't throw away what the kept pages need, also when the worker was stopped since", async () => {
    const file = (n: number) => `${ORIGIN}/_next/static/chunks/${n}.js`;
    stores.set("app-shell-v1", new Map([[START, "code"], [STYLE, "code"], [`${ORIGIN}/`, PAGE], ...Array.from({ length: 460 }, (_, n) => [file(n), "code"] as const)]));
    kind = "application/javascript";
    server = browser = "code";
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    await send("fetch", { request: { method: "GET", mode: "no-cors", destination: "script", url: file(1000) } });
    random.mockRestore();
    expect(stores.get("app-shell-v1")!.size).toBe(400);
    gone = { status: 502 };
    expect(await open()).toBe(PAGE);
  });

  it("says that the server isn't answering where nothing was kept", async () => {
    gone = { status: 502 };
    expect(await open()).toContain("the server isn't answering");
  });

  it("doesn't throw away the oldest files while they're in use", async () => {
    kind = "application/javascript";
    server = browser = "code";
    const file = (n: number) => `${ORIGIN}/_next/static/chunks/${n}.js`;
    stores = new Map([["app-shell-v1", new Map(Array.from({ length: 500 }, (_, n) => [file(n), "code"]))]]);
    const ask = (n: number) => send("fetch", { request: { method: "GET", mode: "no-cors", destination: "script", url: file(n) } });
    await ask(0);
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    await ask(1000);
    random.mockRestore();
    const left = stores.get("app-shell-v1")!;
    expect([left.size, left.has(file(0)), left.has(file(1)), left.has(file(1000))]).toEqual([400, true, false, true]);
  });

  it("keeps what a first visit had loaded before the worker was there", async () => {
    kind = "application/javascript";
    server = browser = "the radar";
    const file = `${ORIGIN}/_next/static/chunks/radar.js`;
    await send("message", { data: { keep: [`${file}?dpl=monday`, "https://elsewhere.example.com/_next/static/x.js", `${ORIGIN}/api/alerts`, 7] } });
    expect([...stores.get("app-shell-v1")!.keys()].sort()).toEqual([`${ORIGIN}/`, file]);
    server = null;
    expect(await open()).toBe("the radar");
    for (const data of [null, {}, { keep: "all" }]) await send("message", { data });
  });

  it("keeps the front page with its own files, when an update came since or the visit began on another page, and never without them", async () => {
    special = { "/": PAGE };
    const tell = () => send("message", { data: { keep: [`${ORIGIN}/_next/static/chunks/monday.js`] } });
    special["/_next/static/chunks/start.js"] = ""; // it doesn't come as it should
    await tell();
    expect([...stores.get("app-shell-v1")!.keys()]).not.toContain(`${ORIGIN}/`);
    delete special["/_next/static/chunks/start.js"];
    await tell();
    gone = { status: 502 };
    expect(await open()).toBe(PAGE);
  });

  it("never keeps a page that's made for one person, and drops those that were kept", async () => {
    special = { "/u/somebody": `a profile, ${FOR_ONE} me` };
    expect(await open("/u/somebody")).toContain(FOR_ONE);
    await open();
    expect([...stores.get("app-shell-v1")!.keys()]).toEqual([`${ORIGIN}/`]);
    stores.get("app-shell-v1")!.set(`${ORIGIN}/moderation`, `${FOR_ONE} a moderator`).set(`${ORIGIN}/news`, "the news");
    await send("activate");
    expect([...stores.get("app-shell-v1")!.keys()]).toEqual([`${ORIGIN}/`, `${ORIGIN}/news`]);
  });

  it("asks the server when the browser brings back a tab it had put away, so its old copy doesn't take a newer one's place", async () => {
    for (const [sent, asked] of [["force-cache", "no-cache"], ["default", "default"], ["no-cache", "no-cache"]]) {
      askedHow = [];
      await send("fetch", { request: { method: "GET", mode: "navigate", url: `${ORIGIN}/`, cache: sent } });
      expect(askedHow).toEqual([[`${ORIGIN}/`, asked]]);
    }
  });
});

describe("the app's files in the service worker", () => {
  it("doesn't start a web worker with the code of another one", async () => {
    stores = new Map();
    server = browser = "start what's after the #";
    const script = `${ORIGIN}/_next/static/chunks/worker.js`;
    const ask = (url: string, destination: string) => send("fetch", { request: { method: "GET", mode: "same-origin", destination, url } });
    // Without an address of its own it gets the one that was asked for.
    expect((await ask(`${script}#params=decoder`, "worker"))!.url).toBe("");
    // From here on it's a kept one. The browser takes a worker's address from the answer, if that has one.
    server = null;
    const second = (await ask(`${script}#params=surfaces`, "worker"))!;
    expect(second.body).toBe("start what's after the #");
    expect(second.url).toBe("");
    // Other files stay as they are.
    expect((await ask(script, "script"))!.url).toBe(`${script}#params=decoder`);
  });

  it.each([
    ["a page", "Checking your browser", "text/html; charset=utf-8"],
    ["an error in JSON", '{"error":"busy"}', "application/json"],
    ["plain text", "busy", "text/plain"],
    ["something without a type", "busy", ""],
    ["an empty file", "", "application/javascript"],
  ])("doesn't keep %s that came in a file's place", async (_, wrong, type) => {
    stores = new Map();
    const ask = async () => (await send("fetch", { request: { method: "GET", mode: "no-cors", destination: "script", url: `${ORIGIN}/_next/static/chunks/map.js?dpl=1` } }))!.body;
    server = browser = wrong;
    kind = type;
    await ask();
    server = browser = "the map";
    kind = "application/javascript";
    expect(await ask()).toBe("the map");
    server = null;
    expect(await ask()).toBe("the map");
  });

  it("gets a web worker's script anew with each version: its rules came with it", async () => {
    stores = new Map();
    const ask = async (version: string) => (await send("fetch", { request: { method: "GET", mode: "same-origin", destination: "worker", url: `${ORIGIN}/_next/static/chunks/worker.js?dpl=${version}#params=decoder` } }))!.body;
    server = browser = "monday's rules";
    await ask("monday");
    server = browser = "tuesday's rules";
    expect([await ask("tuesday"), await ask("monday")]).toEqual(["tuesday's rules", "monday's rules"]);
    server = null;
    expect(await ask("tuesday")).toBe("tuesday's rules");
  });

  it.each(["open", "match"] as const)("comes from the server when the browser's store refuses (%s)", async (how) => {
    stores = new Map();
    refuses = how;
    server = browser = "from the server";
    const ask = async (url: string, mode = "no-cors") => (await send("fetch", { request: { method: "GET", mode, destination: "", url } }))!.body;
    for (const url of [`${ORIGIN}/_next/static/chunks/map.js`, `${ORIGIN}/icon.svg`, "https://tiles.example.com/cache/tile.py/1.0.0/ridge::TLX-N0B-202612241200/5/7/12.png"]) expect(await ask(url)).toBe("from the server");
    expect(await ask(`${ORIGIN}/`, "navigate")).toBe("from the server");
    server = null;
    await expect(ask(`${ORIGIN}/`, "navigate")).rejects.toThrow("Failed to fetch");
  });

  it("throws the ones under another SHELL name away", async () => {
    stores = new Map([["app-shell-v0", new Map([[`${ORIGIN}/_next/static/chunks/map.js`, "a wrong one"]])]]);
    await send("activate");
    expect([...stores.keys()]).not.toContain("app-shell-v0");
  });

  it("still has them after an update that didn't change them", async () => {
    stores = new Map();
    const ask = async (path: string) => (await send("fetch", { request: { method: "GET", mode: "no-cors", destination: "script", url: ORIGIN + path } }))!.body;
    server = browser = "the map";
    await ask("/_next/static/chunks/map.js?dpl=monday");
    server = null;
    expect(await ask("/_next/static/chunks/map.js?dpl=tuesday")).toBe("the map");
    // A file that did change has another name; one without such a name counts with all of its address.
    await expect(ask("/_next/static/chunks/map2.js?dpl=tuesday")).rejects.toThrow();
    server = browser = "own maps";
    await ask("/vendor/lines.json?v=1");
    server = null;
    await expect(ask("/vendor/lines.json?v=2")).rejects.toThrow();
  });
});

it("hands on code whole or not at all: of a file that breaks off half way Chrome would run the half there is, and nothing would ask for it again", async () => {
  stores = new Map();
  server = browser = "the radar";
  const get = (path: string) => send("fetch", { request: { method: "GET", mode: "no-cors", url: ORIGIN + path, destination: "script" } });
  for (const file of ["/_next/static/chunks/radar.js", "/vendor/maplibre-gl-worker.mjs"]) {
    breaks = true;
    await expect(get(file)).rejects.toThrow();
    expect(stores.get("app-shell-v1")?.has(ORIGIN + file) ?? false).toBe(false);
    breaks = false;
    expect((await get(file))!.body).toBe("the radar");
    expect(stores.get("app-shell-v1")!.has(ORIGIN + file)).toBe(true);
  }
});

it("is the same icon in the app, its browser tab and the website", () => {
  const [app, ...others] = ["public/icon.svg", "src/app/icon.svg", "website/assets/icon.svg"].map((f) => readFileSync(f, "utf8"));
  for (const other of others) expect(other).toBe(app);
});

describe("the radar's pictures in the service worker", () => {
  const NOAA = "https://opengeo.ncep.noaa.gov/geoserver/conus/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&format=image/png8&transparent=true&crs=EPSG:3857&width=512&height=512";
  const picture = (n: number) => `${NOAA}&bbox=${n},0,1,1&time=2026-12-28T10%3A34%3A07.000Z`;
  const get = async (url: string) => (await send("fetch", { request: { method: "GET", mode: "cors", url } }))?.body;
  beforeEach(() => {
    stores = new Map();
    kind = "image/png; mode=8bit";
    server = browser = "rain";
  });

  it("are there without a connection, by the scan's time", async () => {
    expect(await get(picture(1))).toBe("rain");
    server = null;
    expect(await get(picture(1))).toBe("rain");
    await expect(get(picture(2))).rejects.toThrow("Failed to fetch");
  });

  it("aren't kept where they have no time, or when an error page comes in place of one", async () => {
    expect(await get(`${NOAA}&bbox=1,0,1,1`)).toBeUndefined(); // the browser's own business
    kind = "text/xml;charset=UTF-8";
    await get(picture(1));
    expect(stores.get("radar-pictures-v1")?.size ?? 0).toBe(0);
  });

  it("have a limit, and the oldest go first", async () => {
    for (let n = 0; n < 705; n++) await get(picture(n));
    const left = [...stores.get("radar-pictures-v1")!.keys()];
    expect(left.length).toBeLessThanOrEqual(700);
    expect([left.includes(picture(0)), left.includes(picture(704))]).toEqual([false, true]);
  });

  it("make room for the app itself on a full device: without it nobody sees a warning", async () => {
    await get(picture(1));
    full = (name) => name.startsWith("app-shell") && stores.has("radar-pictures-v1");
    kind = "text/html; charset=utf-8";
    server = browser = "the app";
    await send("fetch", { request: { method: "GET", mode: "navigate", url: `${ORIGIN}/` } });
    expect([...stores.get("app-shell-v1")!.values()]).toEqual(["the app"]);
    expect(stores.has("radar-pictures-v1")).toBe(false);
  });
});
