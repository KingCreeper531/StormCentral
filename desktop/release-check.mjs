// @ts-check
import { app, net, shell } from "electron";
import { appImage } from "./linux.mjs";
import { box } from "./holder.mjs";
import { compareVersions, downloadName, httpsUrl, parseRelease } from "./release-info.mjs";

/**
 * Update notices for the Mac app, which can't update itself: it's ad-hoc
 * signed (no Apple Developer ID), and Squirrel.Mac, which electron-updater
 * installs through on macOS, only accepts updates signed with one. Instead
 * this checks the latest GitHub release on launch and every 4 hours and, when
 * it's newer, says so with a Download button that opens the .dmg in the
 * browser, like the Android app's notice. updater.mjs routes here on macOS.
 *
 * The same on Linux for what's installed from the .deb (replacing it takes
 * the administrator's password, which a program in the background has no
 * business asking for), and for an AppImage in a folder it can't write to.
 */
const CHECK_EVERY_MS = 4 * 3_600_000;
/** Settings checks when it opens and again from its button; one GitHub call answers both. */
const FRESH_MS = 60_000;

/** @typedef {import("./release-info.mjs").ReleaseInfo} ReleaseInfo */

/** @type {(m: string) => void} */
let log = () => {};
let repo = "";
/** @type {ReleaseInfo | null} The latest release seen. */
let latest = null;
let checkedAt = 0;
/** @type {Promise<ReleaseInfo> | null} */
let inFlight = null;
/** A version announced by the automatic check isn't announced again until the app restarts. */
let announced = "";
/** Shows the window. */
let open = () => {};
/** A line in the tray's menu, or none. @type {import("./updater.mjs").News} */
let news = () => {};

const current = () => app.getVersion();
/** One that has no file for this system yet isn't there: "Download" would lead to a page without it. The next check asks again. @returns {{ version: string, downloadUrl: string } | null} */
const newer = () => (latest?.downloadUrl && compareVersions(latest.version, current()) > 0 ? { version: latest.version, downloadUrl: latest.downloadUrl } : null);
/** @param {unknown} err */
const reason = (err) => (err instanceof Error ? err.message : String(err));

/** @param {string} url */
function openInBrowser(url) {
  const href = httpsUrl(url);
  if (href) void shell.openExternal(href);
}

async function fetchLatest() {
  const res = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": `StormCentral/${current()}` },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const info = parseRelease(await res.json(), downloadName(process.platform, process.arch, !!appImage()));
  if (!info) throw new Error("the latest release has no version");
  if (!info.downloadUrl) log(`updates: ${info.version} has no file for this system yet`);
  return info;
}

/** The latest release, from GitHub or from a check in the last minute. Throws when GitHub can't be reached. */
function refresh() {
  if (latest && Date.now() - checkedAt < FRESH_MS) return Promise.resolve(latest);
  inFlight ??= fetchLatest()
    .then((info) => {
      // One that has a file for this system isn't forgotten over a newer one that has none yet.
      if (info.downloadUrl || !newer()) latest = info;
      checkedAt = Date.now();
      return info;
    })
    .finally(() => (inFlight = null));
  return inFlight;
}

const HOW =
  process.platform === "darwin"
    ? "Download the new one, open it and drag Storm Central to Applications to replace this copy."
    : appImage()
      ? "Download the new AppImage and put it in place of this one."
      : "Download the new .deb and install it over this one.";

/** @param {boolean} [asked] Somebody wants it now; otherwise it comes by itself. */
async function announce(asked = true) {
  const answer = await box("a new version", () => {
    const release = newer();
    if (!release) return null;
    announced = release.version;
    return {
      type: "info",
      buttons: ["Download", "Later"],
      defaultId: 0,
      cancelId: 1,
      message: `Storm Central ${release.version} is available`,
      detail: `You have version ${current()}. ${HOW} Your settings stay.`,
    };
  }, { asked });
  if (answer === 0) openReleaseDownload();
}

/** What a check found, in the tray's menu. */
function tellTray() {
  const release = newer();
  news(release && { version: release.version, ready: false, click: () => (open(), void announce()) });
  return release;
}

async function autoCheck() {
  try {
    await refresh();
  } catch (err) {
    log(`updates: check failed: ${reason(err)}`);
    return;
  }
  const release = tellTray();
  if (!release || announced === release.version) return;
  log(`updates: ${release.version} is available`);
  await announce(false);
}

/** @param {{ log: (m: string) => void, repo: string, open: () => void, news: import("./updater.mjs").News }} opts */
export function initReleaseChecks(opts) {
  log = opts.log;
  open = opts.open;
  news = opts.news;
  repo = /^[\w.-]+\/[\w.-]+$/.test(opts.repo) ? opts.repo : "";
  if (!repo) {
    log("updates: no repository to check");
    return;
  }
  log(`updates: checking ${repo} releases (this build can't install updates itself)`);
  void autoCheck();
  setInterval(() => void autoCheck(), CHECK_EVERY_MS);
}

/** App menu or menu bar icon → Check for updates… */
export async function checkReleasesFromMenu() {
  // Picked from the menu bar icon, the app may be behind other windows or have none; bring it forward for the answer.
  open();
  app.focus({ steal: true });
  try {
    if (!repo) throw new Error("no repository to check");
    await refresh();
  } catch (err) {
    log(`updates: check failed: ${reason(err)}`);
    void box("the check", () => ({ type: "warning", message: "Couldn't check for updates", detail: "Check your internet connection and try again." }));
    return;
  }
  if (tellTray()) await announce();
  else void box("the check", () => ({ type: "info", message: "Storm Central is up to date", detail: `Version ${current()} is the latest for this computer.` }));
}

/**
 * Settings → Check for updates: the result for the page, which shows a
 * Download link when a newer version is out (no dialog).
 * @returns {Promise<{ state: "available" | "current" | "error", current: string, latest: string | null, downloadUrl?: string }>}
 */
export async function checkReleasesFromPage() {
  try {
    if (!repo) throw new Error("no repository to check");
    await refresh();
  } catch (err) {
    log(`updates: check failed: ${reason(err)}`);
    return { state: "error", current: current(), latest: latest?.version ?? null };
  }
  const release = newer();
  if (release) return { state: "available", current: current(), latest: release.version, downloadUrl: release.downloadUrl };
  return { state: "current", current: current(), latest: current() };
}

/** Opens the newer version's download in the browser. Returns false when there's none. */
export function openReleaseDownload() {
  const release = newer();
  if (!release) return false;
  openInBrowser(release.downloadUrl);
  return true;
}
