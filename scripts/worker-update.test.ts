import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** The second server's updates (vps/worker-update.sh) with a repository, a build and services made up here: a "version" is the text of forecast-server/serve.ts. */
const SCRIPT = path.resolve(import.meta.dirname, "../vps/worker-update.sh");
let dir = "";
const at = (...p: string[]) => path.join(dir, ...p);
const read = (...p: string[]) => readFileSync(at(...p), "utf8").trim();
const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", "-C", at("main"), ...args]);
const tool = (name: string, script: string) => {
  writeFileSync(at("tools", name), `#!/bin/bash\n${script}\n`);
  chmodSync(at("tools", name), 0o755);
};
const release = (version: string) => {
  writeFileSync(at("main/forecast-server/serve.ts"), version);
  git("commit", "-qam", version);
};
const update = () => {
  const env = { ...process.env, PATH: `${at("tools")}:${process.env.PATH}`, T: dir, CONF: at("none"), SRC: at("src"), FC: at("fc"), EU: at("eu"), EU_USER: "nobody", FC_DATA: dir, FC_USER: "nobody", BIN: at("bin"), LOCK: at("lock") };
  return spawnSync("bash", [SCRIPT], { encoding: "utf8", env });
};

describe.skipIf(process.platform !== "linux")("an update of the second server", () => {
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "worker-update-"));
    for (const d of ["main/forecast-server", "main/vps", "tools", "fc/node_modules/.bin", "bin"]) mkdirSync(at(d), { recursive: true });
    for (const f of ["line", "worker-update", "worker", "forecast", "europe"]) writeFileSync(at(`main/vps/${f}.sh`), "true\n");
    writeFileSync(at("main/forecast-server/serve.ts"), "one");
    git("init", "-q", "-b", "main");
    git("add", ".");
    git("commit", "-qm", "one");
    execFileSync("git", ["clone", "-q", at("main"), at("src")]);
    writeFileSync(at("fc/serve.mjs"), "one\n");
    writeFileSync(at("running"), "one\n");
    writeFileSync(at("fc/node_modules/.bin/esbuild"), '#!/bin/bash\nfor a; do case $a in --outfile=*) { cat "$1"; echo; } >"${a#*=}" ;; esac; done\n');
    chmodSync(at("fc/node_modules/.bin/esbuild"), 0o755);
    // What a restart does: the file there runs from now on. `kill` in a version's name: the update is killed right after it.
    tool("systemctl", 'if [ "$2" = stormcentral-forecast ]; then cp "$FC/serve.mjs" "$T/running"; if [ -e "$T/kill" ]; then rm "$T/kill"; kill -9 "$PPID"; fi; fi');
    tool("runuser", "exec /bin/sleep 20");
    tool("sleep", "exit 0");
    // Every version answers when it's tried; a bad one doesn't in its place.
    tool("curl", 'case "$*" in *:8090/*) if grep -q bad "$T/running"; then exit 7; fi ;; esac; echo "{}"');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("brings a new version, and takes one back that doesn't come up", () => {
    release("two");
    expect(update().stdout).toContain("now running");
    expect([read("running"), existsSync(at("fc/swapping")), existsSync(at("fc/update-fails"))]).toEqual(["two", false, false]);
    release("bad");
    const got = update();
    expect([got.status, read("running"), read("fc/serve.mjs"), existsSync(at("fc/swapping"))]).toEqual([1, "two", "two", false]);
    expect(read("fc/update-fails")).toContain("didn't come up");
  });

  it("goes back to the version before when it was killed before the new one had answered", () => {
    release("bad");
    writeFileSync(at("kill"), "");
    expect(update().signal).toBe("SIGKILL");
    expect([read("running"), read("fc/swapping")]).toEqual(["bad", "serve stormcentral-forecast"]);
    // Also while GitHub can't be reached.
    execFileSync("git", ["-C", at("src"), "remote", "set-url", "origin", at("nowhere")]);
    update();
    expect([read("running"), read("fc/serve.mjs"), existsSync(at("fc/swapping"))]).toEqual(["one", "one", false]);
    execFileSync("git", ["-C", at("src"), "remote", "set-url", "origin", at("main")]);
    expect(update().status).toBe(1);
    expect(read("running")).toBe("one");
  });

  it("does the same with the radar pictures, which have a folder of their own", () => {
    mkdirSync(at("eu"));
    writeFileSync(at("eu/radar.mjs"), "one\n");
    writeFileSync(at("radar-runs"), "one\n");
    mkdirSync(at("main/radar-server"));
    const radar = (version: string) => {
      writeFileSync(at("main/radar-server/serve.ts"), version);
      git("add", ".");
      git("commit", "-qm", `radar ${version}`);
    };
    const kill = 'if [ -e "$T/kill" ]; then rm "$T/kill"; kill -9 "$PPID"; fi';
    tool("systemctl", `if [ "$2" = stormcentral-europe ]; then cp "$EU/radar.mjs" "$T/radar-runs"; ${kill}; fi`);
    tool("curl", 'case "$*" in *:8092/try) if grep -q blind "$T/radar-runs"; then echo "{\\"made\\":false}"; else echo "{\\"made\\":true}"; fi; exit ;; *:8092/*) if grep -q bad "$T/radar-runs"; then exit 7; fi ;; esac; echo "{}"');
    radar("two");
    expect(update().stdout).toContain("radar-server: now running");
    expect([read("radar-runs"), read("fc/serve.mjs"), existsSync(at("fc/radar.mjs"))]).toEqual(["two", "one", false]);
    radar("bad");
    expect([update().status, read("radar-runs"), read("eu/radar.mjs"), existsSync(at("fc/swapping"))]).toEqual([1, "two", "two", false]);
    // One that says it's well and can't make a picture.
    radar("blind");
    expect([update().status, read("radar-runs"), read("fc/update-fails").includes("didn't come up")]).toEqual([1, "two", true]);
    // Killed before it had answered: the one before comes back from that folder.
    radar("bad again");
    writeFileSync(at("kill"), "");
    expect(update().signal).toBe("SIGKILL");
    expect([read("radar-runs"), read("fc/swapping")]).toEqual(["bad again", "radar stormcentral-europe"]);
    execFileSync("git", ["-C", at("src"), "remote", "set-url", "origin", at("nowhere")]);
    update();
    expect([read("radar-runs"), read("eu/radar.mjs"), read("fc/serve.mjs"), existsSync(at("fc/swapping"))]).toEqual(["two", "two", "one", false]);
  });

  it("tells what went wrong last, and since when something does", () => {
    release("bad");
    update();
    const since = new Date(Date.now() - 2 * 3_600_000);
    utimesSync(at("fc/update-fails"), since, since);
    writeFileSync(at("main/vps/line.sh"), "if\n");
    release("three");
    expect(update().status).toBe(1);
    expect(read("fc/update-fails")).toMatch(/^vps\/line\.sh of .* can't be read$/);
    expect(Math.abs(statSync(at("fc/update-fails")).mtimeMs - since.getTime())).toBeLessThan(1500);
  });

  it("tells when it was stopped for its time", () => {
    release("two");
    tool("systemctl", 'kill -TERM "$PPID"');
    expect(update().status).toBe(143);
    expect(read("fc/update-fails")).toBe("it took too long, or was stopped");
  });

  it("doesn't say done when a file can't be put in its place", () => {
    release("two");
    tool("install", 'case "$*" in *stormcentral-line*) exit 1 ;; esac; exec /usr/bin/install "$@"');
    expect(update().status).toBe(1);
    expect(existsSync(at("fc/updated"))).toBe(false);
    tool("install", "exit 1");
    release("four");
    expect(update().status).toBe(1);
    expect([read("running"), read("fc/update-fails").includes("put in its place")]).toEqual(["two", true]);
  });
});
