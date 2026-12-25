import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_STARTED_SCRIPT } from "./not-started";
import { VERSION_PARAM } from "./version-param";

/** The page as far as the script needs it. */
function page(o: { language?: string; server?: () => Promise<{ ok: boolean }> } = {}) {
  let failed: (e: object) => void = () => {};
  const shown: { innerHTML: string; lang: string; role: string }[] = [];
  const location = { search: "?x=1" };
  const ask = vi.fn(o.server ?? (async () => ({ ok: false })));
  const element = () => {
    const el = { innerHTML: "", lang: "", role: "", remove: () => void shown.splice(shown.indexOf(el), 1) };
    return el;
  };
  const world: Record<string, unknown> = {
    addEventListener: (type: string, f: typeof failed, capture: boolean) => type === "error" && capture && (failed = f),
    document: { createElement: element, documentElement: { append: (el: (typeof shown)[0]) => shown.push(el) } },
    navigator: { language: o.language ?? "en-US" },
    location, fetch: ask, setTimeout, clearTimeout, setInterval, Date,
  };
  vm.runInNewContext(NOT_STARTED_SCRIPT, world);
  return { shown, location, ask, fails: (src?: string) => failed({ target: { src } }), started: () => (world.__started as () => void)() };
}
const CODE = "https://app.test/_next/static/chunks/a1.js?dpl=x";

describe("a page whose code doesn't come", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("says so, where warnings are, and that it keeps trying", () => {
    const p = page();
    p.fails(CODE);
    p.fails(CODE);
    vi.advanceTimersByTime(3_000);
    expect(p.shown).toHaveLength(1);
    expect(p.shown[0]).toMatchObject({ role: "alert", lang: "en-US" });
    expect(p.shown[0]!.innerHTML).toMatch(/keeps trying\. A warning may be out:.*\/\/www\.stormcentralwx\.com\/lifeboat.*\/\/weather\.gov/);
    const es = page({ language: "es-MX" });
    es.fails(CODE);
    vi.advanceTimersByTime(3_000);
    expect(es.shown[0]!.innerHTML).toMatch(/Puede haber un aviso vigente:.*Avisos oficiales/);
  });

  it("says nothing however long it takes, nor for a picture, a style or another's script", () => {
    const p = page();
    for (const src of [undefined, "https://app.test/_next/static/a.css", "https://app.test/icon.png", "https://other.test/a.js"]) p.fails(src);
    vi.advanceTimersByTime(600_000);
    expect(p.shown).toEqual([]);
    expect(p.ask).not.toHaveBeenCalled();
  });

  it("goes the moment the app starts, and never comes over it", async () => {
    const late = page({ server: async () => ({ ok: true }) });
    late.fails(CODE);
    vi.advanceTimersByTime(3_000);
    late.started();
    expect(late.shown).toEqual([]);
    const p = page({ server: async () => ({ ok: true }) });
    p.fails(CODE);
    p.started();
    p.fails(CODE);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(p.shown).toEqual([]);
    expect([late.location.search, p.location.search]).toEqual(["?x=1", "?x=1"]);
  });

  it("loads the page again once our server answers, from an address Cloudflare has no copy of", async () => {
    let up: "gone" | "ill" | "well" = "gone";
    const p = page({ server: async () => (up === "gone" ? Promise.reject(new Error("no line")) : { ok: up === "well" }) });
    p.fails(CODE);
    await vi.advanceTimersByTimeAsync(40_000);
    up = "ill";
    await vi.advanceTimersByTimeAsync(40_000);
    expect(p.location.search).toBe("?x=1");
    up = "well";
    await vi.advanceTimersByTimeAsync(30_000);
    expect(p.location.search).toMatch(new RegExp(`^\\?x=1&${VERSION_PARAM}=\\d+$`));
  });

  it("is there before any of the page's code can fail, and the app tells it that it has started", () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");
    const layout = read("app/layout.tsx");
    expect(layout.indexOf("__html: NOT_STARTED_SCRIPT")).toBeLessThan(layout.indexOf("__html: THEME_BOOT_SCRIPT"));
    expect(read("app/providers.tsx")).toContain("window.__started?.()");
  });
});
