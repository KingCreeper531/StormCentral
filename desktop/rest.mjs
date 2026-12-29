// @ts-check
/**
 * The page put away while the window is closed to the tray. A page takes hundreds of megabytes, seen or not. What it does
 * meanwhile, looking for warnings and keeping the icon current, a script does here in the main process: the page's own
 * checks (src/native/desktop/watch.ts, built into watch.js by scripts/build-watcher.mjs), which get nothing but `host`.
 *
 * Only a page that left a note of what to watch is put away, and when anything about it fails the page comes back, hidden,
 * and watches as before. The script watches on until a page is really there: one that can't be loaded takes nothing over.
 * What was told meanwhile goes into its storage before it reads that (preload.cjs).
 */
import { net, powerMonitor } from "electron";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { REFUSED_WITHIN_MS } from "./notes.mjs";
import { parseTrayStatus } from "./tray.mjs";

const SCRIPT = new URL("./watch.js", import.meta.url);
/** A window that's opened again soon needn't be loaded anew. */
const AFTER_MS = 60_000;
/** Longer than the checks wait for anybody. */
const PATIENCE_MS = 40_000;
const MOST_BYTES = 32 << 20;
/** What the page told of a moment ago is in its storage after this. */
const NOTED_MS = 2_000;
/** Chromium keeps a page's storage in memory for a while: told to write it after the first, it has after the second. */
const FLUSH_MS = 10_000, WRITTEN_MS = 20_000;
/** Somebody on the road is watched where they were at most this long ago. */
const WHERE_MS = 3 * 60_000;
const WHERE_AGAIN_MS = 60_000;
/** So often without an answer the page has to follow, as before. */
const MISSES = 3;
/** The part of the page's storage that is about warnings. */
const OURS = "stormcentral:alerts:";
const NOTE = `${OURS}watching`;
/** Which of the watcher's times the page's storage has already (preload.cjs). */
export const HANDED = `${OURS}handed`;
/** Beside what goes into the storage: where the computer is now (preload.cjs puts it in the app's own settings there). */
const HERE = "here";
/**
 * Null without a note. Otherwise it's read, and in the same instant the page can't tell of anything any more: what it told is in the storage by then
 * (alerting/engine notes each at once), and what it would tell now is the watcher's to tell. So nothing is told twice or not at
 * all. STAYS gives it back.
 */
export const READ = `(() => { if (localStorage[${JSON.stringify(NOTE)}] == null) return null; const all = JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith(${JSON.stringify(OURS)}))));
  const own=window.Notification;window.__stormStays=()=>{window.Notification=own;delete window.__stormStays};window.Notification=class{static permission="denied";static requestPermission(){return Promise.resolve("denied")}constructor(){throw new Error("the app tells now")}}; return all; })()`;
/** Not the page that says that the server isn't answering (public/offline.html), nor another's in its place: neither looks for warnings. */
export const OURS_IS_THERE = `!!document.querySelector('script[src*="/_next/static/"]')`;
export const STAYS = "window.__stormStays?.()";

/**
 * A page in a window that's hidden or minimized isn't told so (backgroundThrottling: false keeps its clocks running), and would
 * draw its map for nobody. This tells it, as a browser does, and only one whose checks don't lean on being seen: those leave
 * the note that the watcher goes by. @param {boolean} seen
 */
export const seenScript = (seen) =>
  `(() => { if (localStorage.getItem("${NOTE}") == null || (Object.getOwnPropertyDescriptor(document, "hidden") === undefined) === ${seen}) return;
  ${seen ? "delete document.hidden; delete document.visibilityState;" : 'Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });'}
  document.dispatchEvent(new Event("visibilitychange")); })()`;

/**
 * @typedef {object} Around
 * @property {() => import("electron").BrowserWindow | null} window The main window.
 * @property {() => boolean} mayGo Nothing else needs its page (pop-outs, a picture on air).
 * @property {() => string} origin The app's own server.
 * @property {() => void} putAway Destroys the window.
 * @property {() => void} bringBack Loads the page again, out of sight.
 * @property {ReturnType<typeof import("./notes.mjs").createNotes>} notes
 * @property {() => Promise<{ lat: number, lon: number } | null>} where Where the computer is.
 * @property {() => void} flush Has the page's storage written.
 * @property {(status: import("./tray.mjs").TrayStatus) => void} tray
 * @property {(line: string) => void} log
 * @property {string} file Where what was told is kept until the page has it.
 * @property {() => boolean} [on] Switched off in settings.json ("putAway": false) the page stays, as before.
 * @property {number} [after]
 * @property {number} [whereAfter]
 */

