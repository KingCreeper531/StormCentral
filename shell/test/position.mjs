// @ts-check
/** Which page gets a position from Windows: put in the place of an installed app's main.mjs, it writes what each heard to POSITIONS. */
import { app, BrowserWindow, session } from "electron";
import { appendFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const say = (/** @type {string} */ l) => appendFileSync(process.env.POSITIONS ?? "positions.txt", `## ${l}\n`);
app.on("window-all-closed", () => {});
void app.whenReady().then(async () => {
  const file = path.join(app.getPath("temp"), "where.html");
  writeFileSync(file, "<!doctype html><title>x</title>");
  for (const round of [1, 2])
    for (const shown of [false, true])
      for (const at of ["file", "https"])
        for (const own of [true, false])
          for (const high of [true, false]) {
            const s = own ? session.fromPartition("where") : session.defaultSession;
            s.setPermissionRequestHandler((_w, p, ok) => ok(p === "geolocation"));
            s.setPermissionCheckHandler((_w, p) => p === "geolocation");
            const win = new BrowserWindow({ show: shown, width: 300, height: 300, webPreferences: { session: s, sandbox: true, backgroundThrottling: false } });
            let said;
            try {
              await (at === "file" ? win.loadFile(file) : win.loadURL("https://app.stormcentralwx.com/robots.txt"));
              said = await win.webContents.executeJavaScript(`new Promise((ok) => { const t = Date.now(); navigator.geolocation.getCurrentPosition((p) => ok("a place within " + Math.round(p.coords.accuracy) + " m, " + (Date.now() - p.timestamp) + " ms old, after " + (Date.now() - t) + " ms"), (e) => ok("code " + e.code + " " + e.message + " after " + (Date.now() - t) + " ms"), { enableHighAccuracy: ${high}, timeout: 12000 }); }).then((x) => x + "; " + document.visibilityState)`);
            } catch (err) { said = String(err); }
            say(`${round} ${shown ? "shown" : "hidden"} | ${at} | ${own ? "own session" : "the app's session"} | ${high ? "high" : "low"} accuracy | ${said}`);
            win.destroy();
          }
  say("done");
  app.exit(0);
});
