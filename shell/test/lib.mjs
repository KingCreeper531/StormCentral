// @ts-check
/** Starts the shell built with `--features tests` and talks to it (app/src/system/tests.rs). */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

export const wait = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
let failed = 0;
/** @param {unknown} is @param {string} what @param {unknown} [seen] */
export function check(is, what, seen) {
  if (is) return console.log(`  ok: ${what}`);
  failed++;
  // The run itself ends green (.github/workflows/off-electron*.yml), so it's said where somebody looks.
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- FAILED: ${what}\n`);
  console.log(`  FAILED: ${what}${seen === undefined ? "" : ` (${JSON.stringify(seen)})`}`);
}
export const failures = () => failed;
/** @template T @param {() => Promise<T>} ask @param {(t: T) => unknown} is @param {number} [seconds] @returns {Promise<T>} */
export async function until(ask, is, seconds = 15) {
  let got = await ask();
  for (const end = Date.now() + seconds * 1000; !is(got) && Date.now() < end; got = await ask()) await wait(150);
  return got;
}

/** A small site in the app's place, and one that isn't the app. */
export async function site() {
  const page = (/** @type {string} */ body) => `<!doctype html><meta charset="utf-8">${body.startsWith("<title>") ? "" : "<title>Test</title>"}${body}`;
  let stranger = "";
  let broken = false;
  const serve = () => {
    const s = http.createServer((q, r) => {
      const u = new URL(q.url ?? "/", "http://x");
      r.setHeader("content-type", "text/html");
      if (broken && s === app) return void ((r.statusCode = 502), r.end(page("<h1>Bad gateway</h1>")));
      if (u.pathname === "/frame") return void r.end(page(`<script>parent.postMessage({ from: "frame", bridge: typeof window.stormcentralDesktop, ipc: typeof window.ipc }, "*"); try { window.ipc?.postMessage(JSON.stringify({ token: "x", id: 1, ask: "setSettings", with: { closeToTray: false } })) } catch {} try { window.webkit?.messageHandlers?.ipc?.postMessage(JSON.stringify({ token: "x", id: 1, ask: "setSettings", with: { closeToTray: false } })) } catch {}</script>`));
      if (u.pathname === "/pro-window" || u.pathname === "/broadcast") return void r.end(page(`<title>${u.pathname}</title><h1>${u.search}</h1><script>window.onair = false; addEventListener("beforeunload", (e) => { if (window.onair) e.preventDefault(); }); new BroadcastChannel("t").onmessage = (e) => { if (e.data === "who") new BroadcastChannel("t").postMessage({ bridge: typeof window.stormcentralDesktop, opener: !!window.opener, inner: [innerWidth, innerHeight] }) }</script>`));
      r.end(page(`<h1>App</h1><script>window.heard = []; addEventListener("message", (e) => heard.push(e.data)); window.said = []; new BroadcastChannel("t").onmessage = (e) => said.push(e.data);</script><iframe src="${stranger}/frame"></iframe>`));
    });
    return s;
  };
  const listen = (/** @type {http.Server} */ s, port = 0) => new Promise((ok) => s.listen(port, "127.0.0.1", () => ok(/** @type {net.AddressInfo} */ (s.address()).port)));
  const other = serve();
  stranger = `http://127.0.0.1:${await listen(other)}`;
  let app = serve();
  const port = await listen(app);
  return {
    url: `http://127.0.0.1:${port}`,
    stranger,
    /** Answers, but only with an error. @param {boolean} on */
    sick: (on) => void (broken = on),
    down: () => new Promise((ok) => (app.closeAllConnections(), app.close(ok))),
    up: async () => void (await listen((app = serve()), port)),
    end: () => (app.closeAllConnections(), app.close(), other.closeAllConnections(), other.close()),
  };
}

/** @param {{ program: string, site?: string, data?: string, args?: string[], env?: Record<string, string> }} o */
export async function start({ program, site: at, data, args = [], env = {} }) {
  const dir = data ?? mkdtempSync(path.join(tmpdir(), "storm-shell-"));
  mkdirSync(dir, { recursive: true });
  const free = net.createServer();
  const port = await new Promise((ok) => free.listen(0, "127.0.0.1", () => ok(/** @type {net.AddressInfo} */ (free.address()).port)));
  await new Promise((ok) => free.close(ok));
  const all = { ...process.env, STORM_DATA: dir, STORM_TEST_PORT: String(port), ...(at && { STORM_SITE: at }), ...env };
  const child = spawn(program, args, { env: all, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  child.stdout.on("data", (d) => (said += d));
  child.stderr.on("data", (d) => (said += d));
  /** @type {number | string | null} */
  let ended = null;
  child.on("exit", (code, signal) => (ended = code ?? signal));
  /** @type {net.Socket | null} */
  let line = null;
  /** @type {((v: any) => void)[]} */
  const asked = [];
  for (let i = 0; !line && i < 200 && ended === null; i++) {
    line = await new Promise((ok) => {
      const s = net.connect(port, "127.0.0.1", () => ok(s));
      s.on("error", () => ok(null));
    });
    if (!line) await wait(100);
  }
  let rest = "";
  line?.on("error", () => {});
  line?.on("data", (d) => {
    rest += d;
    for (let i; (i = rest.indexOf("\n")) >= 0; rest = rest.slice(i + 1)) asked.shift()?.(JSON.parse(rest.slice(0, i)));
  });
  /** @param {object} what @returns {Promise<any>} */
  const ask = (what) => new Promise((ok) => { if (ended !== null) return ok("ended"); asked.push(ok); line?.write(`${JSON.stringify(what)}\n`); });
  /** The page's answer to an expression. @param {string} code @param {number} [pane] */
  const say = async (code, pane) => {
    const r = await ask({ do: "eval", code: `JSON.stringify([(${code})])`, ...(pane !== undefined && { in: pane }) });
    try { return JSON.parse(r)[0]; } catch { return r; }
  };
  /** The same for a promise. @param {string} code */
  const later = async (code) => {
    const id = `r${Math.random().toString(36).slice(2)}`;
    await say(`(window.${id}=null,Promise.resolve().then(()=>${code}).then(v=>window.${id}={v},e=>window.${id}={e:String(e)}),1)`);
    return until(() => say(`window.${id}`), (r) => r, 30);
  };
  const app = {
    dir, ask, say, later, child,
    said: () => said,
    ended: () => ended,
    log: () => (existsSync(path.join(dir, "logs/main.log")) ? readFileSync(path.join(dir, "logs/main.log"), "utf8") : ""),
    windows: () => ask({ do: "windows" }),
    /** A second start with the same folder. @param {string[]} [more] */
    again: (more = []) => new Promise((ok) => spawn(program, more, { env: { ...all, STORM_TEST_PORT: "" }, stdio: "ignore" }).on("exit", ok)),
    async quit() {
      void ask({ do: "menu", id: "quit" });
      await until(async () => ended, (e) => e !== null, 15);
      if (ended === null) child.kill("SIGKILL");
      return ended;
    },
    /** The web view's helpers can hold a file a little longer than the app. */
    forget: () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* it's a temporary folder */ } },
    /** @param {string} name @param {string} text */
    put: (name, text) => writeFileSync(path.join(dir, name), text),
  };
  return app;
}
