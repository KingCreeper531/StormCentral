// @ts-check
import { expect, it, vi } from "vitest";

/** @type {import("vitest").Mock<(...o: any[]) => Promise<{ response: number }>>} */
const box = vi.hoisted(() => vi.fn(async () => ({ response: 1 })));
const fetch = vi.hoisted(() => vi.fn());
const { events, windows } = await vi.hoisted(async () => ({ events: new (await import("node:events")).EventEmitter(), windows: /** @type {any[]} */ ([]) }));
vi.mock("electron", () => ({ app: Object.assign(events, { getVersion: () => "0.11.0", focus() {} }), BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => windows }, dialog: { showMessageBox: box }, net: { fetch }, shell: { openExternal: vi.fn() } }));
vi.mock("./release-info.mjs", async (real) => ({ .../** @type {any} */ (await real()), downloadName: () => ".dmg" }));

it("speaks of a new version once its file for this system is there, not before", async () => {
  vi.useFakeTimers();
  const { checkReleasesFromMenu, checkReleasesFromPage, initReleaseChecks, openReleaseDownload } = await import("./release-check.mjs");
  const url = "https://github.com/x/y/releases/download/v0.11.1/StormCentral-0.11.1.dmg";
  const exe = { name: "StormCentral-Setup-0.11.1.exe", browser_download_url: "https://github.com/x/y/releases/download/v0.11.1/StormCentral-Setup-0.11.1.exe" };
  let assets = [exe];
  fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: "v0.11.1", html_url: "https://github.com/x/y/releases/tag/v0.11.1", assets })));
  initReleaseChecks({ log: () => {}, repo: "x/y", open: () => {} });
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

it("on a Mac no box stands without a window: that would stop the whole app, and nobody would look for warnings", async () => {
  vi.resetModules();
  box.mockClear();
  windows.length = 0;
  const real = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  try {
    const { checkReleasesFromMenu, initReleaseChecks } = await import("./release-check.mjs");
    let version = "0.11.1";
    fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: `v${version}`, assets: [{ name: `StormCentral-${version}.dmg`, browser_download_url: `https://github.com/x/${version}.dmg` }] })));
    vi.useFakeTimers();
    const open = vi.fn();
    initReleaseChecks({ log: () => {}, repo: "x/y", open });
    await vi.advanceTimersByTimeAsync(10);
    // Days in the menu bar, and one more version.
    version = "0.11.2";
    await vi.advanceTimersByTimeAsync(9 * 3_600_000);
    expect(box).not.toHaveBeenCalled();
    const win = { isVisible: () => true, isMinimized: () => false };
    windows.push(win);
    events.emit("browser-window-focus");
    await vi.advanceTimersByTimeAsync(10);
    expect(box.mock.calls.map(([w, o]) => [w === win, o.message])).toEqual([[true, "Storm Central 0.11.2 is available"]]);
    // Asked for from the menu bar with the window closed: it's opened first.
    windows.length = 0;
    const asked = checkReleasesFromMenu();
    await vi.advanceTimersByTimeAsync(10);
    expect(open).toHaveBeenCalledTimes(1);
    expect(box).toHaveBeenCalledTimes(1);
    windows.push(win);
    events.emit("browser-window-focus");
    await asked;
    expect(box).toHaveBeenCalledTimes(2);
  } finally {
    Object.defineProperty(process, "platform", { value: real });
    vi.useRealTimers();
  }
});
