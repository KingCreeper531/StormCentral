// @ts-check
/**
 * The window that shows another site's page, so that a news outlet's story opens inside the app: the page, and above
 * it a bar with its address, a way back, and a button for the person's own browser.
 *
 * The page gets nothing of the app: no preload and no bridge, its own session (cookies are gone when the app quits),
 * no permissions, no downloads, https only, and no way to this computer or the home network, where the app's own
 * server answers. The bar is a page of ours without scripts; its buttons are links that are caught here.
 */
import { app, BrowserWindow, screen, session, shell, WebContentsView } from "electron";
import { addressParts, barColors, outsideUrl, screenRequest } from "./outside-url.mjs";
import { appIcon } from "./tray.mjs";

/** Without "persist:", so it lives in memory only. */
const PARTITION = "outside";
const BAR_HEIGHT = 52;
/** Where the bar's links lead: nowhere. */
const ACTION = "https://bar.invalid/";

const WORDS = {
  en: { back: "Back", close: "Close", browser: "Open in your browser", opening: "Opening the page…", failed: "This page couldn't be opened. Check your internet connection, or open it in your browser.", again: "Try again" },
  es: { back: "Atrás", close: "Cerrar", browser: "Abrir en tu navegador", opening: "Abriendo la página…", failed: "No se pudo abrir esta página. Revisa tu conexión a internet o ábrela en tu navegador.", again: "Reintentar" },
};

/** Whether these contents belong to the window for outside pages, which has rules of its own (main.mjs keeps its hands off). @param {Electron.WebContents} contents */
export const isOutside = (contents) => contents.session === session.fromPartition(PARTITION);

let ready = false;
function outsideSession() {
  const ses = session.fromPartition(PARTITION);
  if (ready) return ses;
  ready = true;
  // A plain browser: sites needn't know which app this is, and some turn unknown ones away.
  ses.setUserAgent(ses.getUserAgent().replace(/ (?!Chrome|Safari|AppleWebKit|Mozilla)[\w.-]+\/[\w.-]+(?= |$)/g, ""));
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.webRequest.onBeforeRequest((details, callback) => callback(screenRequest(details.url, details.resourceType)));
  ses.on("will-download", (event) => event.preventDefault());
  // Never offers one of this computer's certificates to a site.
  app.on("select-client-certificate", (event, contents, _url, _list, callback) => {
    if (!contents || !isOutside(contents)) return;
    event.preventDefault();
    callback();
  });
  return ses;
}

