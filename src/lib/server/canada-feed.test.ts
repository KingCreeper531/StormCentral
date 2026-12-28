import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { fileOf, HELD_FILE, keepListening, load, reader, readHeld, withHeld } from "./canada-feed";
import { canadaRegions } from "./canada-regions";
import { readCap } from "../feeds/canada-cap";

vi.mock("server-only", () => ({}));
const PATH = "20261225/WXO-DD/alerts/cap/20261225/CWHX/14/T_WDCN14_C_CWHX_202612251458_1114866559.cap";
const told = (path = `/${PATH}`, base = "https://dd.weather.gc.ca/") => `20261225T150505.123 ${base} ${path}`;

it("goes to Canada's own server for a warning file, whoever is named, and nowhere for anything else, a storm's own warning included", () => {
  expect(fileOf(told())).toBe(`https://dd.weather.gc.ca/${PATH}`);
  expect(fileOf(told(PATH, "http://example.com/"))).toBe(`https://dd.weather.gc.ca/${PATH}`);
  for (const other of ["", "x", told("/20261225/WXO-DD/radar/x.gif"), told("/20261228/WXO-DD/alerts/cap/20261228/LAND/03/T_ONCN00_C_LAND_202612280301_0615296639.cap"), told("/20261228/WXO-DD/alerts/cap/20261228/WATR/03/T_ONCN00_C_WATR_202612280301_0615296639.cap"), told("/../../etc/alerts/cap/20261225/CWHX/14/T_a.cap"), told(`/${PATH}?x=.cap`), told("https://example.com/alerts/cap/20261225/CWHX/14/T_a.cap")]) expect(fileOf(other)).toBeNull();
});

it("loads each file once, a few at a time, tries one that fails once more, and goes on after it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const early = { add: vi.fn(() => true), join: vi.fn() };
  const news = vi.fn();
  let [open, most] = [0, 0];
  const load = vi.fn(async (url: string) => {
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 2));
    open--;
    if (url.includes("_3.cap")) throw new Error("HTTP 404");
    return "<alert/>";
  });
  const read = reader(early as never, load, news, 1);
  for (let i = 0; i < 10; i++) for (let twice = 0; twice < 2; twice++) read(told(`/20261225/WXO-DD/alerts/cap/20261225/CWHX/14/T_X_${i}.cap`));
  await vi.waitFor(() => expect(news).toHaveBeenCalledTimes(9));
  expect(load).toHaveBeenCalledTimes(11);
  expect(most).toBeLessThanOrEqual(4);
});

it("stops reading what is larger than any warning, and follows nobody elsewhere", async () => {
  let sent = 0;
  const server = createServer((req, res) => {
    if (req.url === "/away") return void res.writeHead(302, { location: "/small" }).end();
    if (req.url === "/small") return void res.end("<alert/>");
    if (req.url === "/said") return void res.writeHead(200, { "content-length": "50000000" }).write("x");
    const more = () => {
      while (sent < 50e6 && !res.destroyed) {
        sent += 65_536;
        if (!res.write(Buffer.alloc(65_536, 120))) return void res.once("drain", more);
      }
      res.end();
    };
    more();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const at = (path: string) => load(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
  expect(await at("/small")).toBe("<alert/>");
  await expect(at("/away")).rejects.toThrow();
  await expect(at("/said")).rejects.toThrow("larger");
  await expect(at("/endless")).rejects.toThrow("larger");
  expect(sent).toBeLessThan(20e6);
  server.closeAllConnections();
  server.close();
});

it("knocks ever more seldom where it's let in and dropped, and soon after a connection that held", async () => {
  const [error, log] = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "log").mockImplementation(() => {})];
  const day = 24 * 3_600_000;
  const run = async (holds: number, lets = true) => {
    error.mockClear();
    log.mockClear();
    let [now, tries] = [0, 0];
    await keepListening(async (started) => {
      tries++;
      if (!lets) throw new Error("ECONNREFUSED");
      started();
      now += holds;
    }, async (ms) => void (now += ms), () => now > day, () => now);
    return { tries, lines: error.mock.calls.length + log.mock.calls.length };
  };
  const dropped = await run(100);
  expect(dropped.tries).toBeLessThan(310);
  expect(dropped.lines).toBeLessThanOrEqual(2);
  expect(await run(0, false)).toMatchObject({ lines: 1 });
  // Each held for an hour: back within seconds.
  expect((await run(3_600_000)).tries).toBeGreaterThan(22);
});

it("a server that starts between a file and the list goes on with the warning", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "canada-"));
  try {
    const now = Date.parse("2026-12-25T14:52:00Z");
    const regionOf = canadaRegions();
    const nothing = { features: [], asOf: "2026-12-25T14:52:00.000Z", partial: false, unread: 0 };
    const first = withHeld(dir, regionOf, now);
    first.add(readCap(readFileSync(new URL("../feeds/fixtures/canada-cap/rainfall-orange.cap", import.meta.url), "utf8")), now);
    const said = first.join(nothing, now);
    expect(said.features).toHaveLength(5);
    await vi.waitFor(() => expect(readHeld(dir)?.held).toHaveLength(5));
    expect(readdirSync(dir)).toEqual([HELD_FILE]);
    // Two minutes later a new one: the same warnings, under the same ids. Half a file is none.
    expect(withHeld(dir, regionOf, now + 120_000).join(nothing, now + 120_000)).toEqual(said);
    writeFileSync(path.join(dir, HELD_FILE), '{"held":[{"id":');
    expect(withHeld(dir, regionOf, now).join(nothing, now)).toBe(nothing);
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeFileSync(path.join(dir, HELD_FILE), '{"held":[7,null],"ended":[]}');
    expect(withHeld(dir, regionOf, now).join(nothing, now)).toBe(nothing);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
