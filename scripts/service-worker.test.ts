import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

const ORIGIN = "https://app.example.com";

// public/sw.js is browser code: run it with a small stand-in for the caches, the browser's own cache and the server.
type Kept = Map<string, string>;
let stores: Map<string, Kept>;
/** What the server has now (null: no connection), and what the browser keeps for hours. */
let server: string | null;
let browser: string;
let listeners: Record<string, (event: unknown) => void>;

const key = (request: string | { url: string }) => new URL(typeof request === "string" ? request : request.url, ORIGIN).href;
const answer = (body: string) => ({ ok: true, type: "basic", body, clone: () => answer(body) });
async function load(request: string | { url: string; cache?: string }, init?: { cache?: string }) {
  if (server === null) throw new TypeError("Failed to fetch");
  const mode = init?.cache ?? (typeof request === "string" ? undefined : request.cache);
  if (mode === "reload" || mode === "no-cache") browser = server;
  return answer(browser);
}
const cache = (kept: Kept) => ({
  match: async (r: string) => (kept.has(key(r)) ? answer(kept.get(key(r))!) : undefined),
  put: async (r: string, response: { body: string }) => void kept.set(key(r), response.body),
  delete: async (r: string) => kept.delete(key(r)),
  keys: async () => [...kept.keys()].map((url) => ({ url })),
  addAll: async (list: string[]) => {
    for (const r of list) kept.set(key(r), (await load(r)).body);
  },
});
const caches = {
  open: async (name: string) => cache(stores.get(name) ?? stores.set(name, new Map()).get(name)!),
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
};

/** Sends the worker an event and waits for everything it started. */
async function send(type: string, more: object = {}) {
  const work: Promise<unknown>[] = [];
  let shown: Promise<{ body: string }> | undefined;
  listeners[type]!({ waitUntil: (p: Promise<unknown>) => work.push(p), respondWith: (p: Promise<{ body: string }>) => (shown = p), ...more });
  const body = (await shown)?.body;
  await Promise.all(work);
  return body;
}
const icon = () => send("fetch", { request: { method: "GET", mode: "no-cors", url: `${ORIGIN}/icon.svg` } });

beforeEach(() => {
  listeners = {};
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
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: load, URL, Request, Number, Date, Math });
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

it("is the same icon in the app, its browser tab and the website", () => {
  const [app, ...others] = ["public/icon.svg", "src/app/icon.svg", "website/assets/icon.svg"].map((f) => readFileSync(f, "utf8"));
  for (const other of others) expect(other).toBe(app);
});
