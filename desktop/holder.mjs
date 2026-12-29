// @ts-check
/**
 * Mac: a box without a window to hold it stops the whole app until somebody answers it, and with it the watcher that looks
 * for warnings while the page is put away (rest.mjs). So there a box waits until a window is seen. Elsewhere it needs none.
 */
import { app, BrowserWindow } from "electron";

const seen = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find((w) => w.isVisible() && !w.isMinimized()) ?? null;

/** The window that holds a box, as soon as there is one; null where a box can stand alone. @returns {Promise<BrowserWindow | null>} */
export function holder() {
  const now = seen();
  if (now || process.platform !== "darwin") return Promise.resolve(now);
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
