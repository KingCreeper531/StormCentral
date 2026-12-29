import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pushMode, pushMost, pushWeb } from "../src/lib/server/push/keys";

/** The part of vps/setup.sh that makes the keys for warnings on closed phones, run for real. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const part = setup.slice(setup.indexOf("  # Warnings for closed phones: the keys"), setup.indexOf("  # The user's own from the start"));

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-push-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(process.platform !== "linux")("vps/setup.sh's keys for warnings on closed phones", () => {
  // As a server has it, not whoever runs the tests: with NODE_USE_ENV_PROXY, say, node has a word to add, and nothing may be said here.
  const SERVER = { PATH: process.env.PATH, LC_ALL: "C" } as unknown as NodeJS.ProcessEnv;

  it("are made once, belong together, are never shown, and start nothing by themselves", () => {
    const file = path.join(dir, "app.env");
    writeFileSync(file, "DATABASE_URL=x\n", { mode: 0o600 });
    const run = () => {
      const { status, stdout, stderr } = spawnSync("bash", ["-c", `set -euo pipefail\nAPP_ENV=${file}\n${part}`], { encoding: "utf8", env: SERVER });
      expect([status, stdout, stderr]).toEqual([0, "", ""]);
      return readFileSync(file, "utf8");
    };
    const first = run();
    const env = Object.fromEntries(first.trim().split("\n").map((line) => line.split("=") as [string, string]));
    expect(Object.keys(env)).toEqual(["DATABASE_URL", "PUSH_PUBLIC_KEY", "PUSH_PRIVATE_KEY", "PUSH_WATCH", "PUSH_WEB", "PUSH_MAX_PHONES"]);
    expect([pushMode(env), pushMost(env), pushWeb(env)]).toEqual(["off", 50, false]);
    // Sending to the Android app alone doesn't open it to browsers.
    expect([pushWeb({ ...env, PUSH_WATCH: "send" }), pushWeb({ ...env, PUSH_WATCH: "send", PUSH_WEB: "on" })]).toEqual([false, true]);
    expect(statSync(file).mode & 0o077).toBe(0);
    // The next update keeps them, and what the owner chose since.
    const chosen = first.replace("PUSH_WATCH=off", "PUSH_WATCH=send").replace("PHONES=50", "PHONES=200");
    writeFileSync(file, chosen);
    expect(run()).toBe(chosen);
  });

  it("outlive an update: what phones were told is kept outside the app's own folder", () => {
    expect(setup).toMatch(/^StateDirectory=stormcentral-push$/m);
  });
});
