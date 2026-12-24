// @ts-check
/**
 * Storm Central for Windows and macOS. An Electron window around the app's
 * own Next.js server, which runs locally (server.mjs), so every feature works
 * with no hosting: radar, all modes, and accounts and reports stored on this PC.
 *
 * A build can instead point at a hosted Storm Central (STORMCENTRAL_URL at
 * build time, baked into package.json by electron-builder.config.mjs), so all
 * users share one spotter network; released Mac apps always do. Updates come
 * from GitHub Releases (on macOS as a notice with a download, updater.mjs).
 *
 * A tray (macOS: menu bar) icon shows the current temperature. Closing the
 * window can hide it instead of quitting, so the page keeps watching for
 * warnings, and the app can start hidden at sign-in (settings.mjs, tray.mjs).
 * On macOS the app also behaves as Mac apps do: the app menu, staying in the
 * Dock with no window, and the Dock icon bringing the window back.
 */
import { app, autoUpdater as nativeUpdater, BrowserWindow, dialog, ipcMain, Menu, Notification, screen, session, shell } from "electron";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLog } from "./log.mjs";
import { isOutside, openOutsidePage } from "./outside.mjs";
import { parseOutsideRequest } from "./outside-url.mjs";
import { isTall, newPictureBounds, savedPicture } from "./picture.mjs";
import { startLocalServer } from "./server.mjs";
import { openSettings, parseSettingsPatch, publicSettings } from "./settings.mjs";
import { appIcon, createTray, parseTrayStatus } from "./tray.mjs";
import { checkForUpdatesFromMenu, checkForUpdatesFromPage, initAutoUpdates, installUpdateFromPage } from "./updater.mjs";
import { loadWindowState, trackWindowState } from "./window-state.mjs";

const require = createRequire(import.meta.url);
/** @type {{ stormcentral?: { remoteUrl?: string | null, repo?: string } }} */
const meta = require("./package.json");

const APP_ID = "io.github.kingcreeper531.stormcentral";
const IS_MAC = process.platform === "darwin";
const REPO = meta.stormcentral?.repo || "KingCreeper531/StormCentral";
const REMOTE_URL = httpsUrl(meta.stormcentral?.remoteUrl);
/** Permissions the UI may use: "Use my location", copying share links, map fullscreen, warning notifications. */
const ALLOWED_PERMISSIONS = new Set(["geolocation", "clipboard-sanitized-write", "fullscreen", "notifications"]);
const PRELOAD = fileURLToPath(new URL("./preload.cjs", import.meta.url));
/** Passed by the sign-in login item: start in the tray, without a window. */
const START_HIDDEN = process.argv.includes("--hidden");
/** Must match between set- and getLoginItemSettings for `openAtLogin` to read back correctly. */
const LOGIN_ITEM = { args: ["--hidden"] };
/** IPC channels, mirrored in preload.cjs. */
const IPC = {
  trayStatus: "stormcentral:tray-status",
  showWindow: "stormcentral:show-window",
  getSettings: "stormcentral:get-settings",
  setSettings: "stormcentral:set-settings",
  checkUpdates: "stormcentral:check-updates",
  installUpdate: "stormcentral:install-update",
  openOutsidePage: "stormcentral:open-outside-page",
};

const log = createLog(path.join(app.getPath("logs"), "main.log"));
const settings = openSettings(path.join(app.getPath("userData"), "settings.json"), { log });
/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {ReturnType<typeof createTray> | null} */
let tray = null;
/** Set once a real quit starts (tray Quit, File → Quit, an update install, sign-out), so closing isn't turned into hiding and nothing is asked twice. */
let isQuitting = false;
/** Origin the UI is served from; anything else opens in the default browser. */
let appOrigin = "";
/** The UI's URL, once the server is up. */
let appUrl = "";
/** The first window exists; later launches just show it. */
let started = false;
/** macOS: a stormcentral:// link launched the app, so it starts with a window even at login. */
let openedFromLink = false;
/** Professional-mode panels popped out of the workspace onto other monitors, and the window with an outside page (outside.mjs). */
const popouts = new Set();
/** Broadcast mode's picture: it's on air, so it doesn't go away with the main window. @type {Set<BrowserWindow>} */
const pictures = new Set();

