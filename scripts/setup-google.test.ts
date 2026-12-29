import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** The question for Google's keys in vps/setup.sh, asked for real; the terminal is a pipe. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const between = (from: string, to: string) => setup.slice(setup.indexOf(from), setup.indexOf(to, setup.indexOf(from)));
const part = between("ask() {", "is_ipv4()") + between("bare() {", "# What's wrong with a settings file's") + between("  google_keys() {", "  # The Pro data server on this server");
const ID = "123-abc.apps.googleusercontent.com";

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-google-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function answer(before: string, ...lines: string[]) {
  const file = path.join(dir, "app.env");
  writeFileSync(file, before, { mode: 0o600 });
  const script = `set -euo pipefail\nexec < <(cat)\nwarn() { echo "$*" >&2; }\nAPP_ENV=${file}\n${part.replaceAll(">/dev/tty", ">&2").replaceAll("/dev/tty", "/dev/stdin")}`;
  const { status, stdout, stderr } = spawnSync("bash", ["-c", script], { input: lines.map((l) => `${l}\n`).join(""), encoding: "utf8" });
  expect(status, stderr).toBe(0);
  expect(stdout + stderr).not.toContain("GOCSPX");
  expect(statSync(file).mode & 0o077).toBe(0);
  return { file: readFileSync(file, "utf8"), said: stderr };
}

describe.skipIf(process.platform !== "linux")("vps/setup.sh's question for Google's keys", () => {
  const plain = "DATABASE_URL=x\n";
  const on = `${plain}GOOGLE_CLIENT_ID=${ID}\nGOOGLE_CLIENT_SECRET=GOCSPX-one_1\n`;
  it("leaves everything as it is on Enter, on or off", () => {
    expect(answer(plain, "").file).toBe(plain);
    expect(answer(on, "").file).toBe(on);
  });
  it("saves both, in place of the old ones, and takes them away", () => {
    expect(answer(plain, ` "${ID}" `, "GOCSPX-one_1").file).toBe(on);
    expect(answer(on, `9-new.apps.googleusercontent.com`, "GOCSPX-two").file).toBe(`${plain}GOOGLE_CLIENT_ID=9-new.apps.googleusercontent.com\nGOOGLE_CLIENT_SECRET=GOCSPX-two\n`);
    expect(answer(on, "none").file).toBe(plain);
  });
  it("saves nothing that can't be right", () => {
    expect(answer(on, "my client").file).toBe(on);
    const { file, said } = answer(on, `9-new.apps.googleusercontent.com`, "");
    expect(file).toBe(on);
    expect(said).toMatch(/Nothing changed/);
  });
});
