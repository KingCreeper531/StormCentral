import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * Our own radar map takes memory and processor time that the app may need, so a server only gets it when somebody asks
 * for it: `OWN_RADAR=yes` in /etc/stormcentral/setup.env, or "yes" to the question. The parts of vps/setup.sh that decide
 * it, run for real in a folder of their own; systemctl is a line of shell.
 */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
function between(from: string, to: string) {
  const start = setup.indexOf(from);
  const end = setup.indexOf(to, start);
  expect(start, from).toBeGreaterThan(0);
  expect(end, to).toBeGreaterThan(start);
  return setup.slice(start, end);
}

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-own-radar-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs it as an update does, without a terminal, and tells what systemctl was asked about the map. `saved`: setup.env. */
function run(saved: string) {
  mkdirSync(path.join(dir, "units"), { recursive: true });
  mkdirSync(path.join(dir, "conf"), { recursive: true });
  writeFileSync(path.join(dir, "conf/setup.env"), saved);
  rmSync(path.join(dir, "asked"), { force: true });
  const inside = (part: string) => part.replaceAll("/etc/systemd/system", `${dir}/units`).replaceAll("/var/lib/stormcentral", `${dir}/state`);
  const script = `set -euo pipefail
main() {
BASE=${dir}/base CONF=${dir}/conf SETTINGS=${dir}/conf/setup.env SVC_USER=somebody
say() { echo "$*"; }
warn() { echo "!! $*"; }
systemctl() { echo "$*" >>${dir}/asked; }
runuser() { echo "mosaic: $*" >>${dir}/asked; }
${inside(between('DOMAIN="" APP_DOMAIN=""', "# ── The old live stream"))}
${inside(between("  RADAR_UNIT=", '  say "Building the web app'))}
return 0
}
main`;
  // A session of its own has no terminal to ask on, also when these tests are run from one.
  const { stderr, status } = spawnSync("setsid", ["-w", "bash", "-c", script], { encoding: "utf8" });
  expect(status, stderr).toBe(0);
  const asked = existsSync(path.join(dir, "asked")) ? readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n") : [];
  return asked.filter((l) => l.includes("mosaic"));
}
const unit = () => existsSync(path.join(dir, "units/stormcentral-mosaic.service"));

describe.skipIf(process.platform !== "linux")("our own radar map on a server", () => {
  it("isn't there unless somebody asks for it", () => {
    for (const saved of ["APP_DOMAIN=app.test\n", "APP_DOMAIN=app.test\nOWN_RADAR=no\n", "APP_DOMAIN=app.test\nOWN_RADAR=\n", "APP_DOMAIN=app.test\nOWN_RADAR=1\n"]) {
      expect(run(saved), saved).toEqual([]);
      expect(unit(), saved).toBe(false);
    }
  });

  it("comes with one line, and goes when that says no", () => {
    expect(run("APP_DOMAIN=app.test\nOWN_RADAR=yes\n")).toEqual(["enable stormcentral-mosaic"]);
    expect(unit()).toBe(true);
    expect(run("APP_DOMAIN=app.test\nOWN_RADAR=no\n")).toEqual(["disable --now stormcentral-mosaic", `mosaic: -u somebody -- rm -f ${dir}/base/app/mosaic.mjs`]);
    expect(unit()).toBe(false);
  });

  it("stays off after the command that the setup prints for that, however often the server looks for updates, and goes on after the other", () => {
    // systemctl as far as this needs it: whether the map is switched on (enabled), and whether it runs (active).
    const systemctl = `systemctl() {
  local now="" verb=$1; shift
  while [[ $1 = -* ]]; do [ "$1" != --now ] || now=yes; shift; done
  [ "$1" = stormcentral-mosaic ] || { echo "Nobody asked for $1" >&2; exit 9; }
  case $verb in
    is-enabled) [ -e ${dir}/enabled ] ;;
    start) touch ${dir}/active ;;
    stop) rm -f ${dir}/active ;;
    enable) touch ${dir}/enabled; if [ -n "$now" ]; then touch ${dir}/active; fi ;;
    disable) rm -f ${dir}/enabled; if [ -n "$now" ]; then rm -f ${dir}/active; fi ;;
    *) echo "What is $verb?" >&2; exit 9 ;;
  esac
}
sudo() { "$@"; }
`;
    const shell = (command: string) => {
      const { stderr, status } = spawnSync("bash", ["-c", systemctl + command], { encoding: "utf8" });
      expect([stderr, status === 9], command).toEqual(["", false]);
      return existsSync(path.join(dir, "active"));
    };
    const printed = (what: string) => new RegExp(`${what}: +(sudo systemctl [^(\\n]*stormcentral-mosaic)`).exec(setup)![1]!;
    // What systemd runs after each look for updates, every 5 minutes, also when there's nothing new.
    const after = /^ExecStopPost=-\/bin\/sh -c '(.*stormcentral-mosaic)'$/m.exec(setup)![1]!;

    expect(shell("systemctl enable --now stormcentral-mosaic")).toBe(true);
    expect(shell(printed("Stop"))).toBe(false);
    for (let i = 0; i < 3; i++) expect(shell(after)).toBe(false);
    expect(shell(printed("Go on"))).toBe(true);
    // An update that was cut off halfway left it stopped: then it goes on.
    shell("systemctl stop stormcentral-mosaic");
    expect(shell(after)).toBe(true);
  });

  it("isn't told to stop anywhere with a command that the next look for updates undoes", () => {
    for (const file of ["setup.sh", "app-deploy.sh", "trouble.sh", "trouble-tells.sh", "failover.sh"]) {
      expect(readFileSync(path.resolve(import.meta.dirname, "../vps", file), "utf8"), file).not.toMatch(/sudo systemctl stop/);
    }
  });
});