/** @param {unknown} value */
function httpsUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** @param {string} url */
function isAppUrl(url) {
  try {
    return appOrigin !== "" && new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

/** @param {string} url */
function openExternal(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:") void shell.openExternal(u.href);
  } catch {
    /* not a URL */
  }
}

// ─── Static pages shown before the app loads ────────────────────────────────

/** The app's dark frame colour (FRAME_COLOR in src/lib/theme.ts): the window while the page loads, and these pages. */
const FRAME = "#101c34";

/** branding/icon-small.svg on its rounded tile; inline, because these pages may not load anything. */
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-512 -512 1024 1024" width="56" height="56"><defs><linearGradient id="upper" gradientUnits="userSpaceOnUse" x1="-385" y1="-585" x2="385" y2="585"><stop stop-color="#3b78ec"/><stop offset="1" stop-color="#1f53c6"/></linearGradient><linearGradient id="lower" gradientUnits="userSpaceOnUse" x1="-385" y1="-585" x2="385" y2="585"><stop stop-color="#285ece"/><stop offset="1" stop-color="#1e50b5"/></linearGradient><clipPath id="tile"><path transform="translate(-512 -512)" d="M368.64 0L655.36 0C784.396 0 848.914 0 898.199 25.112A230.4 230.4 0 0 1 998.888 125.801C1024 175.086 1024 239.604 1024 368.64L1024 655.36C1024 784.396 1024 848.914 998.888 898.199A230.4 230.4 0 0 1 898.199 998.888C848.914 1024 784.396 1024 655.36 1024L368.64 1024C239.604 1024 175.086 1024 125.801 998.888A230.4 230.4 0 0 1 25.112 898.199C0 848.914 0 784.396 0 655.36L0 368.64C0 239.604 0 175.086 25.112 125.801A230.4 230.4 0 0 1 125.801 25.112C175.086 0 239.604 0 368.64 0Z"/></clipPath></defs><g clip-path="url(#tile)"><rect x="-512" y="-512" width="1024" height="1024" fill="url(#lower)"/><path fill="url(#upper)" d="M-865 -213C-817 -33 -727 105 -627 200C-527 294 -418 347 -318 368A348 348 0 0 0 -196.1 294.9A420 420 0 1 1 318 -368C418 -347 527 -294 627 -200C727 -105 817 33 865 213V-900H-900Z"/><path fill="#133072" d="M318 -368A420 420 0 1 0 -196.1 294.9A348 348 0 0 1 -318 368A420 420 0 1 0 196.1 -294.9A348 348 0 0 1 318 -368Z"/><path fill="#07122e" d="M189.3 -364.1A346.2 346.2 0 0 0 -142.8 241.6L-189.3 364.1A346.2 346.2 0 0 0 142.8 -241.6Z"/><path fill="#ffdd3d" stroke="#ffdd3d" stroke-width="28" stroke-linejoin="bevel" d="M318 -368A534 534 0 0 0 -252 50H-48A446 446 0 0 1 -318 368A534 534 0 0 0 252 -50H48A446 446 0 0 1 318 -368Z"/></g></svg>`;

/** @param {string} body */
const page = (body) =>
  "data:text/html;charset=utf-8," +
  encodeURIComponent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>html,body{height:100%;margin:0;background:${FRAME};color:#b1bed5;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px}
h1{margin:0;font-size:15px;font-weight:600;color:#fff}p{margin:0;max-width:420px}
a{display:inline-block;margin-top:6px;padding:7px 14px;border:1px solid #2b3c5e;border-radius:6px;background:#1d2d4e;color:#fff;text-decoration:none}
a:hover{background:#2b3c5e}</style></head><body><main>${ICON}${body}</main></body></html>`);

const SPLASH = page(`<p>Starting Storm Central…</p>`);

/** @param {string} url @param {string} reason */
const offlinePage = (url, reason) =>
  page(
    `<h1>Can't reach Storm Central</h1><p>Check your internet connection. (${reason.replace(/[<>&"]/g, "")})</p><a href="${encodeURI(url)}">Try again</a>`,
  );

// ─── Window, menu and security ──────────────────────────────────────────────

/** @param {{ hidden: boolean }} opts */
function createWindow({ hidden }) {
  const stateFile = path.join(app.getPath("userData"), "window-state.json");
  const { bounds, maximized } = loadWindowState(stateFile);
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 360,
    minHeight: 560,
    show: false,
    backgroundColor: FRAME,
    title: "Storm Central",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      preload: PRELOAD,
      // The page's alert watcher must keep its timers running while the window is hidden in the tray.
      backgroundThrottling: false,
    },
  });
  if (hidden) {
    // maximize() would show the window, and an unseen window's bounds aren't worth saving.
    win.once("show", () => {
      if (maximized) win.maximize();
      trackWindowState(win, stateFile);
    });
  } else {
    if (maximized) win.maximize();
    trackWindowState(win, stateFile);
    win.once("ready-to-show", () => win.show());
  }
  win.on("close", (event) => {
    if (isQuitting) return;
    if (!keepsRunningInTray()) {
      if (staysOnAir()) event.preventDefault();
      return;
    }
    event.preventDefault();
    win.hide();
    showTrayHintOnce();
  });
  // Pop-out panels follow the workspace that drives them: hidden with it, back with it, gone with it. The picture on air doesn't.
  win.on("hide", () => popouts.forEach((w) => !w.isDestroyed() && w.hide()));
  win.on("show", () => popouts.forEach((w) => !w.isDestroyed() && w.showInactive()));
  win.on("closed", () => popouts.forEach((w) => !w.isDestroyed() && w.close()));
  // Windows sign-out or shutdown: let the window close, or it would hold up the session ending.
  win.on("query-session-end", () => (isQuitting = true));
  win.on("session-end", () => (isQuitting = true));
  win.webContents.on("did-fail-load", (_e, code, description, url, isMainFrame) => {
    // -3 is ERR_ABORTED: a navigation replaced by another, not a failure.
    if (isMainFrame && code !== -3 && isAppUrl(url)) void win.loadURL(offlinePage(url, description));
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    log(`renderer gone: ${details.reason}`);
    if (details.reason !== "clean-exit" && !win.isDestroyed()) win.webContents.reload();
  });
  void win.loadURL(SPLASH);
  return win;
}

/** Shows and focuses the window, recreating it if it was ever really closed. */
function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = openMainWindow({ hidden: false });
    if (appUrl) loadApp(mainWindow, appUrl);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** @param {{ hidden: boolean }} opts */
function openMainWindow(opts) {
  const win = createWindow(opts);
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
    // macOS keeps running without a window, but nothing updates the menu bar icon then; don't leave a stale temperature.
    if (IS_MAC && !isQuitting) tray?.setStatus({ text: "", tooltip: "" });
  });
  return win;
}

