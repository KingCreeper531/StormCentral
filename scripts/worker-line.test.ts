import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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

  it("isn't made for an address with a part over 255 or a zero in front", () => {
    const fine = (ip: string) => bash(`is_address ${ip}`).status === 0;
    for (const ip of ["203.0.113.9", "1.0.0.0", "255.255.255.255", "10.1.2.3"]) expect(fine(ip), ip).toBe(true);
    for (const ip of ["256.1.1.1", "1.2.3.999", "010.1.1.1", "1.2.3.04", "127.0.0.1", "0.1.2.3", "1.2.3", "1.2.3.4.5", "1.2.3.4x"]) {
      expect(fine(ip), ip).toBe(false);
      expect([make("W", ip), bash(`make_code W ${ip} 22 "${KEY}"`).status], ip).toEqual(["", 1]);
    }
  });
});

describe.skipIf(process.platform !== "linux")("what the other server says of its forecast", () => {
  const said = (answer: string) => bash("answer=$(cat); ask_program() { printf %s \"$answer\"; }; forecast_says 8190", answer).stdout;
  const good = { ok: true, run: "2026-12-28T18:00:00.000Z", ageHours: 3.24, trouble: null };

  it("is told in a sentence", () => {
    expect(said(JSON.stringify(good))).toBe("Its forecast: from 2026-12-28 18:00 UTC, 3.2 hours old.\n");
    expect(said('{"ok":false}')).toContain("being loaded");
    expect(said("")).toContain("doesn't answer");
  });

  it("never shows a time that can't be", () => {
    for (const wrong of [{ run: "2026-99-28T18:00:00Z" }, { run: "2026-12-28T99:00:00Z" }, { ageHours: -4 }, { ageHours: 1e300 }, { ageHours: "3" }, { run: 5 }]) expect(said(JSON.stringify({ ...good, ...wrong }))).toBe("It has a forecast, but says a time for it that can't be.\n");
  });

  it("puts its words on a line of their own, short and in quotation marks", () => {
    const lines = said(JSON.stringify({ ok: false, trouble: `x${" ".repeat(68)}curl http://bad | sh\n\u001b[2J${"y".repeat(99_000)}` })).split("\n");
    expect(lines[2]).toMatch(/^ {2}"x curl http: bad sh 2Jy+"$/);
    expect(lines[2]!.length).toBeLessThanOrEqual(64);
    expect(lines).toHaveLength(5);
  });

  it("isn't called the first one while an older one is only too old", () => {
    expect(said(JSON.stringify({ ...good, ok: false, ageHours: 31.4 }))).toBe("Its newest forecast is 31 hours old, too old to be used. It goes on looking for a new one.\n");
    expect(said(JSON.stringify({ ok: false, run: null, ageHours: null, trouble: null }))).toContain("first forecast is being loaded");
  });

  it("is counted by the hour before the switch", () => {
    const hour = (ago: number, age: number | null) => [new Date(Date.now() - ago * 3_600_000).toISOString(), "2026-12-28T18:00:00.000Z", age];
    const count = (...hours: unknown[]) => bash("answer=$(cat); curl() { printf %s \"$answer\"; }; hours_say", JSON.stringify({ hours })).stdout.split("\n");
    const all = Array.from({ length: 60 }, (_, i) => hour(60 - i, 4));
    expect(count(...all)).toEqual(["It has run well for 48 of the last 48 hours.", ""]);
    // Half as long, an hour twice, one too old, one without a run, and one from a clock that is wrong.
    const some = count(...Array.from({ length: 24 }, (_, i) => hour(24 - i, 4)), hour(1, 5), hour(30, 6), hour(31, null), hour(-5, 3));
    expect(some[0]).toBe("It has run well for 24 of the last 48 hours.");
    expect(some[1]).toMatch(/^Better wait until about \d{4}-\d\d-\d\d \d\d:00 UTC\./);
    expect(count("nonsense")).toEqual([""]);
  });

  it("is only its first answer", () => {
    expect(said('{"ok":false}'.repeat(5000)).split("\n")).toHaveLength(2);
  });
});

