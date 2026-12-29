import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The codes by which the app's server and the second one learn of each other (vps/line.sh), made and read by its own lines. */
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJWAQEDECxMU/34KTf6kakW4RGYMKTAVf6R9Xu0JQ6/o";
const bash = (script: string, input = "") => spawnSync("bash", ["-c", `set -uo pipefail\n. ${path.resolve(import.meta.dirname, "../vps/line.sh")}\n${script}`], { encoding: "utf8", input });
const make = (kind: string, ip = "203.0.113.9", port = 22) => bash(`make_code ${kind} ${ip} ${port} "${KEY} root@v220"`).stdout.trim();
const read = (kind: string, code: string) => bash(`read_code ${kind} "$(printf %b ${JSON.stringify(JSON.stringify(code).slice(1, -1))})" && echo "$CODE_IP $CODE_PORT $CODE_KEY"`).stdout.trim();

describe.skipIf(process.platform !== "linux")("the code of a server", () => {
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

  const find = (kind: string, text: string) => bash(`find_code ${kind} "$(cat)" && echo "$CODE_IP"`, text).stdout.trim();
  it("is found in whatever was pasted around it", () => {
    const [w, a] = [make("W"), make("A", "198.51.100.7")];
    const around = [`> ${w}`, `This server's code, for the app's server (it's no secret):\n\n${w}\n\nNow on the app's server.`, `${w}${w}`, `${w}\n${w}`, `\n\n  ${w.slice(0, 30)}\n${w.slice(30)}\n`, `${a}\n${w}`, `root@v220:~# ${w}`];
    for (const text of around) expect(find("W", text), text).toBe("203.0.113.9");
    expect(find("A", `${w} ${a}`)).toBe("198.51.100.7");
    expect(find("A", `Here: ${w}`)).toContain("the code of this server itself");
    expect(find("W", `This server's code: ${w.slice(0, 50)}`)).toContain("it has 50 letters");
    expect(find("W", "SCHOOL")).toContain("isn't a server's code");
  });

  it("is only made for an address that others can call", () => {
    const at = (env: string, ip = "") => bash(`CONF=/nowhere; own_ip() { echo "${ip}"; }; ${env} my_address`);
    expect(at("", "203.0.113.9").stdout.trim()).toBe("203.0.113.9");
    for (const ip of ["", "0.0.0.0", "10.1.2.3", "127.0.0.1", "172.17.0.2", "192.168.1.5", "169.254.1.1", "100.64.0.1", "224.0.0.1"]) {
      const got = at("", ip);
      expect([got.status, got.stdout], ip).toEqual([1, ""]);
      expect(got.stderr).toContain("stormcentral-line address 203.0.113.9");
    }
    for (const ip of ["172.15.0.1", "172.32.0.1", "100.63.0.1", "100.128.0.1", "11.0.0.1", "223.1.1.1"]) expect(at("", ip).stdout.trim()).toBe(ip);
    // Told by the owner: as it was told.
    expect(at("ADDRESS=10.1.2.3", "").stdout.trim()).toBe("10.1.2.3");
  });

  it("isn't made of a key that isn't one", () => {
    expect(bash('make_code W 203.0.113.9 22 "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAAAgQ== x"').status).toBe(1);
  });
});