/** @param {BrowserWindow} win @param {string} url */
function loadApp(win, url) {
  // A failed load shows the offline page (did-fail-load), so it isn't fatal here.
  win.loadURL(url).catch((err) => log(`load failed: ${err instanceof Error ? err.message : err}`));
}

// ─── Tray, close to tray, sign-in launch ────────────────────────────────────

function keepsRunningInTray() {
  // On macOS the Dock icon brings a hidden window back, menu bar icon or not.
  return (tray !== null || IS_MAC) && settings.get().closeToTray;
}

/** @type {Notification | null} Held so its click handler outlives the call. */
let trayHint = null;

function showTrayHintOnce() {
  if (settings.get().trayHintShown) return;
  settings.update({ trayHintShown: true });
  if (!Notification.isSupported()) return;
  trayHint = new Notification({
    title: "Storm Central is still running",
    body: IS_MAC ? "It keeps checking for warnings. Quit from the menu bar icon or with ⌘Q." : "It keeps checking for warnings. Quit from the tray icon.",
    icon: appIcon(),
    silent: true,
  });
  trayHint.on("click", showWindow);
  // macOS only shows notifications from code-signed apps; the ad-hoc signed build may not qualify.
  if (IS_MAC) trayHint.on("failed", (_e, error) => log(`notification failed: ${error}`));
  trayHint.show();
}

