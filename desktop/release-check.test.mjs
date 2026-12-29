// @ts-check
import { expect, it, vi } from "vitest";

/** @type {import("vitest").Mock<(o: any) => Promise<{ response: number }>>} */
const box = vi.hoisted(() => vi.fn(async () => ({ response: 1 })));
const fetch = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({ app: { getVersion: () => "0.11.0", focus() {} }, BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] }, dialog: { showMessageBox: box }, net: { fetch }, shell: { openExternal: vi.fn() } }));
vi.mock("./release-info.mjs", async (real) => ({ .../** @type {any} */ (await real()), downloadName: () => ".dmg" }));

it("speaks of a new version once its file for this system is there, not before", async () => {
  vi.useFakeTimers();
  const { checkReleasesFromMenu, checkReleasesFromPage, initReleaseChecks, openReleaseDownload } = await import("./release-check.mjs");
  const url = "https://github.com/x/y/releases/download/v0.11.1/StormCentral-0.11.1.dmg";
  const exe = { name: "StormCentral-Setup-0.11.1.exe", browser_download_url: "https://github.com/x/y/releases/download/v0.11.1/StormCentral-Setup-0.11.1.exe" };
  let assets = [exe];
  fetch.mockImplementation(async () => new Response(JSON.stringify({ tag_name: "v0.11.1", html_url: "https://github.com/x/y/releases/tag/v0.11.1", assets })));
  initReleaseChecks({ log: () => {}, repo: "x/y" });
  await vi.advanceTimersByTimeAsync(10);
  expect(box).not.toHaveBeenCalled();
  expect(await checkReleasesFromPage()).toEqual({ state: "current", current: "0.11.0", latest: "0.11.0" });
  expect(openReleaseDownload()).toBe(false);
  // Asked for by hand it answers, and with nothing wrong.
  await checkReleasesFromMenu();
  expect(box.mock.calls.map(([o]) => o.message)).toEqual(["Storm Central is up to date"]);
  // The Mac's file has come: the next look, four hours on, says so.
  assets = [exe, { name: "StormCentral-0.11.1.dmg", browser_download_url: url }];
  await vi.advanceTimersByTimeAsync(4 * 3_600_000);
  expect(box.mock.lastCall?.[0].message).toBe("Storm Central 0.11.1 is available");
  expect(await checkReleasesFromPage()).toMatchObject({ state: "available", latest: "0.11.1", downloadUrl: url });
  vi.useRealTimers();
});
