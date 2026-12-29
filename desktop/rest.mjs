// @ts-check
/**
 * The page put away while the window is closed to the tray. A page takes hundreds of megabytes, seen or not. What it does
 * meanwhile, looking for warnings and keeping the icon current, a script does here in the main process: the page's own
 * checks (src/native/desktop/watch.ts, built into watch.js by scripts/build-watcher.mjs), which get nothing but `host`.
 *
 * Only a page that left a note of what to watch is put away, and when anything about it fails the page comes back, hidden,
 * and watches as before. What was told meanwhile goes into its storage before it reads that (preload.cjs).
 */
import { net, Notification, powerMonitor } from "electron";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { appIcon, parseTrayStatus } from "./tray.mjs";

const SCRIPT = new URL("./watch.js", import.meta.url);
/** A window that's opened again soon needn't be loaded anew. */
const AFTER_MS = 60_000;
/** Longer than the checks wait for anybody. */
const PATIENCE_MS = 40_000;
const MOST_BYTES = 32 << 20;
/** The part of the page's storage that is about warnings. */
const OURS = "stormcentral:alerts:";
/**
 * Read, and in the same instant the page can't tell of anything any more: what it told is in the storage by then
 * (alerting/engine notes each at once), and what it would tell now is the watcher's to tell. So nothing is told twice or not at
 * all. STAYS gives it back.
 */
export const READ = `(() => { const all = JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith(${JSON.stringify(OURS)}))));
  const own=window.Notification;window.__stormStays=()=>{window.Notification=own;delete window.__stormStays};window.Notification=class{static permission="denied";static requestPermission(){return Promise.resolve("denied")}constructor(){throw new Error("the app tells now")}}; return all; })()`;
export const STAYS = "window.__stormStays?.()";

/**
 * A page in a window that's hidden or minimized isn't told so (backgroundThrottling: false keeps its clocks running), and would
 * draw its map for nobody. This tells it, as a browser does, and only one whose checks don't lean on being seen: those leave
 * the note that the watcher goes by. @param {boolean} seen
 */
export const seenScript = (seen) =>
  `(() => { if (localStorage.getItem("stormcentral:alerts:watching") == null || (Object.getOwnPropertyDescriptor(document, "hidden") === undefined) === ${seen}) return;
  ${seen ? "delete document.hidden; delete document.visibilityState;" : 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });'}
  document.dispatchEvent(new Event("visibilitychange")); })()`;

/**
 * @typedef {object} Around
 * @property {() => import("electron").BrowserWindow | null} window The main window.
 * @property {() => boolean} mayGo Nothing else needs its page (pop-outs, a picture on air).
 * @property {() => string} origin The app's own server.
 * @property {() => void} putAway Destroys the window.
 * @property {() => void} bringBack Loads the page again, out of sight.
 * @property {() => void} open Shows the window.
 * @property {(status: import("./tray.mjs").TrayStatus) => void} tray
 * @property {(line: string) => void} log
 * @property {() => void} [refused] The system won't show a notification.
 * @property {string} file Where what was told is kept until the page has it.
 * @property {() => boolean} [on] Switched off in settings.json ("putAway": false) the page stays, as before.
 * @property {number} [after]
 */

