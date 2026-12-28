import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_STARTED_SCRIPT } from "./not-started";
import { VERSION_PARAM } from "./version-param";

type Answer = () => Promise<{ ok: boolean }>;
/** A browser tab as far as the script needs it: `open` loads the page in it. */
function tab(o: { language?: string; server?: Answer; storage?: object } = {}) {
  const sessionStorage = o.storage ?? ({} as Record<string, string>);
  const loads: string[] = [];
  const open = (address: string) => {
    let failed: (e: object) => void = () => {};
    const shown: { innerHTML: string; lang: string; role: string; style: string; lastChild: { lastChild: { href?: URL } } }[] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const ask = vi.fn(o.server ?? (async () => ({ ok: false })));
    const element = () => {
      const el = { innerHTML: "", lang: "", role: "", style: "", lastChild: { lastChild: {} }, remove: () => void shown.splice(shown.indexOf(el), 1) };
      return el;
    };
    const url = new URL(address, "https://app.test");
    const location = { pathname: url.pathname, toString: () => url.href, replace: (to: URL) => (timers.forEach(clearTimeout), loads.push(to.pathname + to.search + to.hash)) };
    const world: Record<string, unknown> = {
      addEventListener: (type: string, f: typeof failed, capture: boolean) => type === "error" && capture && (failed = f),
      document: { createElement: element, body: { before: (el: (typeof shown)[0]) => shown.push(el) } },
      navigator: { language: o.language ?? "en-US" },
      setTimeout: (f: () => void, ms: number) => (timers.push(setTimeout(f, ms)), timers.at(-1)),
      setInterval: (f: () => void, ms: number) => (timers.push(setInterval(f, ms)), timers.at(-1)),
      location, sessionStorage, fetch: ask, clearTimeout, clearInterval, Date, URL,
    };
    vm.runInNewContext(NOT_STARTED_SCRIPT, world);
    return { shown, ask, fails: (src?: string) => failed({ target: { src } }), started: () => (world.__started as () => void)() };
  };
  return { open, loads };
}
const CODE = "https://app.test/_next/static/chunks/a1.js?dpl=x";
const well: Answer = async () => ({ ok: true });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("a page whose code doesn't come", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("says so, where warnings are, with a link to try again", async () => {
    const p = tab().open("/?mode=severe");
    p.fails(CODE);
    p.fails(CODE);
    await wait(2_900);
    expect(p.shown).toEqual([]);
    await wait(100);
    expect(p.shown).toHaveLength(1);
    expect(p.shown[0]).toMatchObject({ role: "alert", lang: "en-US" });
    expect(p.shown[0]!.innerHTML).toMatch(/can't load right now\. A warning may be out:.*\/\/www\.stormcentralwx\.com\/lifeboat.*\/\/weather\.gov.*Try again$/);
    expect(String(p.shown[0]!.lastChild.lastChild.href)).toMatch(/^https:\/\/app\.test\/\?mode=severe&version=\d+$/);
    const es = tab({ language: "es-MX" }).open("/");
    es.fails(CODE);
    await wait(3_000);
    expect(es.shown[0]!.innerHTML).toMatch(/Puede haber un aviso vigente:.*Avisos oficiales.*Intentar de nuevo$/);
  });

  it("does nothing however long it takes, nor for a picture, a style or another's script", async () => {
    const p = tab({ server: well }).open("/");
    for (const src of [undefined, "https://app.test/_next/static/a.css", "https://app.test/_next/static/njs", "https://app.test/icon.png", "https://other.test/a.js"]) p.fails(src);
    await wait(600_000);
    expect(p.shown).toEqual([]);
    expect(p.ask).not.toHaveBeenCalled();
  });

  it("goes the moment the app starts, and never comes over it", async () => {
    const { open, loads } = tab();
    const late = open("/");
    late.fails(CODE);
    await wait(3_000);
    late.started();
    expect(late.shown).toEqual([]);
    const p = open("/");
    p.started();
    p.fails(CODE);
    await wait(600_000);
    expect(p.shown).toEqual([]);
    expect([late.ask.mock.calls.length, p.ask.mock.calls.length, loads]).toEqual([1, 0, []]);
  });

  it("loads the page again at once when our server is well, before it says anything", async () => {
    const { open, loads } = tab({ server: well });
    const p = open("/?lat=35&lon=-97#x");
    p.fails(CODE);
    await wait(10);
    expect(loads).toEqual([expect.stringMatching(new RegExp(`^/\\?lat=35&lon=-97&${VERSION_PARAM}=\\d+#x$`))]);
    expect(p.shown).toEqual([]);
  });

  it("keeps asking while our server is gone or ill, and loads it once that's over", async () => {
    let up: "gone" | "ill" | "well" = "gone";
    const { open, loads } = tab({ server: async () => (up === "gone" ? Promise.reject(new Error("no line")) : { ok: up === "well" }) });
    open("/").fails(CODE);
    await wait(40_000);
    up = "ill";
    await wait(40_000);
    expect(loads).toEqual([]);
    up = "well";
    await wait(30_000);
    expect(loads).toHaveLength(1);
  });

  it.each([["twice", {}, 2], ["once where that can't be noted", new Proxy({}, { get: () => { throw new Error("blocked"); }, set: () => { throw new Error("blocked"); } }), 1]])("loads it again %s at most for a file that never comes, then only says so", async (_, storage, most) => {
    const { open, loads } = tab({ server: well, storage });
    let p = open("/");
    p.fails(CODE);
    await wait(10);
    p = open(loads[0]!);
    p.fails(CODE);
    await wait(29_000);
    // Not at once again: whatever it was may pass.
    expect([loads.length, p.shown.length]).toEqual([1, 1]);
    p = open(loads[0]!);
    for (let i = 0; i < 5; i++) {
      const before = loads.length;
      p.fails(CODE);
      await wait(120_000);
      if (loads.length > before) p = open(loads.at(-1)!);
    }
    expect(loads).toHaveLength(most);
    // One number in the address, however often.
    expect(loads.at(-1)!.match(/version=/g)).toHaveLength(1);
    expect(p.shown).toHaveLength(1);
    // Once the app has started, the next outage is counted anew.
    if (most === 2) {
      p.started();
      open("/").fails(CODE);
      await wait(10);
      expect(loads).toHaveLength(3);
    }
  });

  it("counts one load when our server wakes and answers several questions at once", async () => {
    const waiting: (() => void)[] = [];
    const storage: Record<string, string> = {};
    const { open, loads } = tab({ storage, server: () => new Promise((r) => waiting.push(() => r({ ok: true }))) });
    open("/").fails(CODE);
    await wait(65_000);
    expect(waiting).toHaveLength(3);
    waiting.forEach((answer) => answer());
    await wait(10);
    expect(loads).toHaveLength(1);
    expect(String(storage["stormcentral:again"])).toBe("1");
  });

  it("covers only the home page: on others it stands over the text, and loads nothing by itself", async () => {
    const { open, loads } = tab({ server: well });
    const p = open("/privacy");
    p.fails(CODE);
    await wait(120_000);
    expect(p.shown[0]!.style).toContain("position:relative");
    expect([p.ask.mock.calls.length, loads]).toEqual([0, []]);
    const home = tab().open("/");
    home.fails(CODE);
    await wait(3_000);
    expect(home.shown[0]!.style).toContain("position:fixed");
  });

  it("is there before any of the page's code can fail, and the app tells it that it has started", () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
    const layout = read("app/layout.tsx");
    expect(layout.indexOf("__html: NOT_STARTED_SCRIPT")).toBeLessThan(layout.indexOf("__html: THEME_BOOT_SCRIPT"));
    expect(read("app/providers.tsx")).toContain("window.__started?.()");
  });
});
