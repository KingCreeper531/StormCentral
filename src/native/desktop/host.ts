/**
 * Where the watcher runs: a world of its own in the desktop app's main process (desktop/rest.mjs), without a browser. This is
 * all it gets from there, and the few things a browser has that the checks use, made of it. The language itself is there
 * (promises, maps, dates); anything else a check asks for one day is missing here first of all in the test
 * (watch.test.ts), which runs the built script with nothing but this.
 */
export interface Host {
  /** Asks; `answered` is called with the id. `null` status: no answer. */
  ask(id: number, url: string, headers: string): void;
  /** Nobody waits for that answer any more. */
  drop(id: number): void;
  /** Kept for the page when it's back, and for the watcher should the app end here. */
  keep(key: string, value: string | null): void;
  /** JSON of a {@link HostNote}. False when the system won't show it; where it says so only later, the app calls `refused` with the tag. */
  notify(note: string): boolean;
  close(tag: string): void;
  /** JSON of those still showing: tag, title, body and when they were shown. */
  showing(): string;
  /** JSON of lib/native/desktop: TrayStatus, as the page gives it. */
  tray(words: string): void;
  log(line: string): void;
  /** Milliseconds that go by evenly, whatever the clock is set to. */
  even(): number;
  /** What `Date.getTimezoneOffset` says of a moment (ms), where the engine doesn't know when the clocks change. */
  offset?(ms: number): number;
  /** It looks where the computer is every few minutes and says so (`moved`). Without that a page whose place moves with it stays. */
  follows?: boolean;
  /** JSON of the place it's at now (AppLocation), for the page when it's back. */
  place?(here: string): void;
  /** Something here doesn't work: the app brings its page back, which does. */
  broken(why: string): void;
}
export interface HostNote {
  title: string;
  body: string;
  tag: string;
  silent: boolean;
  stays: boolean;
}

declare global {
  var host: Host;
}

/* ---------- Timers: the program asks how long it may sleep, and wakes this then ---------- */

const timers = new Map<number, { at: number; every: number | null; run: () => void }>();
let made = 0;
const add = (run: () => void, ms = 0, repeat = false) => {
  timers.set(++made, { at: Date.now() + Math.max(0, ms), every: repeat ? Math.max(1, ms) : null, run });
  return made;
};

/** Runs what is due; returns the milliseconds until something is again. */
function turn(): number {
  const now = Date.now();
  for (const [id, t] of [...timers].sort(([, a], [, b]) => a.at - b.at)) {
    // Set back by hand, or by the system after a night: nothing waits longer than it was meant to.
    if (t.every && t.at - now > t.every) t.at = now + t.every;
    if (t.at > now || !timers.has(id)) continue;
    if (t.every) t.at = now + t.every;
    else timers.delete(id);
    try {
      t.run();
    } catch (err) {
      host.log(`a timer failed: ${String(err)}`);
    }
  }
  return Math.max(0, Math.min(60_000, ...[...timers.values()].map((t) => t.at - Date.now())));
}

/* ---------- Calling off ---------- */

type Heard = () => void;
class Gone extends Error {
  constructor(message = "", name = "Error") {
    super(message);
    this.name = name;
  }
}
class Signal {
  aborted = false;
  reason: unknown = undefined;
  heard = new Set<Heard>();
  addEventListener(_: "abort", f: Heard) {
    this.heard.add(f);
  }
  removeEventListener(_: "abort", f: Heard) {
    this.heard.delete(f);
  }
  throwIfAborted() {
    if (this.aborted) throw this.reason;
  }
  static timeout(ms: number) {
    const s = new Signal();
    add(() => stop(s, new Gone("The operation timed out.", "TimeoutError")), ms);
    return s;
  }
  static any(all: Signal[]) {
    const s = new Signal();
    for (const one of all) {
      if (one.aborted) stop(s, one.reason);
      else one.addEventListener("abort", () => stop(s, one.reason));
    }
    return s;
  }
}
function stop(s: Signal, reason: unknown) {
  if (s.aborted) return;
  s.aborted = true;
  s.reason = reason;
  for (const f of [...s.heard]) f();
  s.heard.clear();
}
class Controller {
  signal = new Signal();
  abort(reason: unknown = new Gone("This operation was aborted", "AbortError")) {
    stop(this.signal, reason);
  }
}

/* ---------- Asking ---------- */

const asked = new Map<number, (status: number | null, headers: string, body: string) => void>();
let origin = "";

/** What the checks read of an answer. */
class Answer {
  headers: { get(name: string): string | null };
  statusText = "";
  constructor(readonly status: number, headers: string, private body: string, readonly url: string) {
    const all = new Map((JSON.parse(headers) as [string, string][]).map(([k, v]) => [k.toLowerCase(), v]));
    this.headers = { get: (name) => all.get(name.toLowerCase()) ?? null };
  }
  get ok() {
    return this.status >= 200 && this.status < 300;
  }
  text = async () => this.body;
  json = async () => JSON.parse(this.body) as unknown;
}

