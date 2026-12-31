import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Agent, createServer, request, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_WAITING } from "@/lib/auth/password";

/**
 * The Caddyfile vps/setup.sh writes, in a real Caddy (CADDY, or the one in the PATH; without one this is skipped, and the
 * Server test has one). Behind it stands an app that answers at once, except for whatever is hanging.
 */
const CADDY = process.env.CADDY || "caddy";
const has = spawnSync(CADDY, ["version"]).status === 0;
const dir = mkdtempSync(path.join(tmpdir(), "caddy-lanes-"));
let hanging: (url: string) => boolean = () => false;
const held = new Set<ServerResponse>();
/** How often the app got the request that crashes it. */
let crashed = 0;
const app = createServer((req, res) => {
  if (req.url === "/crash") {
    crashed++;
    const { port } = app.address() as AddressInfo;
    app.close(() => setTimeout(() => app.listen(port, "127.0.0.1"), 3_000));
    return app.closeAllConnections();
  }
  if (!hanging(req.url!)) return void res.end(req.headers["x-forwarded-for"]);
  held.add(res);
  res.on("close", () => held.delete(res));
});
const agent = new Agent({ keepAlive: true, maxSockets: 5_000 });
let caddy: ChildProcess;
let port = 0;

const free = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => done(port));
    });
  });
/** How long an answer took, or null when there was none within `ms`. `url`: "POST /path" for what isn't a GET. */
const ask = (url: string, ms: number) =>
  new Promise<number | null>((done) => {
    const at = performance.now();
    const [path, method = "GET"] = url.split(" ").reverse();
    const req = request({ host: "127.0.0.1", port, path, method, agent }, (res) => {
      res.resume();
      res.on("end", () => done(res.statusCode === 200 ? performance.now() - at : null));
    });
    req.setTimeout(ms, () => req.destroy());
    req.on("error", () => done(null));
    req.end();
  });

/** What has to be there whatever hangs. */
const ALWAYS = ["/", "/?mode=severe", "/settings", "/news?_rsc=x", "/_next/static/chunks/a.js", "/icon.svg", "/sw.js", "/api/health"];
/** The place search and the names of positions: the app has the answer, and who doesn't get it here asks another service. */
const PLACES = ["/api/places?q=norman%20ok&near=35%2C-97.5", "/api/places/names?square=180165"];
const NATIONAL = "/api/alerts?scope=national";
const [MAP, STORMS] = ["/api/hazards?sources=nws", "/api/storm-cells"];
const PLACE = "/api/alerts?lat=35.221&lon=-97.44";
const OWN = ["/api/posts?sort=nearby", "/api/auth/me", "/u/somebody", "POST /api/posts"];

