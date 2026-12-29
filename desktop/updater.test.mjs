// @ts-check
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";

const updater = vi.hoisted(() => ({ /** @type {any} */ it: null }));
vi.mock("electron", () => ({ app: { isPackaged: true, getVersion: () => "0.11.1" }, BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] }, dialog: { showMessageBox: async () => ({ response: 1 }) } }));
vi.mock("electron-updater", () => ({ default: { get autoUpdater() { return updater.it; } } }));
vi.mock("./linux.mjs", () => ({ appImage: () => "x", canReplace: () => true }));
vi.mock("./release-check.mjs", () => ({}));

it("names the version that is installed on closing: the one that's here, not the newest seen, and none after a failed download", async () => {
  updater.it = Object.assign(new EventEmitter(), { checkForUpdates: async () => null, quitAndInstall: vi.fn() });
  const { checkForUpdatesFromPage, initAutoUpdates, installsOnQuit } = await import("./updater.mjs");
  initAutoUpdates({ log: () => {}, repo: "x/y", open: () => {} });
  const say = (/** @type {string} */ what, /** @type {unknown} */ info) => updater.it.emit(what, info);
  expect(installsOnQuit()).toBe(null);
  say("update-available", { version: "0.11.2" });
  expect(installsOnQuit()).toBe(null);
  say("update-downloaded", { version: "0.11.2" });
  expect(installsOnQuit()).toBe("0.11.2");
  // Offline for a moment: it's still here.
  say("error", new Error("net::ERR_INTERNET_DISCONNECTED"));
  expect(installsOnQuit()).toBe("0.11.2");
  say("update-available", { version: "0.11.3" });
  expect(installsOnQuit()).toBe("0.11.2");
  expect(await checkForUpdatesFromPage()).toMatchObject({ state: "ready", latest: "0.11.2" });
  // The download of a newer one clears the one before.
  say("error", new Error("the download broke off"));
  expect(installsOnQuit()).toBe(null);
  say("update-available", { version: "0.11.3" });
  say("update-downloaded", { version: "0.11.3" });
  expect(installsOnQuit()).toBe("0.11.3");
});