/**
 * True when someone is on air and wants to stay there: the picture would go
 * with the app, and viewers see it. Asked before the last way back is gone.
 */
function staysOnAir() {
  const open = [...pictures].filter((w) => !w.isDestroyed());
  if (!open.length) return false;
  const opts = /** @type {import("electron").MessageBoxSyncOptions} */ ({
    type: "warning",
    buttons: ["Stay on air", "End the broadcast"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: "You're on air",
    detail: "Broadcast mode's picture closes with Storm Central. Your streaming program has nothing to show then.",
  });
  // The main window may be hidden, but the picture is there to be asked on.
  if (dialog.showMessageBoxSync(mainWindow?.isVisible() ? mainWindow : open[0], opts) === 0) return true;
  open.forEach((w) => w.destroy());
  return false;
}

/**
 * Packaged Windows/macOS builds only: a dev build would register the bare
 * Electron binary, and a Store (MSIX) app can't add itself to startup.
 */
const loginItemSupported = () => app.isPackaged && !process.windowsStore && (process.platform === "win32" || process.platform === "darwin");

function currentSettings() {
  /** @type {import("./settings.mjs").PublicSettings & { launchAtLoginSupported?: boolean }} */
  const s = { ...publicSettings(settings.get()), launchAtLoginSupported: loginItemSupported() || !app.isPackaged };
  // Windows owns the truth: the user may have removed the entry in Task Manager or Settings.
  if (loginItemSupported()) s.launchAtLogin = app.getLoginItemSettings(LOGIN_ITEM).openAtLogin;
  return s;
}

/** @param {Partial<import("./settings.mjs").PublicSettings>} patch */
function applySettings(patch) {
  if (patch.launchAtLogin !== undefined) {
    if (loginItemSupported()) {
      app.setLoginItemSettings({ openAtLogin: patch.launchAtLogin, ...LOGIN_ITEM });
      // macOS may hold a new login item until it's approved in System Settings → General → Login Items.
      if (IS_MAC) log(`settings: login item ${app.getLoginItemSettings().status}`);
    } else log("settings: launch at sign-in only applies to installed Windows builds");
  }
  settings.update(patch);
  log(`settings: ${JSON.stringify(patch)}`);
  return currentSettings();
}

// ─── Bridge to the page (preload.cjs) ───────────────────────────────────────

/**
 * Only the app's own page, in the main window's top frame, may use the
 * bridge. The splash and offline pages share the preload but not the origin.
 * @param {import("electron").IpcMainEvent | import("electron").IpcMainInvokeEvent} event
 */
function fromApp(event) {
  const frame = event.senderFrame;
  return (
    mainWindow !== null &&
    !mainWindow.isDestroyed() &&
    event.sender === mainWindow.webContents &&
    frame !== null &&
    frame.parent === null &&
    isAppUrl(frame.url)
  );
}

function registerIpc() {
  ipcMain.on(IPC.trayStatus, (event, payload) => {
    if (!fromApp(event)) return;
    const status = parseTrayStatus(payload);
    if (status) tray?.setStatus(status);
    else log("ipc: ignored an invalid tray status");
  });
  ipcMain.on(IPC.showWindow, (event) => {
    if (fromApp(event)) showWindow();
  });
  ipcMain.handle(IPC.getSettings, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    return currentSettings();
  });
  ipcMain.handle(IPC.setSettings, (event, payload) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    const patch = parseSettingsPatch(payload);
    if (!patch) throw new Error("Invalid settings");
    return applySettings(patch);
  });
  ipcMain.handle(IPC.checkUpdates, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    return checkForUpdatesFromPage();
  });
  ipcMain.handle(IPC.installUpdate, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    if (staysOnAir()) return false;
    return installUpdateFromPage();
  });
  ipcMain.handle(IPC.openOutsidePage, (event, payload) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    const request = parseOutsideRequest(payload);
    if (!request) return false;
    const win = openOutsidePage(request, { home: mainWindow, log });
    if (!popouts.has(win)) {
      popouts.add(win);
      win.on("closed", () => popouts.delete(win));
    }
    return true;
  });
}

