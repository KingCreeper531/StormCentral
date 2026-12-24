import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Parts of vps/setup.sh that a server which has been running for weeks has to come through unharmed, run for real. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const between = (from: string, to: string) => {
  const [a, b] = [setup.indexOf(from), setup.indexOf(to, setup.indexOf(from))];
  expect([a > 0, b > a], from).toEqual([true, true]);
  return setup.slice(a, b);
};
const bash = (script: string, env: Record<string, string> = {}) => spawnSync("bash", ["-c", `set -euo pipefail\n${script}`], { encoding: "utf8", env: { ...process.env, ...env } });

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-safe-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(process.platform !== "linux")("running vps/setup.sh again", () => {
  it("goes on only with both of Cloudflare's lists: with one, visitors would be turned away", () => {
    const part = between("  # Both lists or none", "fi\nif [ -n \"$APP_DOMAIN\" ] && [ -z \"$DOMAIN\" ]");
    const run = (v4: string, v6: string) => bash(`curl() { case "$*" in *v4) ${v4} ;; *) ${v6} ;; esac; }\n${part}\necho "on with:" $CF_RANGES`);
    const [four, six] = ["printf '173.245.48.0/20\\n103.21.244.0/22'", "printf '2400:cb00::/32'"];
    expect(run(four, six).stdout).toBe("on with: 173.245.48.0/20 103.21.244.0/22 2400:cb00::/32\n");
    for (const bad of ["return 22", "echo '<html>'", ":"])
      for (const r of [run(bad, six), run(four, bad)]) {
        expect([r.status, r.stdout]).toEqual([1, ""]);
        expect(r.stderr).toContain("The app goes on as it was");
      }
  });

  it("puts new settings on lines of their own, also in a file without a last line break", () => {
    const part = between("  # Lines are added below", "  # The Pro data server on this server");
    const file = path.join(dir, "app.env");
    for (const end of ["", "\n"]) {
      writeFileSync(file, `DATABASE_AUTH_TOKEN=eyJa.b.c${end}`);
      expect(bash(part, { APP_ENV: file, APP_DOMAIN: "app.test" }).status).toBe(0);
      expect(readFileSync(file, "utf8")).toBe("DATABASE_AUTH_TOKEN=eyJa.b.c\nPUBLIC_SITE_URL=https://app.test\n");
    }
  });

  it("keeps what was added to the Pro data server's settings", () => {
    const part = between("  # What was added there by hand", "  systemctl enable --now docker");
    mkdirSync(path.join(dir, "pro-server"));
    const file = path.join(dir, "pro-server/.env");
    const run = (app: string) => (expect(bash(part, { SRC: dir, DOMAIN: "pro.test", APP_DOMAIN: app, PRO_LOCAL_PORT: "8081" }).status).toBe(0), readFileSync(file, "utf8"));
    expect(run("")).toBe("DOMAIN=pro.test\n");
    writeFileSync(file, "DOMAIN=old.test\n# Less memory\nGOES_WIDTH=2000\n");
    expect(run("")).toBe("DOMAIN=pro.test\n# Less memory\nGOES_WIDTH=2000\n");
    expect(run("app.test")).toBe("DOMAIN=\nPRO_HTTP=127.0.0.1:8081\nPRO_HTTPS=127.0.0.1:8082\n# Less memory\nGOES_WIDTH=2000\n");
  });

  it("leaves Caddy's settings as they are when Caddy doesn't take the new ones", () => {
    const part = between("  # Only once Caddy takes it", "  # Nobody gets to the app without Caddy");
    const file = path.join(dir, "Caddyfile");
    const run = (takes: boolean) => {
      writeFileSync(file, "old");
      writeFileSync(`${file}.new`, "new");
      return bash(`runuser() { [ "$*" = "-u caddy -- env HOME=/var/lib/caddy caddy validate --adapter caddyfile --config $CADDYFILE.new" ] || exit 9; echo "Error: invalid IP address"; return ${takes ? 0 : 1}; }\n${part}`, { CADDYFILE: file, APP_DOMAIN: "app.test", WATCHER_IP: "203.0.113" });
    };
    const no = run(false);
    expect([no.status, readFileSync(file, "utf8"), existsSync(`${file}.new`)]).toEqual([1, "old", false]);
    expect(no.stderr).toMatch(/^Error: invalid IP address\n.*the watcher's IP \(203\.0\.113\)/);
    expect([run(true).status, readFileSync(file, "utf8"), existsSync(`${file}.new`)]).toEqual([0, "new", false]);
    // Nothing writes the real one any other way.
    expect(setup.match(/>+ ?"?\/etc\/caddy\/Caddyfile/g)).toBeNull();
  });
});