const icon = (/** @type {string} */ d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** @param {import("./outside-url.mjs").OutsideRequest} request */
function barPage({ bar, lang }) {
  const w = WORDS[lang];
  const c = barColors(bar);
  const button = (/** @type {string} */ id, /** @type {string} */ label, /** @type {string} */ d) => `<a id="${id}" class="b" href="${ACTION}${id}" title="${label}" aria-label="${label}">${icon(d)}</a>`;
  return (
    "data:text/html;charset=utf-8," +
    encodeURIComponent(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>*{box-sizing:border-box}html,body{height:100%;margin:0;background:${c.back};color:${c.ink};font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none}
nav{display:flex;align-items:center;gap:4px;height:${BAR_HEIGHT}px;padding:0 6px}
a{color:inherit;text-decoration:none;outline-offset:-2px}a:focus-visible{outline:2px solid ${c.ink}}
.b{display:grid;place-items:center;width:44px;height:44px;border-radius:8px}.b:hover,.t:hover{background:${c.hover}}.b.off{opacity:.35;pointer-events:none}
p{margin:0}#address{flex:1;min-width:0;padding:0 8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:${c.muted};user-select:text}#host{color:${c.ink};font-weight:600}
main{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;height:calc(100% - ${BAR_HEIGHT}px);padding:0 24px;text-align:center}main p{max-width:420px}
.t{display:none;padding:11px 18px;border:1px solid ${c.muted};border-radius:8px}.failed .t{display:block}</style></head>
<body><nav>${button("back", w.back, '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>')}<p id="address"><span id="host"></span><span id="rest"></span></p>${button("browser", w.browser, '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>')}${button("close", w.close, '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>')}</nav>
<main role="status"><p id="status">${w.opening}</p><a class="t" href="${ACTION}again">${w.again}</a></main></body></html>`)
  );
}

/** @type {{ win: BrowserWindow, open: (request: import("./outside-url.mjs").OutsideRequest) => void } | null} */
let current = null;

/** Opens a page, in the window that's already there when there is one. @param {import("./outside-url.mjs").OutsideRequest} request @param {{ home: BrowserWindow | null, log: (line: string) => void }} opts */
export function openOutsidePage(request, { home, log }) {
  if (!current || current.win.isDestroyed()) current = createOutsideWindow(home, log);
  current.open(request);
  current.win.show();
  current.win.focus();
  return current.win;
}

/** @param {BrowserWindow | null} home @param {(line: string) => void} log */
function createOutsideWindow(home, log) {
  const area = (home && !home.isDestroyed() ? screen.getDisplayMatching(home.getBounds()) : screen.getPrimaryDisplay()).workArea;
  const [width, height] = [Math.min(1100, area.width), Math.min(860, area.height)];
  const ses = outsideSession();
  const win = new BrowserWindow({
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
    minWidth: 360,
    minHeight: 320,
    show: false,
    title: "Storm Central",
    icon: appIcon(),
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  // Its keys are below; the app's menu would act on the app's own pages.
  if (process.platform !== "darwin") win.removeMenu();
  // No webgl: the app turns on software drawing for its own map (main.mjs), which isn't meant for other people's pages.
  const view = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, webgl: false, disableDialogs: true, navigateOnDragDrop: false, autoplayPolicy: "document-user-activation-required" } });
  const [bar, page] = [win.webContents, view.webContents];
  view.setVisible(false);
  win.contentView.addChildView(view);
  const fit = () => {
    const [w = 0, h = 0] = win.getContentSize();
    view.setBounds({ x: 0, y: BAR_HEIGHT, width: w, height: Math.max(0, h - BAR_HEIGHT) });
  };
  fit();
  win.on("resize", fit);

  let request = /** @type {import("./outside-url.mjs").OutsideRequest} */ ({ url: "", bar: null, lang: "en" });
  let failed = false;
  /** The page on screen, or the one that was asked for while there's none yet. */
  const address = () => (failed ? request.url : page.getURL() || request.url);
  const show = () => {
    if (win.isDestroyed() || page.isDestroyed() || !address()) return;
    const w = WORDS[request.lang];
    const state = { ...addressParts(address()), back: page.navigationHistory.canGoBack(), failed, status: failed ? w.failed : w.opening };
    win.setTitle(`${state.host} - Storm Central`);
    // Only data goes in, as text: an address can't become part of the bar.
    bar
      .executeJavaScript(
        `(s=>{const $=i=>document.getElementById(i);if(!$("host"))return;$("host").textContent=s.host;$("rest").textContent=s.rest;$("status").textContent=s.status;$("back").classList.toggle("off",!s.back);$("back").setAttribute("aria-disabled",String(!s.back));document.body.classList.toggle("failed",s.failed)})(${JSON.stringify(state)})`,
      )
      .catch(() => {});
  };
  const load = (/** @type {string} */ url) => {
    request = { ...request, url };
    failed = false;
    show();
    // What goes wrong is told by did-fail-load.
    page.loadURL(url).catch(() => {});
  };
  const back = () => {
    if (page.navigationHistory.canGoBack()) page.navigationHistory.goBack();
  };

  // ─── The bar ───
  win.on("page-title-updated", (event) => event.preventDefault());
  bar.setWindowOpenHandler(() => ({ action: "deny" }));
  bar.on("did-finish-load", show);
  bar.on("will-navigate", (event, url) => {
    event.preventDefault();
    if (url === `${ACTION}back`) back();
    else if (url === `${ACTION}close`) win.close();
    else if (url === `${ACTION}again`) load(request.url);
    else if (url === `${ACTION}browser`) {
      const href = outsideUrl(address());
      if (href) void shell.openExternal(href);
    }
  });

  // ─── The page ───
  page.setWebRTCIPHandlingPolicy("default_public_interface_only");
  // A link that wants a new tab opens here. Pop-up windows don't.
  page.setWindowOpenHandler(({ url, disposition }) => {
    const href = outsideUrl(url);
    if (href && disposition !== "new-window") load(href);
    return { action: "deny" };
  });
  const guard = (/** @type {{ url: string, isMainFrame: boolean, preventDefault: () => void }} */ event) => {
    // Also mailto:, app links and the like: they would leave the window.
    if (event.isMainFrame ? !outsideUrl(event.url) : !/^(https|about|blob|data):/.test(event.url)) event.preventDefault();
  };
  page.on("will-frame-navigate", guard);
  page.on("will-redirect", guard);
  page.on("will-attach-webview", (event) => event.preventDefault());
  // "Leave this page?" would keep the window open.
  page.on("will-prevent-unload", (event) => event.preventDefault());
  page.on("select-bluetooth-device", (event, _devices, callback) => {
    event.preventDefault();
    callback("");
  });
  page.on("did-navigate", () => {
    failed = false;
    view.setVisible(true);
    show();
  });
  page.on("did-navigate-in-page", (_e, _url, isMainFrame) => isMainFrame && show());
  page.on("did-fail-load", (_e, code, description, url, isMainFrame) => {
    // -3 is ERR_ABORTED: a navigation replaced by another, not a failure.
    if (!isMainFrame || code === -3) return;
    log(`outside page failed: ${description}`);
    failed = true;
    request = { ...request, url: outsideUrl(url) ?? request.url };
    view.setVisible(false);
    show();
  });
  page.on("render-process-gone", (_e, { reason }) => {
    if (reason === "clean-exit" || win.isDestroyed()) return;
    failed = true;
    view.setVisible(false);
    show();
  });

  /** Browser keys, in the bar and in the page. F6 goes from one to the other. @param {Electron.WebContents} contents @param {Electron.WebContents} other */
  const keys = (contents, other) =>
    contents.on("before-input-event", (event, { type, key, alt, control, meta }) => {
      if (type !== "keyDown") return;
      const mod = process.platform === "darwin" ? meta : control;
      const act = (alt && key === "ArrowLeft") || (meta && key === "[") ? back : mod && key.toLowerCase() === "w" ? () => win.close() : key === "F6" ? () => other.focus() : mod && key.toLowerCase() === "r" ? () => page.reload() : null;
      if (!act) return;
      event.preventDefault();
      act();
    });
  keys(bar, page);
  keys(page, bar);

  // A view outlives its window unless it's closed.
  win.on("closed", () => {
    current = null;
    if (!page.isDestroyed()) page.close();
  });

  return {
    win,
    /** @param {import("./outside-url.mjs").OutsideRequest} next */
    open(next) {
      if (next.bar !== request.bar || next.lang !== request.lang || !bar.getURL()) void bar.loadURL(barPage(next)).catch(() => {});
      request = next;
      win.setBackgroundColor(barColors(next.bar).back);
      load(next.url);
    },
  };
}