function hardenSessions() {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(ALLOWED_PERMISSIONS.has(permission) && isAppUrl(details.requestingUrl)),
  );
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => ALLOWED_PERMISSIONS.has(permission) && isAppUrl(origin));
}

// ─── Pop-out panels (Professional mode on several monitors) and Broadcast mode's picture ─────────────────

/** `/pro-window?view=p2` → "p2" (a pane, or "panel"), `/broadcast?desk=…` → "picture", or null for any other address. @param {string} url */
function popoutKey(url) {
  if (!isAppUrl(url)) return null;
  try {
    const u = new URL(url);
    if (u.pathname === "/broadcast" && u.searchParams.has("desk")) return "picture";
    const view = u.searchParams.get("view") ?? "";
    return u.pathname === "/pro-window" && /^(p[1-9]|panel)$/.test(view) ? view : null;
  } catch {
    return null;
  }
}

/**
 * Where a pop-out opens, and whether its page rather than its frame gets that
 * size (`inner`): where it was last time; the first time, filling a monitor
 * other than the workspace's (the point of popping it out), or beside it when
 * there's only one. Broadcast mode's picture has a place for each of its two
 * shapes, and fills nothing.
 * @param {string} key @param {boolean} tall
 */
function popoutPlacement(key, tall) {
  const picture = key === "picture";
  const file = path.join(app.getPath("userData"), `popout-${picture ? (tall ? "picture-tall" : "picture-wide") : key}.json`);
  const last = loadWindowState(file);
  const saved = picture ? savedPicture(last, tall) : last.bounds.x === undefined ? null : last;
  if (saved) return { file, ...saved, inner: false };
  const home = mainWindow && !mainWindow.isDestroyed() ? screen.getDisplayMatching(mainWindow.getBounds()) : screen.getPrimaryDisplay();
  const other = screen.getAllDisplays().find((d) => d.id !== home.id);
  const area = (other ?? home).workArea;
  if (picture) return { file, bounds: newPictureBounds(tall, area), maximized: false, inner: true };
  const width = Math.min(1100, area.width);
  const height = Math.min(820, area.height);
  const bounds = { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
  return { file, bounds, maximized: Boolean(other), inner: false };
}

app.on("web-contents-created", (_e, contents) => {
  // Another site's page, and the bar above it: outside.mjs says where those may go.
  if (isOutside(contents)) return;
  // Links to other sites open in the default browser; the window only ever shows the app.
  contents.setWindowOpenHandler(({ url, features }) => {
    const key = popoutKey(url);
    if (key) {
      const { bounds, inner } = popoutPlacement(key, isTall(features));
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          ...bounds,
          useContentSize: inner,
          minWidth: 320,
          minHeight: 240,
          backgroundColor: "#0e0f11", // no frame in a pop-out: the dark page (--color-page in globals.css)
          title: "Storm Central",
          autoHideMenuBar: true,
          icon: appIcon(),
          // Like the main window, without the desktop bridge (a pop-out has no use for it).
          webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
        },
      };
    }
    if (isAppUrl(url)) void contents.loadURL(url);
    else openExternal(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (win, { url, options }) => {
    const key = popoutKey(url);
    if (!key) return;
    const { file, maximized } = popoutPlacement(key, Number(options.height) > Number(options.width));
    if (maximized) win.maximize();
    trackWindowState(win, file);
    const group = key === "picture" ? pictures : popouts;
    group.add(win);
    win.on("closed", () => group.delete(win));
    log(`pop-out opened: ${key}`);
  });
  contents.on("will-navigate", (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  // A page that wants to stay gets no question of its own here, the window would just not close: preventDefault lets it go.
  // The picture on air wants to (leave-guard.ts), so that one is asked for.
  contents.on("will-prevent-unload", (event) => {
    const win = BrowserWindow.fromWebContents(contents);
    if (isQuitting || !win || !pictures.has(win)) return event.preventDefault();
    const answer = dialog.showMessageBoxSync(win, {
      type: "warning",
      buttons: ["Stay on air", "Close the picture"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      message: "This picture is on air",
      detail: "Your streaming program has nothing to show without it.",
    });
    if (answer === 1) event.preventDefault();
  });
});

function showAbout() {
  // The Mac app menu works with the window closed (hidden), where a sheet on it would never be seen.
  const win = IS_MAC && !mainWindow?.isVisible() ? null : mainWindow;
  const opts = /** @type {import("electron").MessageBoxOptions} */ ({
    type: "info",
    message: `Storm Central ${app.getVersion()}`,
    detail: `Open-data weather, NEXRAD radar and a community spotter network.\n\nElectron ${process.versions.electron}, ${REMOTE_URL ? `server: ${REMOTE_URL}` : "local server"}\nData folder: ${app.getPath("userData")}`,
  });
  void (win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts));
}

/** The macOS menu bar: the app menu (About, updates, Hide, Quit), File, Edit so copy and paste work, View, Window and Help. */
function buildMacMenu() {
  return Menu.buildFromTemplate([
    {
      label: "Storm Central",
      submenu: [
        { label: "About Storm Central", click: showAbout },
        { label: "Check for Updates…", click: () => checkForUpdatesFromMenu() },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide", label: "Hide Storm Central" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit", label: "Quit Storm Central" },
      ],
    },
    // ⌘W closes the window; the app keeps running in the Dock (and keeps watching when "keep running" is on).
    { label: "File", submenu: [{ role: "close" }] },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    // Minimize, Zoom, Bring All to Front and the list of windows (pop-out panels too).
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Release Notes", click: () => openExternal(`https://github.com/${REPO}/releases`) },
        { label: "Open Logs Folder", click: () => void shell.openPath(app.getPath("logs")) },
      ],
    },
  ]);
}

