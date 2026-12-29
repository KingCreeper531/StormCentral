// @ts-check
import { expect, it, vi } from "vitest";

/** @type {import("vitest").Mock<(...o: any[]) => Promise<{ response: number }>>} */
const box = vi.hoisted(() => vi.fn(async () => ({ response: 1 })));
const fetch = vi.hoisted(() => vi.fn());
const { events } = await vi.hoisted(async () => ({ events: new (await import("node:events")).EventEmitter() }));
/** The main window. @type {any} */
let window = null;
const win = Object.assign(new (await import("node:events")).EventEmitter(), { isDestroyed: () => false, isVisible: () => true, isFocused: () => false, isMinimized: () => false });
vi.mock("electron", () => ({ app: Object.assign(events, { getVersion: () => "0.11.0", focus() {} }), dialog: { showMessageBox: box }, net: { fetch }, shell: { openExternal: vi.fn() } }));
vi.mock("./release-info.mjs", async (real) => ({ .../** @type {any} */ (await real()), downloadName: () => ".dmg" }));

it("speaks of a new version once its file for this system is there, not before", async () => {
  vi.useFakeTimers();
  window = win;
  const { checkReleasesFromMenu, checkReleasesFromPage, initReleaseChecks, openReleaseDownload } = await import("./release-check.mjs");
  const url = "https://github.com/x/y/releases/download/v0.11.1/StormCentral-0.11.1.dmg";
  const exe = { name: "StormCentral-Setup-0.11.1.exe", browser_download_url: "https://github.com/x/y/releases/download/v0.11.1/StormCentral-Setup-0.11.1.exe" };
  let assets = [exe];
  fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: "v0.11.1", html_url: "https://github.com/x/y/releases/tag/v0.11.1", assets })));
  (await import("./holder.mjs")).holdBy(() => window);
  initReleaseChecks({ log: () => {}, repo: "x/y", open: () => {}, news: () => {} });
  await vi.advanceTimersByTimeAsync(10);
  expect(box).not.toHaveBeenCalled();
  expect(await checkReleasesFromPage()).toEqual({ state: "current", current: "0.11.0", latest: "0.11.0" });
  expect(openReleaseDownload()).toBe(false);
  // Asked for by hand it answers, and with nothing wrong.
  await checkReleasesFromMenu();
  expect(box.mock.calls.map((c) => c.at(-1).message)).toEqual(["Storm Central is up to date"]);
  // The Mac's file has come: the next look, four hours on, says so.
  assets = [exe, { name: "StormCentral-0.11.1.dmg", browser_download_url: url }];
  await vi.advanceTimersByTimeAsync(4 * 3_600_000);
  expect(box.mock.lastCall?.at(-1).message).toBe("Storm Central 0.11.1 is available");
  expect(await checkReleasesFromPage()).toMatchObject({ state: "available", latest: "0.11.1", downloadUrl: url });
  vi.useRealTimers();
});

