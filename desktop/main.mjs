// @ts-check
/**
 * Storm Central for Windows, macOS and Linux. An Electron window around the app's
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
 * Linux: linux.mjs (which desktops have a tray, opening at login).
 * On macOS the app also behaves as Mac apps do: the app menu, staying in the
 * Dock with no window, and the Dock icon bringing the window back.
 */
import { app, autoUpdater as nativeUpdater, BrowserWindow, dialog, ipcMain, Menu, Notification, screen, session, shell } from "electron";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appImage, followProgram, opensAtLogin, setOpensAtLogin, trayHost, trayHostSoon } from "./linux.mjs";
import { createLog } from "./log.mjs";
import { isOutside, openOutsidePage } from "./outside.mjs";
import { parseOutsideRequest } from "./outside-url.mjs";
import { isTall, newPictureBounds, savedPicture } from "./picture.mjs";
import { startLocalServer } from "./server.mjs";
import { FRAME, offlinePage, SPLASH } from "./start-pages.mjs";
import { isBlocked, SETTING } from "./blocked.mjs";
import { box, holdBy, isAsking, look, warned } from "./holder.mjs";
import { createLeaving } from "./leaving.mjs";
import { createNotes, isTag, parseNote } from "./notes.mjs";
import { createRest, OURS_IS_THERE, seenScript } from "./rest.mjs";
import { openSettings, parseSettingsPatch, publicSettings } from "./settings.mjs";
import { appIcon, createTray, parseTrayStatus, windowIcon } from "./tray.mjs";
import { checkForUpdatesFromMenu, checkForUpdatesFromPage, initAutoUpdates, installsOnQuit, installUpdateFromPage } from "./updater.mjs";
import { closesForUpdate, startsLater } from "./updating.mjs";
import { askWhere } from "./where.mjs";
import { loadWindowState, trackWindowState } from "./window-state.mjs";

const require = createRequire(import.meta.url);
/** @type {{ stormcentral?: { remoteUrl?: string | null, repo?: string } }} */
const meta = require("./package.json");

const APP_ID = "io.github.kingcreeper531.stormcentral";
const IS_MAC = process.platform === "darwin";
const IS_LINUX = process.platform === "linux";
const REPO = meta.stormcentral?.repo || "KingCreeper531/StormCentral";
const REMOTE_URL = httpsUrl(meta.stormcentral?.remoteUrl);
/** Permissions the UI may use: "Use my location", copying share links, map fullscreen, warning notifications. */
const ALLOWED_PERMISSIONS = new Set(["geolocation", "clipboard-sanitized-write", "fullscreen", "notifications"]);
const PRELOAD = fileURLToPath(new URL("./preload.cjs", import.meta.url));
const AGAIN_MS = 30_000;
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
  kept: "stormcentral:kept",
  notify: "stormcentral:notify",
  showing: "stormcentral:showing",
  closeNote: "stormcentral:close-note",
  notificationSetting: "stormcentral:notification-setting",
};

const log = createLog(path.join(app.getPath("logs"), "main.log"));
const settings = openSettings(path.join(app.getPath("userData"), "settings.json"), { log });
/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {ReturnType<typeof createTray> | null} */
let tray = null;
/** Set once a real quit starts: tray Quit, File → Quit, an update install, sign-out. */
const leaving = createLeaving();
/** Linux: this desktop shows tray icons. Asked again whenever the window comes to the front, so a change counts before it's closed. */
let trayShown = !IS_LINUX;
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