/** @param {Around} around */
export function createRest(around) {
  const { log, file } = around;
  /** @type {{ stop: () => void } | null} */
  let watching = null;
  /** It failed once: until the next start the page does it itself. */
  let failed = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let soon;
  /**
   * Those on the screen, by tag. Kept when the page is back: one that nobody holds can't be pressed any more, and the next
   * watcher takes them down or changes their words. @type {Map<string, { note: Notification, title: string, body: string, at: number }>}
   */
  const showing = new Map();
  /** For the page's storage. @type {Record<string, string | null>} */
  let kept = {};
  try {
    if (existsSync(file)) kept = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    log(`rest: what was told can't be read: ${err}`);
  }

  function broken(/** @type {unknown} */ why) {
    log(`rest: the page has to watch itself: ${why}`);
    failed = true;
    if (!watching) return;
    stop();
    around.bringBack();
  }
  function stop() {
    clearTimeout(soon);
    watching?.stop();
    watching = null;
  }

  async function rest() {
    const win = around.window();
    if (watching || failed || around.on?.() === false || !win || win.isDestroyed() || win.isVisible() || !around.mayGo() || !existsSync(SCRIPT)) return;
    const page = win.webContents;
    // Somebody listens to the weather radio, or it's the page for when there's no connection.
    if (page.isLoading() || page.isCurrentlyAudible() || !page.getURL().startsWith(`${around.origin()}/`)) return hidden();
    try {
      const saved = await page.executeJavaScript(READ);
      if (win.isDestroyed()) return;
      const next = win.isVisible() || typeof saved !== "string" ? null : watch(saved);
      if (!next) {
        await page.executeJavaScript(STAYS);
        return win.isVisible() ? undefined : log("rest: this page leaves no note of what to watch, so it stays");
      }
      watching = next;
      around.putAway();
      log("rest: the page is put away");
    } catch (err) {
      if (!win.isDestroyed()) page.executeJavaScript(STAYS).catch(() => {});
      broken(err);
    }
  }

  /** @param {string} saved */
  function watch(saved) {
    /** @type {Map<number, AbortController>} */
    const asked = new Map();
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    let over = false;
    const host = {
      ask(/** @type {number} */ id, /** @type {string} */ url, /** @type {string} */ headers) {
        const stop = new AbortController();
        asked.set(id, stop);
        const late = setTimeout(() => stop.abort(), PATIENCE_MS);
        void ask(url, headers, stop.signal).then(
          (/** @type {[number, string, string]} */ a) => asked.has(id) && heard(id, ...a),
          () => asked.has(id) && heard(id, null, "[]", ""),
        ).finally(() => (clearTimeout(late), asked.delete(id)));
      },
      drop(/** @type {number} */ id) {
        const stop = asked.get(id);
        asked.delete(id);
        stop?.abort();
      },
      keep(/** @type {string} */ key, /** @type {string | null} */ value) {
        kept[key] = value;
        write();
      },
      notify(/** @type {string} */ text) {
        const { title, body, tag, silent, stays } = JSON.parse(text);
        if (!Notification.isSupported()) return false;
        const note = new Notification({ title, body, silent, icon: appIcon(), timeoutType: stays ? "never" : "default", ...(stays && { urgency: "critical" }) });
        const before = showing.get(tag);
        showing.set(tag, { note, title, body, at: Date.now() });
        before?.note.close();
        note.on("click", () => (around.open(), note.close()));
        note.on("close", () => showing.get(tag)?.note === note && showing.delete(tag));
        note.on("failed", (_e, error) => {
          log(`notification failed: ${error}`);
          if (showing.get(tag)?.note === note) showing.delete(tag);
          around.refused?.();
          // So that it isn't noted as told: it comes when the person allows them again.
          if (!over) world.refused(tag);
        });
        note.show();
        return true;
      },
      close: (/** @type {string} */ tag) => showing.get(tag)?.note.close(),
      showing: () => JSON.stringify([...showing].map(([tag, { title, body, at }]) => ({ tag, title, body, at }))),
      tray(/** @type {string} */ text) {
        const status = parseTrayStatus(JSON.parse(text));
        if (status) around.tray(status);
      },
      log: (/** @type {string} */ line) => log(`watch: ${line.slice(0, 300)}`),
      even: () => performance.now(),
      broken: (/** @type {string} */ why) => setImmediate(() => !over && broken(why)),
    };
    // A world of its own, so that it can't lean on something that only this process has: elsewhere it runs without that too.
    const world = /** @type {any} */ (vm.createContext({ host }));
    new vm.Script(readFileSync(SCRIPT, "utf8"), { filename: "watch.js" }).runInContext(world, { timeout: 10_000 });
    function turn() {
      clearTimeout(timer);
      if (over) return;
      try {
        timer = setTimeout(turn, Math.min(5_000, Math.max(1, world.turn())));
      } catch (err) {
        setImmediate(() => broken(err));
      }
    }
    function heard(/** @type {[number, number | null, string, string]} */ ...answer) {
      if (over) return;
      try {
        world.answered(...answer);
      } catch (err) {
        return void setImmediate(() => broken(err));
      }
      setImmediate(turn);
    }
    const awake = () => turn();
    if (!world.start(around.origin(), saved)) return null;
    powerMonitor.on("resume", awake);
    turn();
    return {
      stop() {
        try {
          // What was shown a moment ago is noted before the page reads its notes.
          world.settle();
        } catch (err) {
          log(`rest: ${err}`);
        }
        over = true;
        clearTimeout(timer);
        powerMonitor.off("resume", awake);
        for (const s of asked.values()) s.abort();
        asked.clear();
      },
    };
  }

  /** With the sign-in where it's the app's own server, as the page asks. @param {string} url @param {string} headers @param {AbortSignal} signal @returns {Promise<[number, string, string]>} */
  async function ask(url, headers, signal) {
    const own = new URL(url).origin === around.origin();
    if (!own && !url.startsWith("https://")) throw new Error("not encrypted");
    const res = await net.fetch(url, { headers: JSON.parse(headers), signal, credentials: own ? "include" : "omit", cache: "no-store" });
    if (Number(res.headers.get("content-length")) > MOST_BYTES) throw new Error("too large");
    return [res.status, JSON.stringify([...res.headers]), await res.text()];
  }

  function write() {
    try {
      if (Object.keys(kept).length) writeFileSync(file, JSON.stringify(kept));
      else rmSync(file, { force: true });
    } catch (err) {
      log(`rest: what was told can't be written: ${err}`);
    }
  }

  function hidden() {
    clearTimeout(soon);
    if (!failed) soon = setTimeout(() => void rest(), around.after ?? AFTER_MS);
  }

  return {
    /** The window was hidden. */
    hidden,
    /** It's shown, or about to be made anew: from here on the page watches. */
    shown: stop,
    isResting: () => watching !== null,
    /** Tags of the notifications on the screen. */
    showing: () => [...showing.keys()],
    /** What the page's storage lacks. It's the page's from now on. */
    take() {
      const all = kept;
      kept = {};
      write();
      return all;
    },
  };
}
