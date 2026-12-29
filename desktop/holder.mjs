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
  return win && !win.isDestroyed() && win.isVisible() && (win.isFocused() || !win.isMinimized()) ? win : null;
}

/** The window that holds a box, as soon as it's seen. @returns {Promise<BrowserWindow>} */
function holder() {
  const now = seen();
  if (now) return Promise.resolve(now);
  return new Promise((found) => {
    const look = () => {
      const win = seen();
      if (!win) return;
      app.off("browser-window-focus", look);
      found(win);
    };
    app.on("browser-window-focus", look);
  });
}

/** Those waiting or up, by what they're about: none comes twice. @type {Set<string>} */
const up = new Set();
let there = 0;
/** One is up: the window that holds it isn't to be put away. */
export const isAsking = () => there > 0;

/**
 * Shows a box once a window is seen, and answers with the button's number; null when one about the same is there already.
 * `opts` is asked for at that moment (by then there may be something newer to say), and may give null for nothing.
 * @param {string} about @param {() => import("electron").MessageBoxOptions | null} opts @param {BrowserWindow} [on] this one, whatever is seen
 * @returns {Promise<number | null>}
 */
export async function box(about, opts, on) {
  if (up.has(about)) return null;
  up.add(about);
  try {
    const win = on ?? (await holder());
    const what = opts();
    if (!what || win.isDestroyed()) return null;
    there++;
    return (await dialog.showMessageBox(win, what).finally(() => there--)).response;
  } finally {
    up.delete(about);
  }
}
