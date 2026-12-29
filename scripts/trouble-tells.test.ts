import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** vps/trouble.sh and vps/trouble-tells.sh, run for real; the app server and ntfy.sh are a few lines of shell. */
const script = (name: string) => path.resolve(import.meta.dirname, "../vps", name);
const NOW = Date.UTC(2026, 11, 24, 0, 5) / 1000;
let dir: string;
let minute: number;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "trouble-"));
  minute = 0;
  mkdirSync(path.join(dir, "bin"));
  // What it sends lands in `sent`; without `ntfy` there, it isn't taken.
  writeFileSync(
    path.join(dir, "bin/curl"),
    `#!/bin/bash
echo "$*" >>"$DIR/args"
said="$*"
for a in "$@"; do case "$a" in /dev/fd/*) said+=" $(cat "$a")" ;; esac; done
case "$said" in
  *ntfy.sh*) while [ $# -gt 0 ]; do if [ "$1" = -d ]; then echo "$2" >>"$DIR/sent"; fi; shift; done; [ ! -f "$DIR/ntfy-down" ] ;;
  */api/health) [ -s "$DIR/health" ] && cat "$DIR/health" ;;
  */status) [ -f "$DIR/forecast" ] && cat "$DIR/forecast" ;;
  */trouble) [ -s "$DIR/trouble" ] && cat "$DIR/trouble" ;;
esac
`,
  );
  chmodSync(path.join(dir, "bin/curl"), 0o755);
  writeFileSync(path.join(dir, "env"), "APP_DOMAIN=app.test\nAPP_IP=192.0.2.1\nNTFY_TOPIC=the-topic\n");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Server {
  weather?: string;
  clock?: unknown;
  mail?: string;
  notes?: string[] | null;
  down?: boolean;
}
/** What was told in these minutes, with the server like this. */
function told(minutes: number, { weather = "answering", clock = "right", mail, notes = [], down = false }: Server = {}): string[] {
  const out: string[] = [];
  for (let i = 0; i < minutes; i++, minute++) {
    const now = NOW + minute * 60;
    writeFileSync(path.join(dir, "health"), down ? "" : JSON.stringify({ ok: true, clock, weather, mail }));
    writeFileSync(path.join(dir, "trouble"), down || !notes ? "" : [now - 20, ...notes, ""].join("\n"));
    writeFileSync(path.join(dir, "sent"), "");
    const env = { ...process.env, PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, DIR: dir, FAILOVER_ENV: path.join(dir, "env"), TELLS_DIR: path.join(dir, "state"), NOW: String(now) };
    const run = spawnSync("bash", [script("trouble-tells.sh")], { env, encoding: "utf8" });
    expect([run.status, run.stderr]).toEqual([0, ""]);
    const sent = readFileSync(path.join(dir, "sent"), "utf8").trim();
    if (sent) out.push(sent);
  }
  return out;
}

