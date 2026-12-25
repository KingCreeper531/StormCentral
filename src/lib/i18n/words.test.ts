import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { savedLang } from "./lang";

/** A page that has just been opened: no words, nothing asked for. */
async function page(es?: () => { ES: Record<string, string> }) {
  vi.resetModules();
  if (es) vi.doMock("./es", es);
  else vi.doUnmock("./es");
  return { ...(await import("./core")), ...(await import("./words")) };
}

describe("a page's words", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("are there at once in English", async () => {
    const { hasWords, loadWords } = await page();
    expect(hasWords("en")).toBe(true);
    expect(loadWords("en")).toBeUndefined();
  });

  it("come in when Spanish is wanted, and whoever shows text is told", async () => {
    const { hasWords, loadWords, onWords, translator } = await page();
    const told = vi.fn();
    onWords(told);
    const t = translator("es");
    expect(hasWords("es")).toBe(false);
    expect(t("Settings")).toBe("Settings");
    await loadWords("es");
    expect(told).toHaveBeenCalledTimes(1);
    expect(hasWords("es")).toBe(true);
    expect(t("Settings")).toBe("Configuración");
    expect(loadWords("es")).toBeUndefined();
  });

  it("are asked for once, however many ask", async () => {
    const { loadWords } = await page();
    expect(loadWords("es")).toBe(loadWords("es"));
  });

  it("no longer tell who has stopped listening", async () => {
    const { loadWords, onWords } = await page();
    const told = vi.fn();
    onWords(told)();
    await loadWords("es");
    expect(told).not.toHaveBeenCalled();
  });

  it("are asked for again after a while when there was no connection", async () => {
    let offline = true;
    const { hasWords, loadWords } = await page(() => {
      if (offline) throw new Error("no connection");
      return { ES: { Settings: "Configuración" } };
    });
    vi.useFakeTimers();
    await loadWords("es");
    expect(hasWords("es")).toBe(false);
    offline = false;
    vi.stubGlobal("fetch", async () => new Response(null)); // our server answers
    await vi.advanceTimersByTimeAsync(6500);
    await vi.waitFor(() => expect(hasWords("es")).toBe(true));
  });
});

describe("savedLang", () => {
  const saved = (language: unknown) => JSON.stringify({ state: { language }, version: 1 });

  it("is the device's on a first visit, or on automatic", () => {
    expect(savedLang(null, ["es-MX", "en"])).toBe("es");
    expect(savedLang(null, ["en-US"])).toBe("en");
    expect(savedLang(saved("auto"), ["es"])).toBe("es");
  });

  it("is the one picked in Settings, whatever the device speaks", () => {
    expect(savedLang(saved("en"), ["es-US"])).toBe("en");
    expect(savedLang(saved("es"), ["en-US"])).toBe("es");
  });

  it("is the device's when the saved settings can't be read", () => {
    for (const bad of ["{", "null", "7", saved("fr"), JSON.stringify({ version: 1 })]) expect(savedLang(bad, ["es"])).toBe("es");
  });
});

/** They have no page to wait in, so a missing import would put English in a Spanish notification or video without anyone noticing. */
it("what runs outside the page brings every language with it", () => {
  for (const file of ["src/native/runner/background.ts", "shorts/kinds/tropical.ts"]) expect(readFileSync(file, "utf8"), file).toMatch(/^import ".*\/lib\/i18n\/all";$/m);
});