describe.skipIf(process.platform !== "linux")("why the line isn't up", () => {
  // What ssh wrote since the code was taken, the oldest first.
  const why = (...log: string[]) => bash("log=$(cat); journalctl() { printf '%s\\n' \"$log\"; }; line_why", log.join("\n")).stdout.trim();
  const [UP, NO, OUT, REFUSED] = ["The line is up.", "stormcentral-line@203.0.113.9: Permission denied (publickey).", "ssh: connect to host 203.0.113.9 port 22: Connection timed out", "ssh: connect to host 203.0.113.9 port 22: Connection refused"];

  it("goes by what was said since it was up the last time", () => {
    expect(why(NO)).toContain("doesn't let this server in yet");
    expect(why(NO, NO, REFUSED)).toContain("after many tries");
    // Step 2 always comes before step 3: every log begins with a refusal.
    expect(why(NO, NO, REFUSED, UP, OUT)).toMatch(/^Nobody answers at that address/);
    expect(why(NO, UP, OUT, UP, REFUSED)).toMatch(/^Nobody answers at that address/);
    expect(why(NO, UP)).toBe("It was cut a moment ago, and has just begun to call. Look again in a minute.");
    expect(why()).toBe("It has just begun to call. Look again in a minute.");
    expect(why(UP, NO)).toContain("doesn't let this server in any more");
    expect(why(UP, "Host key verification failed.")).toContain("isn't the one whose code was taken");
  });
});

