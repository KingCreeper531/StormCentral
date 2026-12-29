// @ts-check
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";

/** @type {import("vitest").Mock<(...o: any[]) => Promise<{ response: number }>>} */
const box = vi.hoisted(() => vi.fn(async () => ({ response: 1 })));
const { events } = await vi.hoisted(async () => ({ events: new (await import("node:events")).EventEmitter() }));
const updater = vi.hoisted(() => ({ /** @type {any} */ it: null }));
vi.mock("electron", () => ({ app: Object.assign(events, { isPackaged: true, getVersion: () => "0.11.1" }), dialog: { showMessageBox: box } }));
vi.mock("electron-updater", () => ({ default: { get autoUpdater() { return updater.it; } } }));
vi.mock("./linux.mjs", () => ({ appImage: () => "x", canReplace: () => true }));
vi.mock("./release-check.mjs", () => ({}));

it("names the version that is installed on closing: the one that's here, not the newest seen, and none after a failed download", async () => {
  updater.it = Object.assign(new EventEmitter(), { checkForUpdates: async () => null, quitAndInstall: vi.fn() });
  const { checkForUpdatesFromPage, initAutoUpdates, installsOnQuit } = await import("./updater.mjs");
  initAutoUpdates({ log: () => {}, repo: "x/y", open: () => {}, news: () => {}, restart: (go) => go() });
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

it("asks to restart once the window is seen, says it in the tray's menu until then, and asks first when somebody is on air", async () => {
  vi.resetModules();
  box.mockClear();
  updater.it = Object.assign(new EventEmitter(), { checkForUpdates: async () => null, quitAndInstall: vi.fn() });
  const { holdBy } = await import("./holder.mjs");
  const { checkForUpdatesFromMenu, initAutoUpdates } = await import("./updater.mjs");
  /** @type {any} */
  let window = null;
  const win = { once: () => {}, off: () => {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, isMinimized: () => false };
  const open = vi.fn(() => void (window = win)), restart = vi.fn(), news = vi.fn();
  holdBy(() => window);
  initAutoUpdates({ log: () => {}, repo: "x/y", open, news, restart });
  const tick = () => new Promise((ok) => setTimeout(ok));
  updater.it.emit("update-available", { version: "0.11.2" });
  updater.it.emit("update-downloaded", { version: "0.11.2" });
  // A newer one before anybody has opened it: asked once, for that.
  updater.it.emit("update-available", { version: "0.11.3" });
  updater.it.emit("update-downloaded", { version: "0.11.3" });
  await tick();
  expect(box).not.toHaveBeenCalled();
  expect(news.mock.lastCall?.[0]).toMatchObject({ version: "0.11.3", ready: true });
  box.mockResolvedValueOnce({ response: 0 });
  news.mock.lastCall?.[0].click();
  events.emit("browser-window-focus");
  await tick();
  expect(open).toHaveBeenCalledTimes(1);
  expect(box.mock.calls.map(([w, o]) => [w === win, o.message])).toEqual([[true, "Storm Central 0.11.3 is ready to install"]]);
  expect(restart).toHaveBeenCalledTimes(1);
  expect(updater.it.quitAndInstall).not.toHaveBeenCalled();
  // "Later" was said, and it's asked for from the tray with the window closed: it's opened, and there's no word of a download, but the question itself.
  window = null;
  updater.it.checkForUpdates = vi.fn();
  checkForUpdatesFromMenu();
  await tick();
  expect(open).toHaveBeenCalledTimes(2);
  expect(updater.it.checkForUpdates).not.toHaveBeenCalled();
  expect(box).toHaveBeenCalledTimes(2);
  expect(box.mock.lastCall?.[1].message).toBe("Storm Central 0.11.3 is ready to install");
  // Its file is gone with a newer download that broke off: then it's a check like any other, and says what it finds.
  updater.it.emit("update-available", { version: "0.11.4" });
  updater.it.emit("error", new Error("the download broke off"));
  window = null;
  checkForUpdatesFromMenu();
  updater.it.emit("update-not-available", { version: "0.11.1" });
  await tick();
  expect(open).toHaveBeenCalledTimes(3);
  expect(box.mock.lastCall?.[1].message).toBe("Storm Central is up to date");
});