const notes = createNotes({ open: () => showWindow(), told: warned, refused: () => void lookIfBlocked(), log });
/** Puts the page away while the window is hidden in the tray, and watches meanwhile. */
const rest = createRest({
  window: () => mainWindow,
  // Without a window an app that doesn't stay in the tray ends.
  mayGo: () => !leaving.is() && keepsRunningInTray() && popouts.size === 0 && pictures.size === 0 && !isAsking(),
  origin: () => appOrigin,
  putAway() {
    if (!mainWindow) return;
    const url = mainWindow.webContents.getURL();
    if (isAppUrl(url)) lastUrl = url;
    mainWindow.destroy();
  },
  on: () => settings.get().putAway,
  bringBack: () => openAgain({ hidden: true }),
  notes,
  where: () => askWhere(log),
  flush: () => session.defaultSession.flushStorageData(),
  tray: (status) => tray?.setStatus(status),
  log,
  file: path.join(app.getPath("userData"), "told.json"),
  // For the measurements and tests.
  after: Number(process.env.STORMCENTRAL_REST_AFTER_MS) || undefined,
  whereAfter: Number(process.env.STORMCENTRAL_WHERE_AFTER_MS) || undefined,
});
/** Windows is set to block the app's notifications: said in the tray's menu and in Settings → Alerts, never in a box. */
async function lookIfBlocked() {
  if (process.platform !== "win32") return false;
  const is = await isBlocked({ id: APP_ID, store: !!process.windowsStore });
  tray?.setBlocked(is);
  return is;
}
const openNotificationSetting = () => void shell.openExternal(SETTING);

/** Where the page was when it was put away. */
let lastUrl = "";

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
    // Windows and macOS take it from the program. An AppImage has nobody else to say it.
    ...(IS_LINUX && { icon: windowIcon() }),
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
    if (leaving.is()) return;
    if (!keepsRunningInTray()) {
      if (asksOnAir(() => !win.isDestroyed() && win.close())) event.preventDefault();
      return;
    }
    event.preventDefault();
    win.hide();
    showTrayHintOnce();
  });
  // A box may be waiting for it.
  for (const seen of /** @type {any[]} */ (["show", "restore"])) win.on(seen, look);
  // Pop-out panels follow the workspace that drives them: hidden with it, back with it, gone with it. The picture on air doesn't.
  win.on("hide", () => popouts.forEach((w) => !w.isDestroyed() && w.hide()));
  win.on("show", () => popouts.forEach((w) => !w.isDestroyed() && w.showInactive()));
  // Its page rests while nobody can see it, but for the checks.
  const tellSeen = () => {
    if (win.isDestroyed() || !isAppUrl(win.webContents.getURL())) return;
    win.webContents.executeJavaScript(seenScript(win.isVisible() && !win.isMinimized())).catch(() => {});
  };
  for (const e of /** @type {const} */ (["minimize", "restore", "hide", "show"])) win.on(/** @type {any} */ (e), tellSeen);
  win.webContents.on("did-finish-load", tellSeen);
  win.webContents.on("did-finish-load", () => {
    if (!isAppUrl(win.webContents.getURL())) return;
    win.webContents.executeJavaScript(OURS_IS_THERE).then((is) => is === false && !win.isDestroyed() && rest.notOurs(), () => {});
  });
  win.on("hide", () => rest.hidden());
  win.on("show", () => rest.shown());
  win.on("closed", () => popouts.forEach((w) => !w.isDestroyed() && w.close()));
  if (IS_LINUX) win.on("focus", () => void trayHost().then((is) => (trayShown = is)));
  // Windows sign-out or shutdown: let the window close, or it would hold up the session ending.
  win.on("query-session-end", () => leaving.perhaps());
  win.on("session-end", () => leaving.now());
  win.webContents.on("did-fail-load", (_e, code, description, url, isMainFrame) => {
    // -3 is ERR_ABORTED: a navigation replaced by another, not a failure.
    if (isMainFrame && code !== -3 && isAppUrl(url)) {
      void win.loadURL(offlinePage(url, description, app.getPreferredSystemLanguages()[0]));
      tryAgain(win, url);
    }
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    log(`renderer gone: ${details.reason}`);
    if (details.reason !== "clean-exit" && !win.isDestroyed()) win.webContents.reload();
  });
  void win.loadURL(SPLASH);
  return win;
}

/** Out of sight nobody presses "Try again", and without its page an app that doesn't watch yet never would. @param {BrowserWindow} win @param {string} url */
function tryAgain(win, url) {
  setTimeout(() => {
    if (win.isDestroyed() || isAppUrl(win.webContents.getURL())) return;
    if (win.isVisible()) tryAgain(win, url);
    else loadApp(win, url);
  }, AGAIN_MS);
}