/** @param {Around} around */
export function createRest(around) {
  const { log, file } = around;
  /** @type {{ stop: () => void } | null} */
  let watching = null;
  /** It failed once: until the next start the page does it itself. */
  let failed = false;
  /** Between a page and the watcher: neither tells of anything. */
  let reading = false;
  let toldAt = -Infinity;
  /** What the last page left, for when the next one isn't ours. @type {string | null} */
  let left = null;
  /** Nobody could say where the computer is: a page that follows it stays, until it's opened again. */
  let lost = false;
  /** Said once. */
  let stays = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let soon;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let written;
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
    // One that is there or on its way takes over.
    if (!around.window()) around.bringBack();
  }
  function stop() {
    watching?.stop();
    watching = null;
  }

  async function rest() {
    const win = around.window();
    if (reading || !win || win.isDestroyed() || win.isVisible() || around.on?.() === false || !existsSync(SCRIPT)) return;
    // Its page never came (no connection): what watches went on.
    if (watching && around.mayGo()) return around.putAway();
    const page = win.webContents;
    // Somebody listens to the weather radio, or it's the page for when there's no connection.
    if (!around.mayGo() || page.isLoading() || page.isCurrentlyAudible() || !page.getURL().startsWith(`${around.origin()}/`) || performance.now() - toldAt < NOTED_MS) return hidden();
    reading = true;
    try {
      const saved = await page.executeJavaScript(READ);
      if (win.isDestroyed()) return;
      const next = win.isVisible() || typeof saved !== "string" ? null : watch(saved);
      if (!next) {
        await page.executeJavaScript(STAYS);
        if (win.isVisible()) return;
        if (!stays) log(lost ? "rest: the page follows the computer, so it stays" : "rest: this page leaves no note to watch by, so it stays");
        stays = true;
        return hidden();
      }
      watching = next;
      left = saved;
      around.putAway();
      log("rest: the page is put away");
    } catch (err) {
      if (!win.isDestroyed()) page.executeJavaScript(STAYS).catch(() => {});
      broken(err);
    } finally {
      reading = false;
    }
  }

  /** @param {string} saved @param {boolean} [stale] Where the computer is was asked some time ago. */
  function watch(saved, stale = false) {
    // The page's storage has everything from before.
    clearTimeout(written);
    kept = {};
    write();
    const { [NOTE]: note } = JSON.parse(saved);
    const { follows = false } = JSON.parse(note);
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let looking;
    let misses = 0;
    let asking = false;
    async function look() {
      clearTimeout(looking);
      if (over || asking) return;
      asking = true;
      const at = await around.where().catch(() => null);
      asking = false;
      if (over) return;
      misses = at ? 0 : misses + 1;
      try {
        if (at) world.moved(at.lat, at.lon);
        turn();
      } catch (err) {
        return broken(err);
      }
      looking = setTimeout(look, at ? WHERE_MS : WHERE_AGAIN_MS);
      if (misses < MISSES) return;
      lost = true;
      log("rest: nobody can say where the computer is, so the page has to follow it");
      if (!around.window()) around.bringBack();
    }
    const handed = `${Date.now()}`;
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
        kept[HANDED] = handed;
        kept[key] = value;
        write();
      },
      notify(/** @type {string} */ text) {
        const n = JSON.parse(text);
        // The page tells from here on. So that it isn't noted as told, when it was refused: it comes when the person allows them again.
        return !over && around.notes.show(n, () => void (over || world.refused(n.tag)));
      },
      close: around.notes.close,
      showing: () => JSON.stringify(around.notes.list()),
      tray(/** @type {string} */ text) {
        const status = parseTrayStatus(JSON.parse(text));
        if (status) around.tray(status);
      },
      log: (/** @type {string} */ line) => log(`watch: ${line.slice(0, 300)}`),
      follows: !lost,
      place: (/** @type {string} */ here) => host.keep(HERE, here),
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
        if (!world.well()) setImmediate(() => !over && broken("no round of it came to an end"));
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
    const awake = () => {
      turn();
      if (follows) void look();
    };
    if (!world.start(around.origin(), saved)) return null;
    powerMonitor.on("resume", awake);
    turn();
    if (follows) looking = setTimeout(look, stale ? 0 : (around.whereAfter ?? WHERE_MS));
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
        clearTimeout(looking);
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
      if (!Object.keys(kept).length) return rmSync(file, { force: true });
      writeFileSync(`${file}.new`, JSON.stringify(kept));
      renameSync(`${file}.new`, file);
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
    /** It's shown, or about to be: its page isn't put away. */
    shown() {
      clearTimeout(soon);
      lost = false;
    },
    isResting: () => watching !== null,
    /** The computer is elsewhere than when the page was put away: its old address says where it was. */
    moved: () => HERE in kept,
    /** The page tells of something. False when the system won't show it, or the watcher has taken over. @param {import("./notes.mjs").Note} n @returns {Promise<boolean>} */
    tell(n) {
      if (watching || reading) return Promise.resolve(false);
      toldAt = performance.now();
      return new Promise((shown) => {
        if (!around.notes.show(n, () => shown(false))) shown(false);
        setTimeout(() => shown(true), REFUSED_WITHIN_MS);
      });
    },
    /** A page is there and watches from here on. What its storage lacks. */
    async take() {
      if (watching) {
        reading = true;
        stop();
        // What was just shown is noted.
        for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
        reading = false;
      }
      clearTimeout(written);
      // The page has it, but the disk not yet: should the app be killed now, the next page gets it once more.
      if (Object.keys(kept).length)
        written = setTimeout(() => {
          around.flush();
          written = setTimeout(() => ((kept = {}), write()), WRITTEN_MS - FLUSH_MS);
        }, FLUSH_MS);
      return { ...kept };
    },
    /** The page that took over doesn't look for warnings. */
    notOurs() {
      if (watching || failed || !left) return;
      try {
        watching = watch(JSON.stringify({ ...JSON.parse(left), ...kept }), true);
        log("rest: the page that came isn't the app's: the watcher goes on");
      } catch (err) {
        log(`rest: ${err}`);
      }
    },
    end() {
      clearTimeout(soon);
      clearTimeout(written);
      stop();
    },
  };
}