function buildMenu() {
  if (IS_MAC) return buildMacMenu();
  return Menu.buildFromTemplate([
    { label: "&File", submenu: [{ role: "quit" }] },
    {
      label: "&Edit",
      submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }],
    },
    {
      label: "&View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "&Help",
      submenu: [
        { label: "Check for updates…", click: () => checkForUpdatesFromMenu() },
        { label: "Release notes", click: () => openExternal(`https://github.com/${REPO}/releases`) },
        { label: "Open logs folder", click: () => void shell.openPath(app.getPath("logs")) },
        { type: "separator" },
        { label: "About Storm Central", click: showAbout },
      ],
    },
  ]);
}

/** @param {number} code */
function onServerCrash(code) {
  log(`server crashed (code ${code})`);
  const opts = /** @type {import("electron").MessageBoxOptions} */ ({
    type: "error",
    buttons: ["Restart Storm Central", "Quit"],
    defaultId: 0,
    message: "Storm Central stopped unexpectedly",
    detail: `The local server exited (code ${code}). Details are in ${app.getPath("logs")}.`,
  });
  // A dialog parented to a window hidden in the tray could go unseen.
  const ask = mainWindow?.isVisible() ? dialog.showMessageBox(mainWindow, opts) : dialog.showMessageBox(opts);
  void ask.then(({ response }) => {
    // The user asked for it, so come back with a window even after a hidden sign-in launch.
    if (response === 0) app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--hidden") });
    app.exit(0);
  });
}