describe.skipIf(!has)("Caddy's lanes", () => {
  beforeAll(async () => {
    await new Promise<void>((r) => void app.listen(0, "127.0.0.1", r));
    port = await free();
    const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
    const file = /\n\(app\) \{\n[\s\S]*?\n\}\nEOF\n/.exec(setup)![0].replace(/EOF\n$/, "");
    const config = [
      ["https://$APP_DOMAIN {", `http://127.0.0.1:${port} {`],
      ["\ttls internal\n", ""],
      ["$(echo $CF_RANGES) ${WATCHER_IP:+$WATCHER_IP}", ""],
      ["${WATCHER_IP:-}", ""],
      ["/var/lib/stormcentral/trouble", dir],
    ].reduce((text, [from, to]) => (expect(text).toContain(from), text.replace(from!, to!)), file);
    const { port: appPort } = app.address() as AddressInfo;
    writeFileSync(path.join(dir, "Caddyfile"), `{\n\tadmin off\n\tauto_https off\n}\n${config.replaceAll("127.0.0.1:3000", `127.0.0.1:${appPort}`)}`);
    caddy = spawn(CADDY, ["run", "--adapter", "caddyfile", "--config", path.join(dir, "Caddyfile")], { stdio: "ignore", env: { ...process.env, HOME: dir } });
    for (let i = 0; i < 40 && (await ask("/api/health", 500)) === null; i++) await new Promise((r) => setTimeout(r, 250));
  });
  afterAll(() => {
    caddy?.kill("SIGKILL");
    agent.destroy();
    app.closeAllConnections();
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ["a place's own warnings", (i: number) => `/api/alerts?lat=${i / 100}&lon=-97`, [NATIONAL, MAP, STORMS]],
    ["forecasters' notes and the like", (i: number) => `/api/forecaster-notes?lat=${i / 100}&lon=-97`, [NATIONAL, MAP, STORMS, PLACE]],
    ["single warnings' texts", (i: number) => `/api/alerts?id=urn:oid:${i}`, [NATIONAL, MAP, STORMS, PLACE]],
    ["the storm cells", (i: number) => `/api/storm-eta?lat=${i / 100}&lon=-97`, [NATIONAL, MAP]],
    ["the database", (i: number) => (i % 2 ? `/api/posts?cursor=${i}` : `/u/somebody${i}`), [NATIONAL, MAP, STORMS]],
    ["passwords", (i: number) => `POST /api/auth/${i % 2 ? "login" : "register"}?x=${i}`, [NATIONAL, MAP, STORMS, ...OWN]],
    ["the hazard map", (i: number) => `${MAP}&x=${i}`, [NATIONAL, STORMS]],
    [
      "questions dressed up as the national warnings",
      (i: number) => `/api/alerts?${[`scope=national&id=urn:oid:${i}`, `id=urn:oid:${i}&scope=national`, `scope=national&at=${i}`, `scope=national&id=${i}&at=${i}`, `scope=national&scope=national&id=${i}`, `sc%6Fpe=national&id=${i}`, `scope=n%61tional&%69d=${i}`][i % 7]}`,
      [NATIONAL, MAP, STORMS],
    ],
    ["the national warnings", () => NATIONAL, [MAP, STORMS]],
    ["place searches", (i: number) => `/api/places?q=x${i}`, [NATIONAL, MAP, STORMS, PLACE, ...OWN]],
  ])("hold up neither the pages nor the national warnings when %s hang", async (_what, url, also) => {
    const asks = Array.from({ length: 1_500 }, (_, i) => url(i));
    const slow = new Set(asks);
    hanging = (u) => slow.has(u) || slow.has(`POST ${u}`);
    const crowd = asks.map((u) => ask(u, 6_000));
    await expect.poll(() => held.size, { timeout: 5_000 }).toBeGreaterThanOrEqual(48);
    await new Promise((r) => setTimeout(r, 500));
    for (const wanted of [...ALWAYS, ...(url(0).startsWith("/api/places") ? [] : PLACES), ...also]) expect((await ask(wanted, 1_000)) ?? Infinity, wanted).toBeLessThan(1_000);
    hanging = () => false;
    for (const res of held) res.end();
    await Promise.all(crowd);
  });

  it("let few reports from the website through at a time, and hold up nothing else with them", async () => {
    hanging = (u) => u.startsWith("/api/issues?");
    const crowd = Array.from({ length: 300 }, (_, i) => ask(`POST /api/issues?x=${i}`, 5_000));
    await expect.poll(() => held.size, { timeout: 4_000 }).toBe(12);
    // The list of reports, too, and one's own.
    for (const wanted of [...ALWAYS, ...PLACES, ...OWN, NATIONAL, MAP, STORMS, PLACE, "/api/issues", "POST /api/issues/mine"]) expect((await ask(wanted, 1_000)) ?? Infinity, wanted).toBeLessThan(1_000);
    expect(held.size).toBe(12);
    hanging = () => false;
    for (const res of held) res.end();
    await Promise.all(crowd);
  });

  it("give what is wrong with the server to the watcher and the server itself, from a file, not from the app", async () => {
    writeFileSync(path.join(dir, "status"), "1798092000\ndisk\n");
    const res = await fetch(`http://127.0.0.1:${port}/trouble`);
    expect([res.status, await res.text()]).toEqual([200, "1798092000\ndisk\n"]);
    // No other file there, and nobody else: Cloudflare's addresses aren't among these.
    expect(await (await fetch(`http://127.0.0.1:${port}/status`)).text()).not.toContain("disk");
    expect(readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8")).toContain("\t@trouble {\n\t\tpath /trouble\n\t\tremote_ip 127.0.0.1/8 ::1 ${WATCHER_IP:-}\n\t}\n");
  });

  it("know the national warnings by just what the app asks for", () => {
    const asked = readFileSync(path.resolve(import.meta.dirname, "../src/hooks/queries.ts"), "utf8").match(/"\/api\/alerts\?scope=national[^"]*"/g)!;
    // (Our server is asked without "now": lib/api/http.ts, http.test.ts.)
    expect(new Set(asked.map((a) => a.replace("&now=1", "")))).toEqual(new Set([`"${NATIONAL}"`]));
  });

  it("let more people through to signing in than may stand in line there, so the rest are told so at once", () => {
    const lane = /reverse_proxy @signin [^{]*\{\s*import app (\d+)/.exec(readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8"));
    expect(Number(lane![1])).toBeGreaterThan(MAX_WAITING);
  });

  it("stop sending a request that crashes the app, and keep everybody else waiting until it's back", async () => {
    const crash = ask("/crash", 25_000);
    await expect.poll(() => crashed).toBe(1);
    const page = ask("/", 10_000);
    expect(await crash).toBeNull();
    expect(await page).toBeGreaterThan(1_000);
    // Once more when it went out on a connection used before: then a try counts as never sent. That can happen after each
    // restart (3 seconds here) while others' connections are there, but not once Caddy's 15 seconds are over.
    expect(crashed).toBeLessThanOrEqual(6);
    const last = crashed;
    await new Promise((r) => setTimeout(r, 4_000));
    expect(crashed).toBe(last);
  }, 40_000);
});