/** Shows and focuses the window, recreating it if it was ever really closed. */
function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    openAgain({ hidden: false });
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/** The page's address (use-url-sync) but for its place: that is in its settings. @param {string} url */
function withoutPlace(url) {
  if (!url) return url;
  const u = new URL(url);
  for (const k of ["lat", "lon", "name"]) u.searchParams.delete(k);
  return u.href;
}

/** A new window with the page where it was. @param {{ hidden: boolean }} opts */
function openAgain(opts) {
  mainWindow = openMainWindow(opts);
  if (appUrl) loadApp(mainWindow, (rest.moved() ? withoutPlace(lastUrl) : lastUrl) || appUrl);
  if (opts.hidden) rest.hidden();
  else rest.shown();
}

/** @param {{ hidden: boolean }} opts */
function openMainWindow(opts) {
  const win = createWindow(opts);
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
    // macOS keeps running without a window, but nothing updates the menu bar icon then; don't leave a stale temperature.
    if (IS_MAC && !leaving.is() && !rest.isResting()) tray?.setStatus({ text: "", tooltip: "" });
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
  return ((tray !== null && trayShown) || IS_MAC) && settings.get().closeToTray;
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

let afterAir = () => {};
/**
 * True when someone is on air: the picture would go with the app, and viewers see it. They're asked, and `then` is done once
 * they've ended the broadcast: what was asked for last (Quit, while the box about a restart is up).
 * @param {() => void} then
 */
function asksOnAir(then) {
  afterAir = then;
  const on = () => [...pictures].filter((w) => !w.isDestroyed());
  const [picture] = on();
  if (!picture) return false;
  const opts = /** @type {import("electron").MessageBoxOptions} */ ({
    type: "warning",
    buttons: ["Stay on air", "End the broadcast"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    message: "You're on air",
    detail: "Broadcast mode's picture closes with Storm Central. Your streaming program has nothing to show then.",
  });
  // The main window may be hidden, but the picture is there to be asked on.
  void box("on air", () => opts, { on: mainWindow?.isVisible() && !mainWindow.isMinimized() ? mainWindow : picture }).then((answer) => {
    if (answer !== 1) return;
    on().forEach((w) => w.destroy());
    afterAir();
  });
  return true;
}

/**
 * Packaged builds only: a dev build would register the bare Electron binary,
 * and a Store (MSIX) app can't add itself to startup.
 */
const loginItemSupported = () => app.isPackaged && !process.windowsStore && (process.platform === "win32" || process.platform === "darwin" || IS_LINUX);
/** Linux: what starts the app. The AppImage itself, not the folder it's unpacked in while it runs. */
const program = () => appImage() ?? process.execPath;

function currentSettings() {
  /** @type {import("./settings.mjs").PublicSettings & { launchAtLoginSupported?: boolean, closeToTraySupported?: boolean }} */
  const s = { ...publicSettings(settings.get()), launchAtLoginSupported: loginItemSupported() || !app.isPackaged, closeToTraySupported: trayShown };
  // The system owns the truth: the user may have removed the entry in Task Manager or Settings.
  if (loginItemSupported()) s.launchAtLogin = IS_LINUX ? opensAtLogin() : app.getLoginItemSettings(LOGIN_ITEM).openAtLogin;
  return s;
}

/** @param {Partial<import("./settings.mjs").PublicSettings>} patch */
function applySettings(patch) {
  if (patch.launchAtLogin !== undefined) {
    if (loginItemSupported() && IS_LINUX) setOpensAtLogin(patch.launchAtLogin, program());
    else if (loginItemSupported()) {
      app.setLoginItemSettings({ openAtLogin: patch.launchAtLogin, ...LOGIN_ITEM });
      // macOS may hold a new login item until it's approved in System Settings → General → Login Items.
      if (IS_MAC) log(`settings: login item ${app.getLoginItemSettings().status}`);
    } else log("settings: launch at sign-in only applies to installed builds");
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

/** With what only Windows knows, and the page can't find out. */
const withBlocked = async () => ({ ...currentSettings(), ...(process.platform === "win32" && { notificationsBlocked: await lookIfBlocked() }) });

function registerIpc() {
  ipcMain.on(IPC.trayStatus, (event, payload) => {
    if (!fromApp(event)) return;
    const status = parseTrayStatus(payload);
    if (status) tray?.setStatus(status);
    else log("ipc: ignored an invalid tray status");
  });
  // Before the page reads its storage: what was told while it was put away.
  ipcMain.on(IPC.kept, (event) => {
    if (!fromApp(event)) return void (event.returnValue = null);
    lastUrl = "";
    // The page waits for this.
    rest.take().then((kept) => (event.returnValue = kept), (err) => (log(`rest: ${err}`), (event.returnValue = {})));
  });
  ipcMain.handle(IPC.notify, (event, payload) => {
    const note = fromApp(event) && parseNote(payload);
    if (!note) throw new Error("Not allowed");
    return rest.tell(note);
  });
  ipcMain.handle(IPC.showing, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    return notes.list();
  });
  ipcMain.on(IPC.closeNote, (event, tag) => {
    if (fromApp(event) && isTag(tag)) notes.close(tag);
  });
  ipcMain.on(IPC.showWindow, (event) => {
    if (fromApp(event)) showWindow();
  });
  ipcMain.handle(IPC.getSettings, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    return withBlocked();
  });
  ipcMain.handle(IPC.setSettings, (event, payload) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    const patch = parseSettingsPatch(payload);
    if (!patch) throw new Error("Invalid settings");
    applySettings(patch);
    return withBlocked();
  });
  ipcMain.on(IPC.notificationSetting, (event) => {
    if (fromApp(event) && process.platform === "win32") openNotificationSetting();
  });
  ipcMain.handle(IPC.checkUpdates, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    return checkForUpdatesFromPage();
  });
  ipcMain.handle(IPC.installUpdate, (event) => {
    if (!fromApp(event)) throw new Error("Not allowed");
    if (asksOnAir(() => void installUpdateFromPage())) return false;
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

/** Pictures that are to close (one that's on air is asked for on reloading too), and those that may. @type {WeakSet<BrowserWindow>} */
const closing = new WeakSet(), mayGo = new WeakSet();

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
    if (key === "picture") win.on("close", () => closing.add(win));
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
    if (leaving.is() || !win || !pictures.has(win) || mayGo.delete(win)) return event.preventDefault();
    const closes = closing.delete(win);
    // It stays, and goes when they say so.
    void box(`picture ${win.id}`, () => ({
      type: "warning",
      buttons: ["Stay on air", "Close the picture"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      message: "This picture is on air",
      detail: "Your streaming program has nothing to show without it.",
    }), { on: win }).then((answer) => {
      if (answer !== 1 || win.isDestroyed()) return;
      mayGo.add(win);
      if (closes) return win.close();
      contents.once("did-navigate", () => mayGo.delete(win));
      contents.reload();
    });
  });
});

