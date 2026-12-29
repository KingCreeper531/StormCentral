// @ts-check
import { app } from "electron";
import updaterPkg from "electron-updater";
import { box } from "./holder.mjs";
import { appImage, canReplace } from "./linux.mjs";
import { checkReleasesFromMenu, checkReleasesFromPage, initReleaseChecks, openReleaseDownload } from "./release-check.mjs";

/**
 * Updates from GitHub Releases. electron-builder writes the repository into
 * the packaged app (app-update.yml). We check on launch and every 4 hours,
 * download in the background, and ask before restarting. An update the user
 * defers installs when they next quit.
 *
 * The Mac app can't install updates (see release-check.mjs), so on macOS
 * every entry point here hands over to release-check.mjs, which tells the
 * user about a new version instead, and electron-updater is never started.
 * On Linux an AppImage replaces its own file; the .deb gets the notice.
 */
const CHECK_EVERY_MS = 4 * 3_600_000;
/** The Microsoft Store version: the Store installs updates, so this updater stays off. */
export const storeBuild = !!process.windowsStore;
/** The Mac app, and on Linux all but an AppImage that may replace its own file: update notices only. */
const noticeOnly = process.platform === "darwin" || (process.platform === "linux" && !canReplace(appImage()));

/** @type {(m: string) => void} */
let log = () => {};
/** Set while a check started from the menu is running, so its result is reported. */
let manualCheck = false;
let promptedFor = "";
/** The newest version seen, and the one that has finished downloading, which can be an older one. @type {{ latest: string | null, ready: string | null, downloading: boolean }} */
const state = { latest: null, ready: null, downloading: false };

/** A line in the tray's menu about a new version, `ready` once it's only to be installed; null takes it away. @typedef {(is: { version: string, ready: boolean, click: () => void } | null) => void} News */
/** Shows the window. */
let open = () => {};
/** @type {News} */
let news = () => {};
/** Asks first when somebody is on air. @type {(go: () => void) => void} */
let restart = (go) => go();

/** What a check from the menu found. It can come from the tray, with no window there. @param {import("electron").MessageBoxOptions} opts */
function tell(opts) {
  open();
  void box("the check", () => opts);
}

/** @param {boolean} [asked] Somebody wants it now; otherwise it comes by itself. */
async function askToRestart(asked = true) {
  const answer = await box("the restart", () =>
    state.ready
      ? {
          type: "info",
          buttons: ["Restart now", "Later"],
          defaultId: 0,
          cancelId: 1,
          message: `Storm Central ${state.ready} is ready to install`,
          detail: "Restart to finish updating. If you choose Later, the update installs the next time you quit.",
        }
      : null,
    { asked },
  );
  if (answer === 0) restart(() => setImmediate(() => updaterPkg.autoUpdater.quitAndInstall()));
}

async function check() {
  try {
    await updaterPkg.autoUpdater.checkForUpdates();
  } catch (err) {
    log(`updates: check failed: ${err instanceof Error ? err.message : err}`);
  }
}

