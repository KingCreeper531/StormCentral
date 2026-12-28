// @ts-check
/**
 * Starts a packaged Linux app the way a person would, looks at what it shows, and says what's wrong (release.yml runs
 * it on both kinds of processor, under xvfb-run and dbus-run-session, not as root).
 *
 *   node scripts/try-linux-app.mjs --app <program> [--out <folder>] [--local] [--tray] [--hidden] [--home <folder>]
 *
 *   --out     where the picture of the window and the app's log go
 *   --local   the app has its own server: an account is registered in it, which loads the native database module
 *   --tray    this session has a tray (scripts/fake-tray.py): the window goes there, and comes back
 *   --hidden  as at login: no window as long as there's a tray
 *   --home    a folder that's copied into the new home first (a company network's certificates in .pki, say)
 */
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
/** @param {string} name */
const flag = (name) => args.includes(`--${name}`);
/** @param {string} name */
const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const program = option("app");
if (!program) throw new Error("--app is missing");
const out = path.resolve(option("out") ?? "dist/desktop/tried");
mkdirSync(out, { recursive: true });

const home = mkdtempSync(path.join(tmpdir(), "storm-central-"));
const seed = option("home");
if (seed) cpSync(seed, home, { recursive: true });
const config = path.join(home, ".config");
const PORT = 9333;
/** @param {number} ms */
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** @param {unknown} is @param {string} what */
function check(is, what) {
  if (!is) throw new Error(what);
  console.log(`  ok: ${what}`);
}
/** @template T @param {() => Promise<T | null | undefined | false>} ask @param {string} what @param {number} [seconds] @returns {Promise<T>} */
async function until(ask, what, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) {
    const got = await ask().catch(() => null);
    if (got) return got;
  }
  throw new Error(`waited ${seconds} s: ${what}`);
}

const child = spawn(program, [`--remote-debugging-port=${PORT}`, ...(flag("hidden") ? ["--hidden"] : [])], {
  env: { ...process.env, HOME: home, XDG_CONFIG_HOME: config },
  stdio: ["ignore", "pipe", "pipe"],
});
let said = "";
child.stdout.on("data", (d) => (said += d));
child.stderr.on("data", (d) => (said += d));
/** @type {number | null} */
let ended = null;
child.on("exit", (code, signal) => (ended = code ?? (signal ? 128 : 0)));
const log = () => {
  const file = path.join(config, "StormCentral", "logs", "main.log");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
};

/** The page's own words, over the browser's debugging port. @param {string} url */
async function talk(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let id = 0;
  /** @type {Map<number, (r: any) => void>} */
  const asked = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    asked.get(m.id)?.(m);
  };
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      asked.set(++id, (m) => ok(m.result));
      setTimeout(() => no(new Error(`no answer to ${method}`)), 30_000).unref();
      ws.send(JSON.stringify({ id, method, params }));
    });
  /** @param {string} expression */
  const say = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, say, close: () => ws.close() };
}