// ─── Lifecycle ──────────────────────────────────────────────────────────────

async function start() {
  log(`Storm Central ${app.getVersion()} starting (${REMOTE_URL ? `remote ${REMOTE_URL}` : "local server"})`);
  hardenSessions();
  registerIpc();
  Menu.setApplicationMenu(buildMenu());
  // macOS login items get no arguments (--hidden is for Windows); macOS says whether it opened the app at login instead.
  const startHidden = (START_HIDDEN || (IS_MAC && app.getLoginItemSettings().wasOpenedAtLogin)) && !openedFromLink;
  mainWindow = openMainWindow({ hidden: startHidden });
  try {
    tray = createTray({ onOpen: showWindow, onCheckForUpdates: checkForUpdatesFromMenu, onQuit: () => app.quit(), log });
  } catch (err) {
    // No tray (some Linux desktops): closing quits, and a hidden start would leave no way back in.
    log(`tray unavailable: ${err instanceof Error ? err.message : err}`);
    if (startHidden && !IS_MAC) mainWindow.show();
  }
  started = true;

  let url = REMOTE_URL;
  if (!url) {
    try {
      url = await startLocalServer({ log, onCrash: onServerCrash });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log(`startup failed: ${message}`);
      dialog.showErrorBox("Storm Central couldn't start", `${message}\n\nDetails are in ${app.getPath("logs")}.`);
      app.exit(1);
      return;
    }
  }
  appOrigin = new URL(url).origin;
  appUrl = url;
  if (mainWindow) loadApp(mainWindow, url);
  initAutoUpdates({ log, repo: REPO });
}

// The Microsoft Store (MSIX) package already has an identity Windows ties its
// notifications to; overriding it there can stop warning toasts from showing.
if (process.platform === "win32" && !process.windowsStore) app.setAppUserModelId(APP_ID);
// stormcentral:// opens the app (the installer registers it too; this covers portable runs).
if (app.isPackaged) app.setAsDefaultProtocolClient("stormcentral");
// Let Chromium fall back to software WebGL when the GPU is missing or blocklisted
// (VMs, remote desktop), so the radar map still renders. Chrome gates this for the
// open web; it's fine here because the app's windows only show its own UI, and the
// one for outside pages has no WebGL (outside.mjs).
app.commandLine.appendSwitch("enable-unsafe-swiftshader");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Launching again (Start menu, desktop shortcut) brings back a window hidden in the tray.
  app.on("second-instance", (_e, argv) => {
    if (started && !argv.includes("--hidden")) showWindow();
  });
  // Every quit path ends here first (tray, File → Quit, electron-updater's quitAndInstall), so closing isn't turned into hiding.
  app.on("before-quit", (event) => {
    if (!isQuitting && staysOnAir()) event.preventDefault();
    else isQuitting = true;
  });
  nativeUpdater.on("before-quit-for-update", () => (isQuitting = true));
  app.on("window-all-closed", () => {
    // macOS apps stay open in the Dock with no windows; the Dock icon opens a new one (activate).
    if (IS_MAC && !isQuitting) return;
    // A window hidden to the tray isn't closed, so this only runs once it's really gone.
    if (isQuitting || !keepsRunningInTray()) app.quit();
  });
  if (IS_MAC) {
    // Clicking the Dock icon, or opening the app again from Finder or Launchpad, brings the window back.
    app.on("activate", () => {
      if (started) showWindow();
    });
    // stormcentral:// links reach a Mac app here (from Launch Services), not as a second instance.
    app.on("open-url", (event) => {
      event.preventDefault();
      if (started) showWindow();
      else openedFromLink = true;
    });
  }
  app.on("will-quit", () => tray?.destroy());
  void app.whenReady().then(start);
}