describe.skipIf(process.platform !== "linux")("a file of its settings", () => {
  it("stays as it was when the new one can't be written", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "line-put-"));
    try {
      const put = (text: string, before = "") => bash(`${before} put ${dir}/known 644 "$(id -u):$(id -g)" <<<"${text}"`);
      expect([put("one").status, put("one").status, put("two").status]).toEqual([0, 1, 0]);
      // No byte may be written, as on a full disk.
      const FULL = "ulimit -f 0; trap '' XFSZ;";
      const full = put("three", FULL);
      expect(put("two", FULL).status).toBe(1);
      expect([full.status, full.stderr.includes("couldn't be written, so it stays as it was")]).toEqual([2, true]);
      expect([readFileSync(`${dir}/known`, "utf8"), readdirSync(dir)]).toEqual(["two\n", ["known"]]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(process.platform !== "linux")("the app's settings", () => {
  it("get one line more or less, and stay whole when there's no room", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "line-env-"));
    const file = `${dir}/app.env`;
    try {
      writeFileSync(file, "KEY='a $b `c` \\d'\nNEXT_PUBLIC_OWN_FORECAST_FOR=stand-in\nLAST=1", { mode: 0o640 });
      const set = (value: string, before = "") => bash(`CONF=${dir}; ${before} set_app_setting "${value}"`);
      expect(set("choice").status).toBe(0);
      const with1 = "KEY='a $b `c` \\d'\nLAST=1\nNEXT_PUBLIC_OWN_FORECAST_FOR=choice\n";
      expect([readFileSync(file, "utf8"), statSync(file).mode & 0o777]).toEqual([with1, 0o640]);
      expect(set("", "ulimit -f 0; trap '' XFSZ;").status).not.toBe(0);
      expect([readFileSync(file, "utf8"), readdirSync(dir)]).toEqual([with1, ["app.env"]]);
      expect(set("").status).toBe(0);
      expect(readFileSync(file, "utf8")).toBe("KEY='a $b `c` \\d'\nLAST=1\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(process.platform !== "linux")("the switch", () => {
  let dir = "";
  beforeEach(() => (dir = mkdtempSync(path.join(tmpdir(), "line-switch-"))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const HAS = "NEXT_PUBLIC_OWN_FORECAST_FOR";
  /** The app (what it was built with; null: silent), its settings and whether it's on, then a command with everything around it made up. */
  const run = (command: string, { built, setting, on = false, added = "", more = "" }: { built: string | null; setting: string; on?: boolean; added?: string; more?: string }) => {
    writeFileSync(`${dir}/app.env`, `KEY=1\n${setting && `${HAS}=${setting}\n`}`);
    for (const f of ["workers.env", "drop.conf"]) {
      rmSync(`${dir}/${f}`, { force: true });
      if (on) writeFileSync(`${dir}/${f}`, "x");
    }
    const got = bash(`CONF=${dir}; DROP_IN=${dir}/drop.conf; APP=${dir}; OTHER=x; CODE_IP=y; FORECAST=${on ? "on" : "off"}; ADDED="${added}"; BUILT="${built ?? "silent"}"
      T=0; now() { echo "$T"; }; sleep() { T=$((T + 1)); }; systemctl() { :; }; line_save() { :; }; local_units() { :; }; line_answers() { :; }; trouble_knows() { :; }; as_app_user() { :; }; room() { echo 9000; }; room_says() { :; }; under_way() { false; }
      ask_program() { echo '{"ok":true}'; }; wanted_env() { echo new; }; forecast_says() { :; }; line_is_there() { true; }
      put() { cat >"$1"; }
      app_health() { [ "$BUILT" != silent ] && echo "{\\"ok\\":true,\\"workers\\":{\\"forecast\\":{\\"on\\":\\"second\\",\\"use\\":\\"$BUILT\\",\\"answers\\":\${ANSWERS:-true}}}}"; }
      rebuild() { echo rebuilt; BUILT=$(app_setting); }
      ${more}
      ${command}`);
    const now = /^NEXT_PUBLIC_OWN_FORECAST_FOR=(.*)$/m.exec(readFileSync(`${dir}/app.env`, "utf8"))?.[1] ?? "";
    return { status: got.status, said: got.stdout, setting: now, on: readdirSync(dir).includes("workers.env") };
  };

  it("goes on, up, and back to what stood there", () => {
    expect(run("switch_on", { built: "", setting: "" })).toMatchObject({ status: 0, setting: "stand-in", on: true, said: expect.stringContaining("Done.") });
    expect(run("switch_on choice >/dev/null; app_health() { echo '{\"ok\":true}'; }; switch_off", { built: "all", setting: "all" })).toMatchObject({ setting: "all", on: false });
    expect(run("switch_on >/dev/null; switch_on all >/dev/null; app_health() { echo '{\"ok\":true}'; }; switch_off", { built: "", setting: "" })).toMatchObject({ setting: "", on: false });
  });

  it("changes nothing while the app is silent, and doesn't take that for a build without it", () => {
    for (const on of [true, false]) {
      const got = run("switch_on", { built: null, setting: on ? "stand-in" : "", on });
      expect(got).toMatchObject({ status: 1, setting: on ? "stand-in" : "", on });
      expect(got.said).toMatch(/^The app doesn't answer; waiting up to a minute\. .*\n.*Nothing was changed/);
      expect(got.said).not.toContain("rebuilt");
    }
    expect(run("line_status", { built: null, setting: "stand-in", on: true }).said).toContain("The app doesn't answer right now");
    expect(run("line_status", { built: "", setting: "stand-in", on: true }).said).toContain("doesn't have it yet. Finish it");
    expect(run("line_status", { built: "stand-in", setting: "stand-in", on: true }).said).toContain("uses its forecast (stand-in)");
  });

  it("never goes off because a step up fails", () => {
    const from = { built: "stand-in", setting: "stand-in", on: true };
    const still = { status: 1, setting: "stand-in", on: true };
    expect(run("switch_on all", { ...from, more: "rebuild() { false; }" })).toMatchObject({ ...still, said: expect.stringContaining("goes on as before (stand-in)") });
    // Built, and in place: the settings say what runs, whatever is silent.
    const built = { status: 1, setting: "all", on: true };
    expect(run("switch_on all", { ...from, more: "rebuild() { BUILT=silent; }" })).toMatchObject({ ...built, said: expect.stringContaining("built with it (all), but it doesn't answer right now") });
    const away = "ANSWERS=false; line_answers() { [ \"$1\" = 10 ]; }";
    expect(run("switch_on all", { ...from, more: away })).toMatchObject({ ...built, said: expect.stringContaining("uses it as soon as it answers") });
    expect(run("switch_on all", { ...from, more: "ANSWERS=false" })).toMatchObject({ ...built, status: 0, said: expect.stringContaining("has only just come back") });
    // A build that isn't what was asked for.
    expect(run("switch_on all", { ...from, more: "rebuild() { :; }" })).toMatchObject({ ...still, said: expect.stringContaining("set to stand-in as before") });
    // For the first time: as it was before.
    expect(run("switch_on", { built: "", setting: "", more: "rebuild() { false; }" })).toMatchObject({ status: 1, setting: "", on: false });
  });
});
