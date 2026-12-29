// @ts-check
/**
 * Boxes that ask or tell something. While one is up the app has to go on: the watcher that looks for warnings while the page
 * is put away (rest.mjs) runs in this process, and so do the notifications of the page. On a Mac a box without a window
 * stops all of it until somebody answers, and the kind that waits for its answer (showMessageBoxSync) does so everywhere.
 * So a box is always held by the main window, and waits until that's seen. In the meantime the tray's menu says what it's
 * about. (Not by just any window: a picture on air is seen by viewers.)
 */
import { app, dialog } from "electron";

/** @typedef {import("electron").BrowserWindow} BrowserWindow */
/** @type {() => BrowserWindow | null} */
let main = () => null;
/** @param {() => BrowserWindow | null} window The main window, if there is one. */
export const holdBy = (window) => void (main = window);

function seen() {
  const win = main();
  return win && !win.isDestroyed() && (win.isFocused() || (win.isVisible() && !win.isMinimized())) ? win : null;
}

/** Somebody who was just told of a warning reads that first, whatever way they opened the window. */
const QUIET_MS = 60 * 60_000;
let warnedAt = -Infinity;
/** Up without having been asked for. @type {Set<AbortController>} */
const unasked = new Set();
/** A warning is told of: for an hour no box comes by itself, and one that did goes, as with its "Later". */
export function warned() {
  warnedAt = Date.now();
  for (const it of unasked) it.abort();
}
/** Not when the clock was set back since. */
const isQuiet = () => Date.now() >= warnedAt && Date.now() - warnedAt < QUIET_MS;

/** Those that wait for the window. @type {{ about: string, asked: boolean, found: (win: BrowserWindow) => void }[]} */
const waiting = [];
/** The window may be seen now: it was shown, brought back or chosen (one that's shown isn't always chosen too). */
export function look() {
  const win = seen();
  if (!win) return;
  const quiet = isQuiet();
  for (const it of waiting.splice(0)) {
    if (quiet && !it.asked) waiting.push(it);
    else it.found(win);
  }
}
app.on("browser-window-focus", look);

/** The window that holds a box, as soon as it's seen. @param {string} about @param {boolean} asked @returns {Promise<BrowserWindow>} */
const holder = (about, asked) => new Promise((found) => (waiting.push({ about, asked, found }), look()));

/** Those waiting or up, by what they're about: none comes twice. @type {Set<string>} */
const up = new Set();
let there = 0;
/** One is up: the window that holds it isn't to be put away. */
export const isAsking = () => there > 0;

/**
 * Shows a box once a window is seen, and answers with the button's number; null when one about the same is there already, or its window went.
 * `opts` is asked for at that moment (by then there may be something newer to say), and may give null for nothing.
 * @param {string} about @param {() => import("electron").MessageBoxOptions | null} opts @param {{ on?: BrowserWindow, asked?: boolean }} [how] `on` this window, whatever is seen; `asked: false` for one that comes by itself
 * @returns {Promise<number | null>}
 */
export async function box(about, opts, { on, asked = true } = {}) {
  if (up.has(about)) {
    // It waits by itself, and now somebody wants it.
    const it = waiting.find((w) => w.about === about);
    if (it && asked) {
      it.asked = true;
      look();
    }
    return null;
  }
  up.add(about);
  try {
    const win = on ?? (await holder(about, asked));
    const what = opts();
    if (!what || win.isDestroyed()) return null;
    there++;
    const withdrawn = new AbortController();
    if (!asked) unasked.add(withdrawn);
    // A box whose window goes may never be answered.
    let gone = () => {};
    const closed = new Promise((/** @type {(none: null) => void} */ ok) => win.once("closed", (gone = () => ok(null))));
    const answered = dialog.showMessageBox(win, { ...what, signal: withdrawn.signal }).then((r) => r.response);
    return await Promise.race([answered, closed]).finally(() => {
      there--;
      unasked.delete(withdrawn);
      if (!win.isDestroyed()) win.off("closed", gone);
    });
  } finally {
    up.delete(about);
  }
}
