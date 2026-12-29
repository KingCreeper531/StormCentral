import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-trouble-"));
process.env.TROUBLE_DIR = dir;
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const { serverState, watchServer } = await import("./own-trouble");

const NOW = 1_798_549_000_000;
const MINUTE = 60_000;
let now = NOW;
/** It's noted once a minute, for so many minutes. The last answer. */
function noted(notes: string[], minutes: number, end = "\n") {
  for (let i = 0; i < minutes; i++) {
    now += MINUTE;
    writeFileSync(path.join(dir, "status"), `${[now / 1000, ...notes].join("\n")}${end}`);
    if (i < minutes - 1) serverState(now);
  }
  return serverState(now);
}
beforeEach(() => void noted([], 1));

it("says whether our server needs a look, and not what for", () => {
  expect(noted([], 1)).toBe("well");
  for (const [t, minutes] of [["memory", 15], ["disk", 15], ["build", 130]] as const) {
    // It may pass by itself.
    expect([t, noted([t], minutes)]).toEqual([t, undefined]);
    expect([t, noted([t], 1)]).toEqual([t, "look"]);
    expect([t, noted([], 1)]).toEqual([t, "well"]);
  }
  // As it's written over the old one on a full disk.
  expect(noted(["forecast", "disk"], 16, "\n".repeat(150))).toBe("look");
  // The forecast stands elsewhere.
  expect(noted(["forecast", "forecast-line", "forecast-old"], 200)).toBe("well");
});

it("counts anew after a break", () => {
  noted(["memory"], 10);
  noted([], 1);
  expect(noted(["memory"], 10)).toBeUndefined();
  // Another one doesn't go on with its time.
  expect(noted(["disk"], 10)).toBeUndefined();
});

it("says nothing when what was noted is old, or can't be read", () => {
  noted(["disk"], 20);
  expect(serverState(now + 14 * MINUTE)).toBe("look");
  expect(serverState(now + 16 * MINUTE)).toBeUndefined();
  noted(["disk"], 20);
  expect(serverState(now - 16 * MINUTE)).toBeUndefined();
  for (const text of ["", "disk\n", "\n\n\n", "<html>"]) {
    writeFileSync(path.join(dir, "status"), text);
    expect(serverState(now)).toBeUndefined();
  }
  rmSync(path.join(dir, "status"));
  expect(serverState(now)).toBeUndefined();
});

it("knows for how long, though nobody asked meanwhile", () => {
  vi.useFakeTimers({ now });
  watchServer();
  for (let i = 0; i < 16; i++) {
    writeFileSync(path.join(dir, "status"), `${Date.now() / 1000}\ndisk\n`);
    vi.advanceTimersByTime(MINUTE);
  }
  expect(serverState()).toBe("look");
  vi.useRealTimers();
});