/** @param {{ log: (m: string) => void, repo: string, open: () => void, news: News, restart: (go: () => void) => void }} opts */
export function initAutoUpdates(opts) {
  log = opts.log;
  open = opts.open;
  news = opts.news;
  restart = opts.restart;
  if (!app.isPackaged) {
    log("updates: disabled in development builds");
    return;
  }
  if (storeBuild) {
    log("updates: handled by the Microsoft Store");
    return;
  }
  if (noticeOnly) {
    initReleaseChecks(opts);
    return;
  }
  // Created on first use, so the Mac app never sets up Squirrel.Mac.
  const { autoUpdater } = updaterPkg;
  autoUpdater.logger = { info: (m) => log(`updates: ${m}`), warn: (m) => log(`updates: ${m}`), error: (m) => log(`updates: ${m}`), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    state.latest = info.version;
    state.downloading = true;
    if (!manualCheck) return;
    manualCheck = false;
    tell({ type: "info", message: `Downloading Storm Central ${info.version}`, detail: "You'll be asked to restart when it's ready." });
  });
  autoUpdater.on("update-not-available", (info) => {
    state.latest = info?.version ?? app.getVersion();
    if (!manualCheck) return;
    manualCheck = false;
    tell({ type: "info", message: "Storm Central is up to date", detail: `Version ${app.getVersion()} is the latest release.` });
  });
  autoUpdater.on("error", (err) => {
    // A download that breaks off has cleared the file of the one before. (An error while only asking hasn't.)
    if (state.downloading) {
      state.ready = null;
      news(null);
    }
    state.downloading = false;
    log(`updates: ${err.message}`);
    if (!manualCheck) return;
    manualCheck = false;
    tell({ type: "warning", message: "Couldn't check for updates", detail: "Check your internet connection and try again." });
  });
  autoUpdater.on("update-downloaded", (info) => {
    state.latest = info.version;
    state.ready = info.version;
    state.downloading = false;
    news({ version: info.version, ready: true, click: () => (open(), void askToRestart()) });
    if (promptedFor === info.version) return;
    promptedFor = info.version;
    void askToRestart(false);
  });

  void check();
  setInterval(() => void check(), CHECK_EVERY_MS);
}

/** The version that is installed when the app closes. */
export const installsOnQuit = () => state.ready;

/** Help → Check for updates… */
export function checkForUpdatesFromMenu() {
  if (!app.isPackaged) {
    tell({ type: "info", message: "Updates are disabled in development builds" });
    return;
  }
  if (storeBuild) {
    tell({ type: "info", message: "Storm Central updates through the Microsoft Store", detail: "New versions install automatically. To check now, open the Store's Library." });
    return;
  }
  if (noticeOnly) {
    void checkReleasesFromMenu();
    return;
  }
  // "Later" was said, or not even asked.
  if (state.ready) {
    open();
    void askToRestart();
    return;
  }
  manualCheck = true;
  void check();
}

/**
 * "available" (macOS, and Linux's .deb): a newer version is out, and downloadUrl is its file or release page.
 * @typedef {{ state: "current" | "downloading" | "ready" | "available" | "error" | "unsupported" | "store", current: string, latest: string | null, downloadUrl?: string }} UpdateStatus
 */

/** @returns {UpdateStatus} */
function status() {
  const current = app.getVersion();
  if (!app.isPackaged) return { state: "unsupported", current, latest: null };
  if (storeBuild) return { state: "store", current, latest: null };
  if (state.ready) return { state: "ready", current, latest: state.ready };
  if (state.downloading) return { state: "downloading", current, latest: state.latest };
  return { state: "current", current, latest: state.latest ?? current };
}

/**
 * Settings → Check for updates: checks now and reports the result to the page
 * (no dialog). A newer version starts downloading; "ready" means restart to
 * install. On macOS, "available" comes with a download link instead.
 * @returns {Promise<UpdateStatus>}
 */
export async function checkForUpdatesFromPage() {
  if (app.isPackaged && noticeOnly) return checkReleasesFromPage();
  if (!app.isPackaged || storeBuild || state.ready) return status();
  try {
    const result = await updaterPkg.autoUpdater.checkForUpdates();
    const latest = result?.updateInfo?.version ?? null;
    if (latest) state.latest = latest;
  } catch (err) {
    log(`updates: check failed: ${err instanceof Error ? err.message : err}`);
    return { state: "error", current: app.getVersion(), latest: state.latest };
  }
  return status();
}

/** Restart into a downloaded update (on macOS: open the newer version's download). Returns false when there's none. */
export function installUpdateFromPage() {
  if (noticeOnly) return app.isPackaged && openReleaseDownload();
  if (!state.ready) return false;
  setImmediate(() => updaterPkg.autoUpdater.quitAndInstall());
  return true;
}