it("no box stands without a window that's seen: on a Mac that would stop the whole app, and nobody would look for warnings", async () => {
  vi.resetModules();
  box.mockClear();
  window = null;
  const { box: ask, holdBy, isAsking, look } = await import("./holder.mjs");
  const { checkReleasesFromMenu, checkReleasesFromPage, initReleaseChecks, openReleaseDownload } = await import("./release-check.mjs");
  holdBy(() => window);
  let version = "0.11.1";
  fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: `v${version}`, assets: [{ name: `StormCentral-${version}.dmg`, browser_download_url: `https://github.com/x/${version}.dmg` }] })));
  vi.useFakeTimers();
  try {
    const open = vi.fn(), news = vi.fn();
    initReleaseChecks({ log: () => {}, repo: "x/y", open, news });
    await vi.advanceTimersByTimeAsync(10);
    expect(news.mock.lastCall?.[0]).toMatchObject({ version: "0.11.1", ready: false });
    // Days in the menu bar, and one more version. Another window (a picture on air) or a minimized one doesn't do.
    version = "0.11.2";
    await vi.advanceTimersByTimeAsync(9 * 3_600_000);
    expect(news.mock.lastCall?.[0]).toMatchObject({ version: "0.11.2" });
    events.emit("browser-window-focus");
    window = { isDestroyed: () => false, isVisible: () => true, isFocused: () => false, isMinimized: () => true };
    events.emit("browser-window-focus");
    await vi.advanceTimersByTimeAsync(10);
    expect(box).not.toHaveBeenCalled();
    window = win;
    events.emit("browser-window-focus");
    await vi.advanceTimersByTimeAsync(10);
    expect(box.mock.calls.map(([w, o]) => [w === win, o.message])).toEqual([[true, "Storm Central 0.11.2 is available"]]);
    // Asked for from the menu bar with the window closed: it's opened first.
    window = null;
    void checkReleasesFromMenu();
    await vi.advanceTimersByTimeAsync(10);
    expect(open).toHaveBeenCalledTimes(1);
    expect(box).toHaveBeenCalledTimes(1);
    window = win;
    events.emit("browser-window-focus");
    await vi.advanceTimersByTimeAsync(10);
    expect(box).toHaveBeenCalledTimes(2);
    // None comes twice while it's up.
    box.mockImplementationOnce(() => new Promise(() => {}));
    void ask("one", () => ({ message: "One" }));
    await vi.advanceTimersByTimeAsync(10);
    expect(await ask("one", () => ({ message: "One" }))).toBe(null);
    expect(isAsking()).toBe(true);
    // Its window goes: it can be asked again. And one that's shown without being chosen will do.
    win.emit("closed");
    await vi.advanceTimersByTimeAsync(10);
    expect(isAsking()).toBe(false);
    window = null;
    box.mockResolvedValueOnce({ response: 1 });
    const again = ask("one", () => ({ message: "One" }));
    await vi.advanceTimersByTimeAsync(10);
    window = win;
    look();
    expect(await again).toBe(1);
    expect(win.listenerCount("closed")).toBe(0);
    // A newer one that has no file yet doesn't take the place of the one that has.
    fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: "v0.11.3", assets: [] })));
    await vi.advanceTimersByTimeAsync(4 * 3_600_000);
    expect(news.mock.lastCall?.[0]).toMatchObject({ version: "0.11.2" });
    void checkReleasesFromMenu();
    await vi.advanceTimersByTimeAsync(10);
    expect(box.mock.lastCall?.[1].message).toBe("Storm Central 0.11.2 is available");
    expect(await checkReleasesFromPage()).toMatchObject({ state: "available", latest: "0.11.2" });
    expect(openReleaseDownload()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("doesn't ask about a new version by itself within an hour of a warning, but at once when it's asked for", async () => {
  vi.resetModules();
  box.mockReset().mockResolvedValue({ response: 1 });
  vi.useFakeTimers();
  try {
    const { box: ask, holdBy, look, warned } = await import("./holder.mjs");
    const tick = () => vi.advanceTimersByTimeAsync(10);
    window = null;
    holdBy(() => window);
    const version = () => ({ message: "0.11.3 is ready" }), byItself = { asked: false };
    void ask("the restart", version, byItself);
    warned();
    window = win;
    look();
    await tick();
    expect(box).not.toHaveBeenCalled();
    // Others come, and so does this one once somebody wants it.
    expect(await ask("about", () => ({ message: "About" }))).toBe(1);
    expect(box).toHaveBeenCalledTimes(1);
    void ask("the restart", version);
    await tick();
    expect(box.mock.lastCall?.[1].message).toBe("0.11.3 is ready");
    // By itself: with the first look after the hour, counted from the last warning.
    void ask("the restart", version, byItself);
    await vi.advanceTimersByTimeAsync(50 * 60_000);
    warned();
    await vi.advanceTimersByTimeAsync(59 * 60_000);
    look();
    await tick();
    expect(box).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    box.mockImplementationOnce((_w, o) => new Promise((ok) => o.signal.addEventListener("abort", () => ok({ response: 1 }))));
    look();
    await tick();
    expect(box).toHaveBeenCalledTimes(3);
    // It's up, and a warning comes: it goes.
    expect(box.mock.lastCall?.[1].signal.aborted).toBe(false);
    warned();
    await tick();
    expect(box.mock.lastCall?.[1].signal.aborted).toBe(true);
    expect((await import("./holder.mjs")).isAsking()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("nothing else in the app shows a box", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("./", import.meta.url);
  const own = readdirSync(dir).filter((f) => f.endsWith(".mjs") && !f.includes(".test") && f !== "holder.mjs");
  const uses = own.flatMap((f) => (readFileSync(new URL(f, dir), "utf8").match(/dialog\.\w+/g) ?? []).map((u) => `${f}: ${u}`));
  // The one before anything looks for warnings: the app couldn't start, and ends.
  expect(uses).toEqual(["main.mjs: dialog.showErrorBox"]);
});
