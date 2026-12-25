import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * The chance of rain in the next hour takes memory that the app may need, so a server only gets it when somebody asks for
 * it: `NEXT_HOUR=yes` in /etc/stormcentral/setup.env, or "yes" to the question. The parts of vps/setup.sh that decide it,
 * run for real in a folder of their own; systemctl is a line of shell.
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
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-next-hour-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs it as an update does, without a terminal, and tells what systemctl was asked about it. `saved`: setup.env. */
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
runuser() { [ "$1 $2 $3" = "-u somebody --" ] || exit 9; shift 3; "$@"; }
${inside(between('DOMAIN="" APP_DOMAIN=""', "# ── The old live stream"))}
${inside(between("  NEXT_HOUR_UNIT=", '  say "Building the web app'))}
return 0
}
main`;
  // A session of its own has no terminal to ask on, also when these tests are run from one.
  const { stderr, status } = spawnSync("setsid", ["-w", "bash", "-c", script], { encoding: "utf8" });
  expect(status, stderr).toBe(0);
  const asked = existsSync(path.join(dir, "asked")) ? readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n") : [];
  return asked.filter((l) => l.includes("next-hour"));
}
const unit = () => existsSync(path.join(dir, "units/stormcentral-next-hour.timer"));

describe.skipIf(process.platform !== "linux")("the chance for the next hour on a server", () => {
  it("isn't there unless somebody asks for it", () => {
    for (const saved of ["APP_DOMAIN=app.test\n", "APP_DOMAIN=app.test\nNEXT_HOUR=no\n", "APP_DOMAIN=app.test\nNEXT_HOUR=\n", "APP_DOMAIN=app.test\nNEXT_HOUR=1\nOWN_RADAR=yes\n"]) {
      expect(run(saved), saved).toEqual([]);
      expect(unit(), saved).toBe(false);
    }
  });

  it("comes with one line, and goes with its files when that says no", () => {
    expect(run("APP_DOMAIN=app.test\nNEXT_HOUR=yes\n")).toEqual(["enable --now stormcentral-next-hour.timer"]);
    expect(unit()).toBe(true);
    const files = path.join(dir, "state/next-hour");
    const program = path.join(dir, "base/app/next-hour");
    for (const d of [files, program]) mkdirSync(d, { recursive: true });
    expect(run("APP_DOMAIN=app.test\nNEXT_HOUR=no\n")).toEqual(["disable --now stormcentral-next-hour.timer", "stop stormcentral-next-hour.service"]);
    expect([unit(), existsSync(files), existsSync(program)]).toEqual([false, false, false]);
  });

  it("comes after everything else on the server, and can't run on", () => {
    run("APP_DOMAIN=app.test\nNEXT_HOUR=yes\n");
    const service = readFileSync(path.join(dir, "units/stormcentral-next-hour.service"), "utf8");
    for (const line of ["Type=oneshot", "MemoryMax=700M", "TimeoutStartSec=200", "Nice=19", "CPUQuota=100%", "OOMScoreAdjust=900"]) expect(service.split("\n")).toContain(line);
    // What the end of the installation tells to stop it with lasts: after every look for an update, what is enabled goes on.
    expect(setup).toContain("Stop:     sudo systemctl disable --now stormcentral-next-hour.timer");
    expect(setup).toMatch(/apt-get install -y -qq python3-venv >\/dev\/null \|\| warn/);
    // The user the web app runs as can write there: root never starts anything from it.
    for (const script of [setup, readFileSync(path.resolve(import.meta.dirname, "../vps/app-deploy.sh"), "utf8")])
      for (const line of script.split("\n").filter((l) => /venv\/bin\//.test(l) && !l.startsWith("ExecStart="))) expect(line).toContain('runuser -u "$SVC_USER" --');
    // The build of an update goes after it when memory runs out.
    expect(setup).toContain("OOMScoreAdjust=800");
  });
});