describe.skipIf(process.platform !== "linux")("trouble on the app server", () => {
  it("is told once when it starts and once when it's over", () => {
    expect(told(3)).toEqual([]);
    expect(told(8, { weather: "silent" })).toEqual([expect.stringContaining("hasn't answered our server for 5 minutes")]);
    expect(told(15)).toEqual(["The weather service answers again."]);
    expect(told(5)).toEqual([]);
    // Other users of the server can list the processes: the topic isn't there.
    expect(readFileSync(path.join(dir, "args"), "utf8")).not.toContain("the-topic");
  }, 60_000);

  it("is told together, after a few minutes, and with how wrong the clock is", () => {
    const bad = { clock: { offBySeconds: -7200 }, notes: ["memory", "disk"] };
    expect(told(4, bad)).toEqual([]);
    const [text, ...more] = told(10, bad);
    expect(more).toEqual([]);
    expect(text).toMatch(/wrong by 7200 seconds[\s\S]*short of memory[\s\S]*over 90 %/);
    expect(told(12)).toEqual([expect.stringMatching(/clock is right again\.\n.*enough memory again\.\n.*has room again\./)]);
  }, 60_000);

  it("says that our mails are refused, and that they go out again", () => {
    expect(told(3, { mail: "sending" })).toEqual([]);
    expect(told(5, { mail: "refused" })).toEqual([expect.stringMatching(/refused more than three mails[\s\S]*passwords still work/)]);
    // An app from before there was this, or one without a mailbox, says nothing of it.
    expect(told(12)).toEqual([]);
    // Started again, it doesn't know until one has gone out: for days that's no news, and nor is it when they're refused still.
    expect(told(30)).toEqual([]);
    expect(told(5, { mail: "refused" })).toEqual([]);
    expect(told(12, { mail: "sending" })).toEqual(["Our mails go out again."]);
  }, 60_000);

  it("isn't told for a moment's trouble, nor again for one that comes and goes", () => {
    for (let i = 0; i < 3; i++) {
      expect(told(4, { notes: ["memory"] })).toEqual([]);
      expect(told(2)).toEqual([]);
    }
    expect(told(6, { notes: ["memory"] })).toHaveLength(1);
    expect(told(11)).toHaveLength(1);
    expect(told(8, { notes: ["memory"] })).toEqual([]);
  }, 60_000);

  it("isn't over because the server can't be asked, or was set up before there was this", () => {
    expect(told(1, { notes: ["build"] })).toEqual([expect.stringContaining("wouldn't build or start")]);
    expect(told(12, { down: true })).toEqual([]);
    expect(told(12, { notes: null })).toEqual([]);
    expect(told(12)).toEqual(["The app is up to date again."]);
  }, 60_000);

  it("is told in four messages a day at most", () => {
    const one = [{ weather: "silent" }, { notes: ["build"] }, { weather: "refusing" }, { notes: ["disk"] }, { notes: ["memory"] }];
    // (Those that say something is over come besides.)
    const texts = one.flatMap((server) => told(6, server)).filter((text) => !/ again\.$|no longer/.test(text));
    expect(texts).toHaveLength(4);
    expect(texts[3]).toContain("the last new trouble told today");
  }, 60_000);

  it("is tried again the next minute when it couldn't be sent, and never sent without a topic", () => {
    writeFileSync(path.join(dir, "ntfy-down"), "");
    expect(told(2, { notes: ["build"] })).toHaveLength(2);
    rmSync(path.join(dir, "ntfy-down"));
    expect(told(3, { notes: ["build"] })).toHaveLength(1);
    writeFileSync(path.join(dir, "env"), "APP_DOMAIN=app.test\nAPP_IP=192.0.2.1\nNTFY_TOPIC=\n");
    expect(told(12, { notes: ["disk"] })).toEqual([]);
  }, 60_000);

  it.each([["empty", ""], ["full of something else", "x y\n"]])("is told also when the watcher's own files are %s", (_, left) => {
    mkdirSync(path.join(dir, "state"));
    for (const f of ["disk.seen", "disk.gone", "disk.last", "weather-silent.last", "day"]) writeFileSync(path.join(dir, "state", f), left);
    expect(told(6, { weather: "silent", notes: ["disk"] })).toEqual([expect.stringContaining("hasn't answered"), expect.stringContaining("over 90 %")]);
  });

  it("tells of our own forecast only where it's installed, and gives it time to try again", () => {
    const there = (what: string, minutes: number) => writeFileSync(path.join(dir, "state", `${what}.seen`), String(minutes));
    expect(told(1, { notes: ["forecast", "forecast-old"] })).toEqual([]);
    there("forecast-old", 87);
    expect(told(2, { notes: ["forecast", "forecast-old"] })).toEqual([]);
    expect(told(2, { notes: ["forecast", "forecast-old"] })).toEqual([expect.stringContaining("no data from the last 9 hours")]);
    // Taken off the server: not over, and nothing to tell.
    expect(told(3)).toEqual([]);
    expect(told(11, { notes: ["forecast", "forecast-load"] })).toEqual(["Our own forecast has recent data again."]);
    there("forecast-load", 38);
    expect(told(3, { notes: ["forecast", "forecast-load"] })).toEqual([expect.stringContaining("has failed for over half an hour")]);
    expect(told(11, { notes: ["forecast"] })).toEqual(["Our own forecast loads again."]);
    expect(told(14, { notes: ["forecast", "forecast-line"] })).toEqual([]);
    expect(told(1, { notes: ["forecast", "forecast-line"] })).toEqual([expect.stringContaining("Nothing has come from the second server")]);
    expect(told(11, { notes: ["forecast"] })).toEqual([expect.stringContaining("answers again")]);
  });

  it("doesn't call our own forecast well again because the line to it is down", () => {
    const [bad, down] = [["forecast", "forecast-old", "forecast-load"], ["forecast", "forecast-line", "forecast-old"]];
    const first = told(95, { notes: bad });
    expect(first).toHaveLength(2);
    expect(told(200, { notes: down })).toEqual([expect.stringContaining("Nothing has come from the second server")]);
    // Back, and as bad as before: only the line is well again.
    expect(told(30, { notes: bad })).toEqual(["The second server answers again."]);
    expect(told(11, { notes: ["forecast"] })).toEqual(["Our own forecast has recent data again.\nOur own forecast loads again."]);
  }, 60_000);

  it("is noted on the app server: memory, disk and a version that wouldn't build", () => {
    const [app, out] = [path.join(dir, "app"), path.join(dir, "out")];
    mkdirSync(app);
    const note = (free: number, use: number) => {
      writeFileSync(path.join(dir, "meminfo"), `MemTotal: 4000000 kB\nMemFree: 1 kB\nMemAvailable: ${free} kB\n`);
      writeFileSync(path.join(dir, "bin/df"), `#!/bin/bash\necho "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/x 100 ${use} 1 ${use}% /"\n`);
      chmodSync(path.join(dir, "bin/df"), 0o755);
      const env = { ...process.env, PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, APP: app, TROUBLE_DIR: out, MEMINFO: path.join(dir, "meminfo"), DIR: dir, FORECAST_UNIT: path.join(dir, "unit"), WORKERS: path.join(dir, "workers.env") };
      expect(spawnSync("bash", [script("trouble.sh")], { env, encoding: "utf8" })).toMatchObject({ status: 0, stderr: "" });
      const [at, ...rest] = readFileSync(path.join(out, "status"), "utf8").trim().split("\n");
      expect(Math.abs(Number(at) - Date.now() / 1000)).toBeLessThan(10);
      return rest;
    };
    expect(note(2_000_000, 90)).toEqual([]);
    writeFileSync(path.join(app, "failed"), "abc");
    expect(note(300_000, 91)).toEqual(["memory", "disk", "build"]);
    // With not a byte left on the disk it's told as well: written over the old words, which leaves none of them.
    symlinkSync("/dev/full", path.join(out, "new"));
    expect(note(2_000_000, 100)).toEqual(["disk", "build"]);
    symlinkSync("/dev/full", path.join(out, "new"));
    rmSync(path.join(app, "failed"));
    expect(note(2_000_000, 100)).toEqual(["disk"]);
    expect(note(2_000_000, 90)).toEqual([]);
    // An update that never got as far as to note that. `is`: how systemd says the service is.
    // (With a real systemd, and an update that hangs: .github/workflows/server-test.yml.)
    const update = (is: string) => {
      writeFileSync(path.join(dir, "bin/systemctl"), `#!/bin/bash\ncase "$1" in is-failed) echo ${is} ;; esac\n`, { mode: 0o755 });
      return note(2_000_000, 90);
    };
    const since = (minutes: number) => utimesSync(path.join(out, "update-fails"), Date.now() / 1000 - minutes * 60, Date.now() / 1000 - minutes * 60);
    expect(update("inactive")).toEqual([]);
    // GitHub that's away for a while is told when it lasts; the next try alone doesn't end it.
    expect(update("failed")).toEqual([]);
    since(29);
    expect(update("failed")).toEqual([]);
    since(31);
    expect([update("failed"), update("activating"), update("deactivating"), update("failed")]).toEqual([["build"], ["build"], ["build"], ["build"]]);
    expect([update("inactive"), update("failed")]).toEqual([[], []]);
    // One that was cut off for its time is noted by its service itself, as an old one, and the next is under way at once.
    const setup = readFileSync(script("setup.sh"), "utf8");
    const after = /^ExecStopPost=-\/bin\/sh -c '(if \[ "\$SERVICE_RESULT".*)'$/m.exec(setup)![1]!.replace("/var/lib/stormcentral/trouble", out);
    const ended = (result: string) => (rmSync(path.join(out, "update-fails"), { force: true }), spawnSync("sh", ["-c", after], { env: { ...process.env, SERVICE_RESULT: result } }));
    ended("exit-code");
    expect(update("activating")).toEqual([]);
    ended("timeout");
    expect([update("activating"), update("activating"), update("inactive"), update("activating")]).toEqual([["build"], ["build"], [], []]);
    rmSync(path.join(dir, "bin/systemctl"));
    // Our own forecast, once it's installed.
    const says = (status: object) => (writeFileSync(path.join(dir, "forecast"), JSON.stringify(status)), note(2_000_000, 90));
    expect(says({ ageHours: 12, trouble: "x" })).toEqual([]);
    writeFileSync(path.join(dir, "unit"), "");
    expect(says({ ageHours: 4.2, trouble: null })).toEqual(["forecast"]);
    expect(says({ ageHours: 9.1, trouble: null })).toEqual(["forecast", "forecast-old"]);
    expect(says({ ageHours: 5, trouble: "Error: Loading ended with 1" })).toEqual(["forecast", "forecast-load"]);
    expect(says({ ageHours: null, trouble: null })).toEqual(["forecast", "forecast-old"]);
    rmSync(path.join(dir, "forecast"));
    expect(note(2_000_000, 90)).toEqual(["forecast", "forecast-old"]);
    // On the second server: nothing from there is a line that is down, not an old forecast.
    rmSync(path.join(dir, "unit"));
    writeFileSync(path.join(dir, "workers.env"), "");
    expect(note(2_000_000, 90)).toEqual(["forecast", "forecast-line", "forecast-old"]);
    expect(says({ ageHours: 9.1, trouble: null })).toEqual(["forecast", "forecast-old"]);
    // Down after a load that failed: that isn't well again because nobody can ask.
    // (Once it has lasted: a watcher that doesn't know of the line would call a minute half an hour.)
    const down = () => (rmSync(path.join(dir, "forecast"), { force: true }), note(2_000_000, 90));
    expect(says({ ageHours: 4, trouble: "x" })).toEqual(["forecast", "forecast-load"]);
    expect(down()).toEqual(["forecast", "forecast-line", "forecast-old"]);
    for (let i = 1; i < 40; i++) says({ ageHours: 4, trouble: "x" });
    for (let i = 0; i < 2; i++) expect(down()).toEqual(["forecast", "forecast-line", "forecast-old", "forecast-load"]);
    expect(says({ ageHours: 4, trouble: null })).toEqual(["forecast"]);
    expect(down()).toEqual(["forecast", "forecast-line", "forecast-old"]);
    expect(says({ ageHours: 4, trouble: null })).toEqual(["forecast"]);
  });
});