let asks = 0;
function fetch(to: string | Address, init: { headers?: Record<string, string>; signal?: Signal; method?: string } = {}): Promise<Answer> {
  const url = String(to);
  const full = url.startsWith("/") ? origin + url : url;
  return new Promise((resolve, reject) => {
    const { signal } = init;
    if (signal?.aborted) return reject(signal.reason);
    const id = ++asks;
    const off = () => {
      asked.delete(id);
      host.drop(id);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", off);
    asked.set(id, (status, headers, body) => {
      asked.delete(id);
      signal?.removeEventListener("abort", off);
      // As a browser says it: what reads this goes by the kind of error.
      if (status == null) reject(new TypeError("Failed to fetch"));
      else resolve(new Answer(status, headers, body, full));
    });
    host.ask(id, full, JSON.stringify({ Accept: "application/json", ...init.headers }));
  });
}

/* ---------- Addresses, as far as the checks take them apart ---------- */

const decode = (s: string) => decodeURIComponent(s.replace(/\+/g, " "));
const encode = (s: string) => encodeURIComponent(s).replace(/%20/g, "+").replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
class Params {
  private all: [string, string][];
  constructor(from: string | [string, string][] | Record<string, string> = "") {
    this.all =
      typeof from !== "string"
        ? (Array.isArray(from) ? from : Object.entries(from)).map(([k, v]) => [String(k), String(v)])
        : from.replace(/^\?/, "").split("&").filter(Boolean).map((p) => {
            const at = p.indexOf("=");
            return at < 0 ? [decode(p), ""] : [decode(p.slice(0, at)), decode(p.slice(at + 1))];
          });
  }
  get = (k: string) => this.all.find(([n]) => n === k)?.[1] ?? null;
  getAll = (k: string) => this.all.filter(([n]) => n === k).map(([, v]) => v);
  has = (k: string) => this.all.some(([n]) => n === k);
  append = (k: string, v: string) => void this.all.push([k, String(v)]);
  set = (k: string, v: string) => {
    const at = this.all.findIndex(([n]) => n === k);
    this.delete(k);
    this.all.splice(at < 0 ? this.all.length : at, 0, [k, String(v)]);
  };
  delete = (k: string) => void (this.all = this.all.filter(([n]) => n !== k));
  entries = () => this.all[Symbol.iterator]();
  [Symbol.iterator] = () => this.entries();
  toString = () => this.all.map(([k, v]) => `${encode(k)}=${encode(v)}`).join("&");
}
class Address {
  origin: string;
  protocol: string;
  host: string;
  hostname: string;
  pathname: string;
  hash: string;
  searchParams: Params;
  constructor(url: string, base?: string) {
    const full = /^[a-z]+:\/\//i.test(url) ? url : base && url.startsWith("/") ? new Address(base).origin + url : "";
    const m = /^(https?:)\/\/([^/?#@]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(full);
    if (!m) throw new TypeError(`Invalid URL: ${url}`);
    this.protocol = m[1]!.toLowerCase();
    this.host = m[2]!.toLowerCase();
    this.hostname = this.host.replace(/:\d+$/, "");
    this.origin = `${this.protocol}//${this.host}`;
    this.pathname = m[3] || "/";
    this.searchParams = new Params(m[4]);
    this.hash = m[5] ?? "";
  }
  get search() {
    const s = this.searchParams.toString();
    return s && `?${s}`;
  }
  get href() {
    return this.origin + this.pathname + this.search + this.hash;
  }
  toString() {
    return this.href;
  }
}

/* ---------- The page's storage, as it left it ---------- */

const kept = new Map<string, string>();
const storage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (kept.get(key) === value) return;
    kept.set(key, value);
    host.keep(key, value);
  },
  removeItem: (key: string) => {
    if (kept.delete(key)) host.keep(key, null);
  },
};

const log = (...all: unknown[]) => host.log(all.map(String).join(" "));

/** Before any of the checks' own files run: some look around while they're read. */
Object.assign(globalThis, {
  window: globalThis,
  setTimeout: (run: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => add(() => run(...a), ms),
  setInterval: (run: () => void, ms?: number) => add(run, ms, true),
  clearTimeout: (id: number) => void timers.delete(id),
  clearInterval: (id: number) => void timers.delete(id),
  AbortController: Controller,
  AbortSignal: Signal,
  DOMException: Gone,
  performance: { now: () => host.even() },
  URL: Address,
  URLSearchParams: Params,
  fetch,
  localStorage: storage,
  console: { log, info: log, warn: log, error: log, debug: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
});

const { offset } = host;
if (offset)
  Date.prototype.getTimezoneOffset = function () {
    const [own, said] = [this.getTime(), offset(this.getTime())];
    return Number.isFinite(own) && Number.isFinite(said) ? said : NaN;
  };

/** What the program calls. */
Object.assign(globalThis, {
  turn,
  answered: (id: number, status: number | null, headers: string, body: string) => asked.get(id)?.(status, headers, body),
});

export function begin(site: string, saved: Record<string, string>) {
  origin = site;
  for (const [k, v] of Object.entries(saved)) kept.set(k, v);
}
