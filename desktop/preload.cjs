// @ts-check
"use strict";
/**
 * The page's only door into the desktop shell: `window.stormcentralDesktop`.
 * The window is sandboxed, so this is CommonJS and may only require
 * "electron". Arguments are copied field by field (nothing else crosses),
 * and the main process validates them again and checks the sender's origin.
 */
// A sandboxed preload can't use ES modules; require("electron") is its only import.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge, ipcRenderer } = require("electron");

const CHANNEL = {
  trayStatus: "stormcentral:tray-status",
  showWindow: "stormcentral:show-window",
  getSettings: "stormcentral:get-settings",
  setSettings: "stormcentral:set-settings",
  checkUpdates: "stormcentral:check-updates",
  installUpdate: "stormcentral:install-update",
  openOutsidePage: "stormcentral:open-outside-page",
  kept: "stormcentral:kept",
  notify: "stormcentral:notify",
  showing: "stormcentral:showing",
  closeNote: "stormcentral:close-note",
  notificationSetting: "stormcentral:notification-setting",
};

// What the app told of while the page was put away (rest.mjs), before the page looks what it has told. Not in frames or on
// the app's own pages (main.mjs says whose it is).
if (/^https?:$/.test(location.protocol)) {
  const HANDED = "stormcentral:alerts:handed";
  const kept = ipcRenderer.sendSync(CHANNEL.kept);
  try {
    // A page that doesn't leave it any more isn't put away by the word of one before it.
    if (kept) localStorage.removeItem("stormcentral:alerts:watching");
    // It has these already, and may have told of more since.
    if (kept && !(kept[HANDED] && localStorage.getItem(HANDED) === kept[HANDED])) {
      const { here, ...told } = kept;
      for (const [key, value] of Object.entries(told)) {
        if (typeof value === "string") localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      }
      // Where My location is by now: the page would begin where the computer was, and tell of that place's warnings.
      const saved = here && JSON.parse(localStorage.getItem("stormcentral:v1") ?? "null");
      if (saved?.state?.location?.source === "gps") {
        saved.state.location = JSON.parse(here);
        localStorage.setItem("stormcentral:v1", JSON.stringify(saved));
      }
    }
  } catch {
    // Storage full or blocked: at worst something is told twice.
  }
}

/** @param {unknown} v */
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

contextBridge.exposeInMainWorld("stormcentralDesktop", {
  platform: process.platform,

  /** Broadcast mode's picture may open in a window of its own (main.mjs, popoutKey). */
  pictureWindow: true,

  /** @param {{ text: string, tooltip: string, iconDataUrl?: string, badge?: "red" | "orange" }} status */
  setTrayStatus(status) {
    if (!isObject(status)) return;
    const { text, tooltip, iconDataUrl, badge } = status;
    if (typeof text !== "string" || typeof tooltip !== "string") return;
    if (iconDataUrl !== undefined && typeof iconDataUrl !== "string") return;
    /** @type {{ text: string, tooltip: string, iconDataUrl?: string, badge?: "red" | "orange" }} */
    const payload = { text, tooltip };
    if (iconDataUrl !== undefined) payload.iconDataUrl = iconDataUrl;
    // The warning dot's colour: macOS shows it beside the temperature (it doesn't use the drawn icon).
    if (badge === "red" || badge === "orange") payload.badge = badge;
    ipcRenderer.send(CHANNEL.trayStatus, payload);
  },

  /** The app shows them itself (notes.mjs): they outlive this page. */
  notifications: {
    /** @param {{ tag: string, title: string, body: string, silent: boolean, stays: boolean }} n @returns {Promise<boolean>} */
    show: ({ tag, title, body, silent, stays }) => ipcRenderer.invoke(CHANNEL.notify, { tag, title, body, silent, stays }),
    /** @returns {Promise<{ tag: string, title: string, body: string, at: number }[]>} */
    showing: () => ipcRenderer.invoke(CHANNEL.showing),
    /** @param {string} tag */
    close: (tag) => ipcRenderer.send(CHANNEL.closeNote, String(tag)),
  },

  showWindow() {
    ipcRenderer.send(CHANNEL.showWindow);
  },

  /** Checks GitHub Releases now. @returns {Promise<{ state: string, current: string, latest: string | null, downloadUrl?: string }>} */
  checkForUpdates() {
    return ipcRenderer.invoke(CHANNEL.checkUpdates);
  },

  /** Restarts into a downloaded update (macOS: opens the newer version's download). @returns {Promise<boolean>} */
  installUpdate() {
    return ipcRenderer.invoke(CHANNEL.installUpdate);
  },

  /** Opens another site's page in a window of its own, with no way into the app. @param {string} url @param {{ bar?: string, lang?: string }} [look] @returns {Promise<boolean>} */
  openOutsidePage(url, look) {
    if (typeof url !== "string") return Promise.reject(new TypeError("openOutsidePage expects an address"));
    const { bar, lang } = isObject(look) ? look : {};
    return ipcRenderer.invoke(CHANNEL.openOutsidePage, { url, bar: typeof bar === "string" ? bar : undefined, lang: typeof lang === "string" ? lang : undefined });
  },

  /** Opens Windows' own setting for the app's notifications. */
  openNotificationSetting() {
    ipcRenderer.send(CHANNEL.notificationSetting);
  },

  /** @returns {Promise<{ closeToTray: boolean, launchAtLogin: boolean }>} */
  getSettings() {
    return ipcRenderer.invoke(CHANNEL.getSettings);
  },

  /** @param {{ closeToTray?: boolean, launchAtLogin?: boolean }} partial */
  setSettings(partial) {
    if (!isObject(partial)) return Promise.reject(new TypeError("setSettings expects an object"));
    /** @type {Record<string, boolean>} */
    const patch = {};
    for (const key of /** @type {const} */ (["closeToTray", "launchAtLogin"])) {
      const value = partial[key];
      if (value === undefined) continue;
      if (typeof value !== "boolean") return Promise.reject(new TypeError(`${key} must be a boolean`));
      patch[key] = value;
    }
    if (Object.keys(patch).length === 0) return ipcRenderer.invoke(CHANNEL.getSettings);
    return ipcRenderer.invoke(CHANNEL.setSettings, patch);
  },
});