function showAbout() {
  // The Mac app menu works with the window closed.
  showWindow();
  const opts = /** @type {import("electron").MessageBoxOptions} */ ({
    type: "info",
    message: `Storm Central ${app.getVersion()}`,
    detail: `Open-data weather, NEXRAD radar and a community spotter network.\n\nElectron ${process.versions.electron}, ${REMOTE_URL ? `server: ${REMOTE_URL}` : "local server"}\nData folder: ${app.getPath("userData")}`,
  });
  void box("about", () => opts);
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
    cancelId: 1,
    message: "Storm Central stopped unexpectedly",
    detail: `The local server exited (code ${code}). Details are in ${app.getPath("logs")}.`,
  });
  showWindow();
  void box("the crash", () => opts).then((response) => {
    // The user asked for it, so come back with a window even after a hidden sign-in launch.
    if (response === 0) app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--hidden") });
    app.exit(0);
  });
}

/** Linux: whether this desktop shows the icon. At login its own parts may come after this app, and without a tray the window can't stay hidden. @param {boolean} startHidden */
async function lookForTray(startHidden) {
  trayShown = tray !== null && (await (startHidden ? trayHostSoon() : trayHost()));
  log(`tray: ${trayShown ? "shown by this desktop" : "this desktop shows none"}`);
  if (startHidden && !trayShown && mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
}

// ─── Lifecycle ──────────────────────────────────────────────────────────────

async function start() {
  log(`Storm Central ${app.getVersion()} starting (${REMOTE_URL ? `remote ${REMOTE_URL}` : "local server"})`);
  hardenSessions();
  registerIpc();
  holdBy(() => mainWindow);
  Menu.setApplicationMenu(buildMenu());
  // macOS login items get no arguments (--hidden is for Windows); macOS says whether it opened the app at login instead.
  const startHidden = (START_HIDDEN || (IS_MAC && app.getLoginItemSettings().wasOpenedAtLogin)) && !openedFromLink;
  mainWindow = openMainWindow({ hidden: startHidden });
  try {
    tray = createTray({ onOpen: showWindow, onCheckForUpdates: checkForUpdatesFromMenu, onNotifications: openNotificationSetting, onQuit: () => app.quit(), log });
  } catch (err) {
    // No tray (some Linux desktops): closing quits, and a hidden start would leave no way back in.
    log(`tray unavailable: ${err instanceof Error ? err.message : err}`);
    if (startHidden && !IS_MAC) mainWindow.show();
  }
  if (IS_LINUX) {
    void lookForTray(startHidden);
    try {
      if (loginItemSupported() && followProgram(program())) log("settings: opening at login follows the app's new place");
    } catch (err) {
      log(`settings: opening at login couldn't be corrected: ${err instanceof Error ? err.message : err}`);
    }
  }
  started = true;
  // Electron would say so in a box that stops the app, the look for warnings too, until somebody answers. From here on it's in the log.
  process.on("uncaughtException", (err) => log(`error: ${err?.stack ?? err}`));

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
  if (startHidden) rest.hidden();
  // Somebody may change it any time, and Windows doesn't say so.
  void lookIfBlocked();
  setInterval(() => void lookIfBlocked(), 10 * 60_000);
  initAutoUpdates({ log, repo: REPO, open: showWindow, news: (is) => tray?.setNews(is), restart: (go) => void (asksOnAir(go) || go()) });
}

// The Microsoft Store (MSIX) package already has an identity Windows ties its
// notifications to; overriding it there can stop warning toasts from showing.
if (process.platform === "win32" && !process.windowsStore) app.setAppUserModelId(APP_ID);
// stormcentral:// opens the app (the installer registers it too; this covers portable runs).
// On Linux the .deb brings that along, and an AppImage has no entry the system knows of.
if (app.isPackaged && !IS_LINUX) app.setAsDefaultProtocolClient("stormcentral");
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
    if (!leaving.is() && asksOnAir(() => app.quit())) event.preventDefault();
    else leaving.now();
  });
  nativeUpdater.on("before-quit-for-update", () => leaving.now());
  app.on("window-all-closed", () => {
    // macOS apps stay open in the Dock with no windows; the Dock icon opens a new one (activate).
    if (IS_MAC && !leaving.is()) return;
    // A window hidden to the tray isn't closed, so this only runs once it's really gone.
    if (leaving.is() || !keepsRunningInTray()) app.quit();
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
  app.on("will-quit", () => {
    tray?.destroy();
    const next = process.platform === "win32" && !process.windowsStore && installsOnQuit();
    if (next) closesForUpdate(app.getPath("userData"), next);
  });
  void app.whenReady().then(() => {
    if (process.platform !== "win32" || !startsLater(app.getPath("userData"), app.getVersion(), process.argv)) return start();
    log("updating: the installer is at work and starts the app when it's done");
    const es = /^es\b/i.test(app.getPreferredSystemLanguages()[0] ?? "");
    if (Notification.isSupported() && !START_HIDDEN) new Notification({ title: "Storm Central", body: es ? "Se está actualizando. Se abrirá en un momento." : "Updating, one moment. It opens by itself.", icon: appIcon(), silent: true }).show();
    // Soon: until it's gone the installer can't replace its files.
    setTimeout(() => app.exit(0), 1_000);
  });
}
