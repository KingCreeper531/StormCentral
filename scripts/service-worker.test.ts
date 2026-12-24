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
/** What the server says its answers are. */
let kind: string;
const answer = (body: string, url = "", type = kind) => ({ ok: true, type: "basic", body, url, headers: new Headers({ "Content-Type": type }), blob: async () => new Blob([body]), clone: () => answer(body, url, type) });
async function load(request: string | { url: string; cache?: string }, init?: { cache?: string }) {
  if (server === null) throw new TypeError("Failed to fetch");
  const mode = init?.cache ?? (typeof request === "string" ? undefined : request.cache);
  if (mode === "reload" || mode === "no-cache") browser = server;
  return answer(browser, address(request));
}
const cache = (kept: Kept) => ({
  match: async (r: string) => (kept.has(key(r)) ? answer(kept.get(key(r))!, keptUnder.get(key(r))) : undefined),
  put: async (r: string, response: { body: string; url: string }) => {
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
  open: async (name: string) => (refuses === "open" ? refuse() : refuses === "match" ? { match: refuse, put: refuse, delete: refuse, keys: refuse } : cache(stores.get(name) ?? stores.set(name, new Map()).get(name)!)),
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
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, f: (event: unknown) => void) => (listeners[type] = f),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  class Request {
    constructor(
      public url: string,
      public init: { cache?: string } = {},
    ) {}
    get cache() {
      return this.init.cache;
    }
  }
  /** One made here has no address of its own. */
  class Response {
    url = "";
    constructor(public body: string) {}
  }
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: load, URL, Request, Response, Number, Date, Math });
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

describe("the app's files in the service worker", () => {
  it("doesn't start a web worker with the code of another one", async () => {
    stores = new Map();
    server = browser = "start what's after the #";
    const script = `${ORIGIN}/_next/static/chunks/worker.js`;
    const ask = (url: string, destination: string) => send("fetch", { request: { method: "GET", mode: "same-origin", destination, url } });
    expect((await ask(`${script}#params=decoder`, "worker"))!.url).toBe(`${script}#params=decoder`);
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

it("is the same icon in the app, its browser tab and the website", () => {
  const [app, ...others] = ["public/icon.svg", "src/app/icon.svg", "website/assets/icon.svg"].map((f) => readFileSync(f, "utf8"));
  for (const other of others) expect(other).toBe(app);
});