async function look() {
  /** @type {{ url: string, webSocketDebuggerUrl: string }} */
  const target = await until(
    async () => {
      if (ended !== null) return null;
      const all = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      return all.find((/** @type {any} */ t) => t.type === "page" && /^https?:/.test(t.url));
    },
    "the window never came to a page of the app",
    90,
  );
  console.log(`page: ${target.url}`);
  const local = /^http:\/\/127\.0\.0\.1:/.test(target.url);
  check(local === flag("local"), flag("local") ? "it runs on its own server" : "it opens the hosted site");
  const page = await talk(target.webSocketDebuggerUrl);
  const text = await until(async () => {
    const t = await page.say("document.body?.innerText ?? ''");
    return t.length > 300 ? t : null;
  }, "the page stayed empty");
  check(/Storm Central|Daily|Radar/.test(text), "the page has its words");
  console.log(`  ${await page.say("navigator.userAgent")}`);

  // The sandbox: no switch that turns it off, and the kernel's filter on the process that shows the page.
  const lines = readdirSync("/proc").filter((d) => /^\d+$/.test(d)).flatMap((pid) => {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ");
      const status = readFileSync(`/proc/${pid}/status`, "utf8");
      return /storm-central[^ ]* /.test(cmd) && !cmd.includes("try-linux-app") ? [{ cmd, filter: /^Seccomp:\s*2/m.test(status) }] : [];
    } catch {
      return [];
    }
  });
  check(!lines.some((l) => l.cmd.includes("--no-sandbox")), "nothing runs without the sandbox");
  const shown = lines.filter((l) => l.cmd.includes("--type=renderer"));
  check(shown.length > 0 && shown.every((l) => l.filter), `the page's process is in the sandbox (${shown.filter((l) => l.filter).length} of ${shown.length})`);

  // The app's own settings, through its bridge.
  const settings = await page.say("window.stormcentralDesktop.getSettings()");
  console.log(`  settings: ${JSON.stringify(settings)}`);
  check((await page.say("window.stormcentralDesktop.platform")) === "linux", "the page knows it's the Linux app");
  await until(async () => /tray: (shown|this desktop)/.test(log()), "the log says nothing of a tray", 40);
  const again = await page.say("window.stormcentralDesktop.getSettings()");
  check(again.closeToTraySupported === flag("tray"), flag("tray") ? "closing to the tray is offered" : "without a tray it isn't offered to close to it");
  await page.say("window.stormcentralDesktop.setSettings({ launchAtLogin: true })");
  const entry = path.join(config, "autostart", "storm-central.desktop");
  check(existsSync(entry) && (await page.say("window.stormcentralDesktop.getSettings()")).launchAtLogin, "opening at login can be switched on");
  copyFileSync(entry, path.join(out, "autostart.desktop"));
  console.log(readFileSync(entry, "utf8").trim().replace(/^/gm, "    "));
  await page.say("window.stormcentralDesktop.setSettings({ launchAtLogin: false })");
  check(!existsSync(entry), "and off again");
  console.log(`  updates: ${JSON.stringify(await page.say("window.stormcentralDesktop.checkForUpdates()"))}`);
  console.log(`  notifications: ${await page.say("Notification.permission")}`);

  if (flag("local")) {
    const origin = new URL(target.url).origin;
    const r = await fetch(`${origin}/api/auth/register`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "ci_smoke", email: "ci@example.test", password: "correct horse battery", displayName: "CI" }),
    });
    check(r.ok, `an account can be registered (${r.status})`);
    check(existsSync(path.join(config, "StormCentral", "stormcentral.db")), "it's in the database in the person's own folder");
  }
  // The page itself always counts as visible (backgroundThrottling), so the screen is asked.
  const windows = async () => {
    const r = spawnSync("xwininfo", ["-root", "-tree"], { encoding: "utf8" });
    if (r.error) throw r.error;
    const ids = r.stdout.split("\n").filter((l) => /"storm-central"/i.test(l)).map((l) => l.trim().split(" ")[0] ?? "");
    return ids.filter((id) => {
      const w = spawnSync("xwininfo", ["-id", id, "-stats"], { encoding: "utf8" }).stdout;
      return /Map State: IsViewable/.test(w) && Number(/Width: (\d+)/.exec(w)?.[1]) > 300;
    });
  };
  const visible = async () => (await windows()).length > 0;
  // The page can be done before the desktop has put the window up: half a second after the start it once wasn't there yet.
  if (flag("hidden")) {
    await wait(5000);
    check(!(await visible()), "at login it stays out of sight");
  } else {
    await until(visible, "its window should be on the screen", 20);
    check(true, "its window is on the screen");
  }
  if (flag("tray")) {
    // As the button in the window's corner does (this session needs a window manager: openbox).
    if (!flag("hidden")) for (const id of await windows()) spawnSync("wmctrl", ["-i", "-c", id]);
    await until(async () => !(await visible()), "closing should hide the window", 10);
    check(ended === null, "closed, it goes on in the tray");
    await page.say("window.stormcentralDesktop.showWindow()");
    await until(visible, "the window should be back", 10);
    check(true, "and comes back");
  }
  await wait(12_000);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(path.join(out, "window.png"), Buffer.from(shot.data, "base64"));
  page.close();
}

let failed = false;
try {
  await look();
} catch (err) {
  failed = true;
  console.error(`FAILED: ${err instanceof Error ? err.message : err}${ended === null ? "" : ` (the app had ended with ${ended})`}`);
}
if (ended === null) child.kill("SIGTERM");
await until(async () => ended !== null, "it doesn't quit when told to", 15).catch((err) => {
  failed = true;
  console.error(`FAILED: ${err.message}`);
  child.kill("SIGKILL");
});
writeFileSync(path.join(out, "app.log"), `${log()}\n--- said ---\n${said}`);
console.log(log().trim().replace(/^/gm, "  | "));
if (failed) {
  console.error(said.slice(-3000));
  process.exit(1);
}
process.exit(0);
