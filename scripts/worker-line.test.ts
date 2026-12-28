import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The codes by which the app's server and the second one learn of each other (vps/line.sh), made and read by the scripts' own lines. */
const file = (name: string) => readFileSync(path.resolve(import.meta.dirname, "../vps", name), "utf8");
const reader = (name: string) => {
  const s = file(name);
  const a = s.indexOf("# What a server's code says");
  return s.slice(a, s.indexOf("\n}\n", s.indexOf("read_code() {")) + 3);
};
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJWAQEDECxMU/34KTf6kakW4RGYMKTAVf6R9Xu0JQ6/o";
const bash = (script: string) => spawnSync("bash", ["-c", `set -uo pipefail\n${file("line.sh")}\n${reader("worker.sh")}\n${script}`], { encoding: "utf8" });
const make = (kind: string, ip = "203.0.113.9", port = 22) => bash(`make_code ${kind} ${ip} ${port} "${KEY} root@v220"`).stdout.trim();
const read = (kind: string, code: string) => bash(`read_code ${kind} "$(printf %b ${JSON.stringify(JSON.stringify(code).slice(1, -1))})" && echo "$CODE_IP $CODE_PORT $CODE_KEY"`).stdout.trim();

describe.skipIf(process.platform !== "linux")("the code of a server", () => {
  it("is read the same way by both scripts", () => {
    expect(reader("setup.sh").length).toBeGreaterThan(1_000);
    expect(reader("setup.sh")).toBe(reader("worker.sh"));
  });

  it("is one word of 72 characters, and says address, port and key", () => {
    const code = make("W", "255.0.10.1", 2222);
    expect(code).toMatch(/^SCW[A-Z2-7]{69}$/);
    expect(read("W", code)).toBe(`255.0.10.1 2222 ${KEY}`);
    // As it comes out of a window: with spaces around it, broken in two, in quotes.
    expect(read("W", `  ${code.slice(0, 40)}\n${code.slice(40)}  `)).toBe(`255.0.10.1 2222 ${KEY}`);
    expect(read("W", `'${code.toLowerCase()}'`)).toBe(`255.0.10.1 2222 ${KEY}`);
  });

  it("is refused in plain words when something is wrong with it", () => {
    const code = make("W");
    expect(read("A", code)).toContain("the code of this server itself");
    expect(read("W", code.slice(0, 50))).toBe("The code isn't whole: it has 50 letters and numbers, and 72 are needed. Copy it again from its beginning to its end.");
    expect(read("W", "yes")).toContain("isn't a server's code");
    const other = (c: string) => (c === "A" ? "B" : "A");
    for (const i of [3, 12, 40, 70, 71]) expect(read("W", code.slice(0, i) + other(code[i]!) + code.slice(i + 1)), String(i)).toContain("a letter is wrong");
    // The app's code with the other letter in front isn't the second server's.
    expect(read("W", `SCW${make("A").slice(3)}`)).toContain("a letter is wrong");
  });

  it("isn't made of a key that isn't one", () => {
    expect(bash('make_code W 203.0.113.9 22 "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQ== x"').status).toBe(1);
  });
});
