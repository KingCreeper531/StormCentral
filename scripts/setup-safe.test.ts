import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  it("takes both of Cloudflare's lists or those of the last time, never half: visitors would be turned away", () => {
    const part = between("  # Both lists or none", "fi\nif [ -n \"$APP_DOMAIN\" ] && [ -z \"$DOMAIN\" ]").replaceAll("/etc/caddy/Caddyfile", `${dir}/Caddyfile`);
    const run = (v4: string, v6: string) => bash(`warn() { echo "!! $*" >&2; }\ncurl() { case "$*" in *v4) ${v4} ;; *) ${v6} ;; esac; }\n${part}\necho "on with:" $CF_RANGES`, { CONF: dir });
    const [four, six] = ["printf '173.245.48.0/20\\n103.21.244.0/22'", "printf '2400:cb00::/32'"];
    const BAD = [["return 22", six], [four, "return 22"], ["echo '<html>'", six], [four, ":"]] as const;
    // Nothing from before.
    for (const [v4, v6] of BAD) expect(run(v4, v6)).toMatchObject({ status: 1, stdout: "", stderr: expect.stringContaining("none from before") as string });
    // An older version's: only in Caddy's settings. Half of one is as good as none.
    const caddy = (list: string) => writeFileSync(path.join(dir, "Caddyfile"), `{\n\tservers {\n\t\ttrusted_proxies static ${list}\n\t}\n}\n`);
    caddy("2400:cb00::/32 2606:4700::/32");
    expect(run("return 22", six).status).toBe(1);
    caddy("198.51.100.0/24 2001:db8::/32");
    expect(run("return 22", six)).toMatchObject({ status: 0, stdout: "on with: 198.51.100.0/24 2001:db8::/32\n", stderr: expect.stringContaining("the one from the last time stays") as string });
    // From then on the last good one.
    expect(run(four, six)).toMatchObject({ status: 0, stdout: "on with: 173.245.48.0/20 103.21.244.0/22 2400:cb00::/32\n", stderr: "" });
    for (const [v4, v6] of BAD) expect(run(v4, v6).stdout).toBe("on with: 173.245.48.0/20 103.21.244.0/22 2400:cb00::/32\n");
  });

  it("asks again for an address that isn't one, and takes a pasted link for its domain", () => {
    const part = between("ask() {", 'echo "Storm Central server setup.').replaceAll("/dev/tty", "/dev/stdin");
    const run = (kind: string, input: string, saved = "") => spawnSync("bash", ["-c", `set -euo pipefail\nexec < <(cat)\nSETTINGS=x V='${saved}'\n${part}\nask_for ${kind} V Which\necho "[$V]"`], { encoding: "utf8", input });
    expect(run("ips", "203.0.113\nwatcher.example.com\n203.0.113.256\n 203.0.113.9 \n")).toMatchObject({ status: 0, stdout: expect.stringMatching(/\[203\.0\.113\.9\]\n$/) as string });
    expect(run("ips", "203.0.113\n\n203.0.113.9\n", "").stderr).toContain('"203.0.113" isn\'t an IP address like 203.0.113.9');
    for (const good of ["2001:db8::1", "203.0.113.9 2001:db8::1", "203.0.113.0/24 2001:db8::/64", ""]) expect(run("ips", `${good}\n`).stdout).toContain(`[${good}]`);
    expect(run("ips", "203.0.113.9/\n203.0.113.9/x\n203.0.113.9\n").stdout).toContain("[203.0.113.9]");
    // A saved one that isn't valid can be taken away.
    expect(run("ips", "\nnone\n", "203.0.113")).toMatchObject({ status: 0, stdout: expect.stringMatching(/\[\]\n$/) as string });
    // Enter keeps the answer there is.
    expect(run("ipv4", "\n", "198.51.100.7").stdout).toContain("[198.51.100.7]");
    for (const pasted of ["app.example.com", "https://app.example.com/", " app.example.com/news?x=1 "]) expect(run("host", `${pasted}\n`).stdout).toContain("[app.example.com]");
    expect(run("host", "app\nmy app.example.com\n203.0.113.9\napp.test\n").stdout).toContain("[app.test]");
  });

  it("asks a watcher for the app server's address and the backup's host until it has both", () => {
    const part = between("ask() {", 'echo "Storm Central server setup.').replaceAll("/dev/tty", "/dev/stdin");
    const watcher = between('if [ -n "$WATCH_DOMAIN" ]; then', 'if [ -n "$APP_DOMAIN" ] && [ -n "$WATCH_DOMAIN" ]');
    // The answers after one another: the address, the token, the backup's host, the topic.
    const run = (input: string, ip = "", backup = "backup.example.com") =>
      spawnSync("bash", ["-c", `set -euo pipefail\nexec < <(cat)\nSETTINGS=x WATCH_DOMAIN=app.test WATCH_IP='${ip}' CF_API_TOKEN= BACKUP_HOST='${backup}' NTFY_TOPIC=\n${part}\n${watcher}\necho "[$WATCH_IP|$CF_API_TOKEN|$BACKUP_HOST]"`], { encoding: "utf8", input });
    const none = run("none\n\n203.0.113\n203.0.113.9\ntoken\nnone\nhttps://\nother.example.com\n\n");
    expect(none).toMatchObject({ status: 0, stdout: expect.stringMatching(/\[203\.0\.113\.9\|token\|other\.example\.com\]\n$/) as string });
    expect(none.stderr.match(/This needs an answer: an IP address/g)).toHaveLength(2);
    expect(none.stderr.match(/This needs an answer: a domain/g)).toHaveLength(2);
    expect(none.stderr).toContain('"203.0.113" isn\'t an IP address');
    expect(none.stderr).not.toContain("type none");
    // The saved ones are still there to be kept.
    expect(run("NONE\n\ntoken\nnone\n\n\n", "198.51.100.7").stdout).toContain("[198.51.100.7|token|backup.example.com]");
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

  it("leaves Caddy's settings as they are when Caddy doesn't take the new ones, and keeps the old ones beside them when it does", () => {
    const part = between("  # Only once Caddy takes it", "  # Nobody gets to the app without Caddy");
    const file = path.join(dir, "Caddyfile");
    const run = (takes: boolean, next = "new", why = "Error: invalid IP address") => {
      writeFileSync(`${file}.new`, next);
      return bash(`runuser() { [ "$*" = "-u caddy -- env -i HOME=/var/lib/caddy PATH=$PATH caddy validate --adapter caddyfile --config $CADDYFILE.new" ] || exit 9; echo "${why}"; return ${takes ? 0 : 1}; }\n${part}`, { CADDYFILE: file, APP_DOMAIN: "app.test", WATCHER_IP: "203.0.113", DOMAIN: "" });
    };
    writeFileSync(file, "old, and a site added by hand");
    const no = run(false);
    expect([no.status, readFileSync(file, "utf8"), readdirSync(dir)]).toEqual([1, "old, and a site added by hand", ["Caddyfile"]]);
    expect(no.stderr).toMatch(/^Error: invalid IP address\n.*the old ones stay.*the watcher's IP \(203\.0\.113\)\.\n$/);
    // Whatever the reason looks like, it's said.
    expect(run(false, "new", "runuser: user caddy does not exist").stderr).toMatch(/^runuser: user caddy does not exist\n/);
    const yes = run(true);
    const kept = /are in (\S+);/.exec(yes.stdout)![1]!;
    expect([yes.status, readFileSync(file, "utf8"), readFileSync(kept, "utf8")]).toEqual([0, "new", "old, and a site added by hand"]);
    // The same again: nothing to keep, nothing to say.
    expect([run(true).stdout, readdirSync(dir).length]).toEqual(["", 2]);
    // Nothing writes the real one any other way.
    expect(setup.match(/>+ ?"?\/etc\/caddy\/Caddyfile/g)).toBeNull();
  });

  it("says what to do when it stops halfway, also where nothing else says a word", () => {
    const part = between('STEP="" CHANGED=""', 'warn() {') + between("# However it stops halfway", "# ── The answers");
    const run = (rest: string) => bash(`main() {\n${part}\n${rest}\n}\nmain`);
    expect(run('say "Installing packages"\nfalse\necho on')).toMatchObject({ status: 1, stderr: expect.stringMatching(/stopped before it was through, at: Installing packages[^]*go on as they were\. Run the same command again/) as string });
    expect(run('say "Web app"\nCHANGED=yes\nx=$(false)').stderr).toContain("Run the same command again to finish it.");
    expect(run('say "Done"').stderr).toBe("");
    expect(run("exit 1").stderr).toBe("");
  });

  it("lets Ubuntu install its security updates, nothing else, and never in the middle of a build", () => {
    const part = between('UPDATES="" ETC=', "# Room for memory spikes");
    for (const d of ["apt/apt.conf.d", "needrestart", "systemd/system"]) mkdirSync(path.join(dir, d), { recursive: true });
    const said = path.join(dir, "asked");
    const run = (id: string, enable = "return 0") =>
      bash(`say() { :; }\nwarn() { echo "!! $*"; }\napt-get() { echo "apt-get $*" >>"${said}"; }\nsystemctl() { echo "systemctl $*" >>"${said}"; case $1 in enable) ${enable} ;; esac; }\n${part}\necho "[$UPDATES]"`, { ETC: dir, ID: id });
    expect(run("debian").stdout).toBe("[]\n");
    expect(existsSync(said)).toBe(false);
    expect(run("ubuntu")).toMatchObject({ status: 0, stdout: "[yes]\n", stderr: "" });
    expect(run("ubuntu", "return 1").stdout).toBe("!! Couldn't switch on Ubuntu's own security updates.\n[]\n");
    const conf = readFileSync(path.join(dir, "apt/apt.conf.d/90stormcentral"), "utf8");
    // Where apt is: what comes out of it, whatever Ubuntu's own files say.
    if (spawnSync("apt-config", ["--version"]).status === 0) {
      writeFileSync(path.join(dir, "50"), 'APT::Periodic::Unattended-Upgrade "0";\nUnattended-Upgrade::Allowed-Origins { "Ubuntu:noble-updates"; };\nUnattended-Upgrade::Origins-Pattern { "site=deb.nodesource.com"; };\nUnattended-Upgrade::Automatic-Reboot "true";\n');
      writeFileSync(path.join(dir, "all"), `#include "${dir}/50";\n#include "${dir}/apt/apt.conf.d/90stormcentral";\n`);
      const dump = spawnSync("apt-config", ["dump"], { encoding: "utf8", env: { ...process.env, APT_CONFIG: path.join(dir, "all") } }).stdout;
      const of = (name: string) => dump.split("\n").filter((l) => l.startsWith(`${name}:: "`) || l.startsWith(`${name} "`)).map((l) => /"(.*)"/.exec(l)![1]).filter(Boolean);
      expect(of("APT::Periodic::Unattended-Upgrade")).toEqual(["1"]);
      expect(of("Unattended-Upgrade::Automatic-Reboot")).toEqual(["false"]);
      expect(of("Unattended-Upgrade::Origins-Pattern")).toEqual([]);
      expect(of("Unattended-Upgrade::Allowed-Origins")).toEqual(["${distro_id}:${distro_codename}", "${distro_id}:${distro_codename}-security", "${distro_id}ESMApps:${distro_codename}-apps-security", "${distro_id}ESM:${distro_codename}-infra-security"]);
    }
    expect(conf).not.toMatch(/-updates|nodesource|caddy/);
    // The units that needrestart leaves alone are all of ours that end by themselves; the rest it may restart.
    const left = new RegExp(/qr\((.*?)\)\} = 0;/.exec(readFileSync(path.join(dir, "needrestart/conf.d/stormcentral.conf"), "utf8"))![1]!);
    const ours = [...setup.matchAll(/\/etc\/systemd\/system\/(stormcentral-[a-z-]+\.service)/g)].map((m) => m[1]!);
    expect([...new Set(ours.filter((u) => left.test(u)))].sort()).toEqual(["stormcentral-app-deploy.service", "stormcentral-failover.service", "stormcentral-trouble.service"]);
    expect(ours).toContain("stormcentral-app.service");
  });

  it("says in one sentence whether the server needs a restart", () => {
    const part = between("restart_needed() {", "# However it stops halfway");
    const [boot, run] = [path.join(dir, "boot"), path.join(dir, "run")];
    for (const d of [boot, run]) mkdirSync(d);
    const says = () => bash(`warn() { echo "!! $*"; }\nuname() { echo 6.8.0-49-generic; }\n${part}\nrestart_needed`, { BOOT: boot, RUN: run }).stdout;
    const no = "This server doesn't need a restart.\n";
    // A rented server may have its kernel from outside.
    expect(says()).toBe(no);
    writeFileSync(path.join(boot, "vmlinuz-6.8.0-101-generic"), "");
    expect(says()).toBe(no);
    writeFileSync(path.join(boot, "vmlinuz-6.8.0-49-generic"), "");
    expect(says()).toMatch(/^!! This server needs a restart .*sudo reboot\./);
    rmSync(path.join(boot, "vmlinuz-6.8.0-101-generic"));
    writeFileSync(path.join(boot, "vmlinuz-6.8.0-9-generic"), "");
    expect(says()).toBe(no);
    writeFileSync(path.join(run, "reboot-required"), "");
    expect(says()).toMatch(/^!! This server needs a restart/);
  });

  it("asks the app as a visitor gets to it, and says Done only when it is", () => {
    const part = between('if [ -n "$APP_DOMAIN" ]; then\n  # As a visitor', 'if [ -n "$DOMAIN" ]; then\n  cat <<EOF\nPro data server:');
    const run = (outside: string, inside: string, updated = "yes") => {
      const { stdout, stderr, status } = bash(`say() { echo "== $*"; }\nwarn() { echo "!! $*"; }\ncurl() { case "$*" in "-4 -sf "*" https://app.test/api/health") ${outside} ;; *"--resolve app.test:443:127.0.0.1 "*) ${inside} ;; *) exit 9 ;; esac; }\n${part}`, { APP_DOMAIN: "app.test", UPDATED: updated });
      expect([status, stderr]).toEqual([0, ""]);
      return stdout;
    };
    const [server, vercel, dead] = [`echo '{"ok":true,"host":"server"}'`, `echo '{"ok":true,"host":"vercel"}'`, "return 7"];
    expect(run(server, server)).toBe("== Done\nThe app answers at https://app.test.\n");
    expect(run(vercel, server)).toMatch(/^== Done\n.*from the backup copy/);
    for (const cut of [dead, "echo '<html>error 520</html>'"]) expect(run(cut, server)).toMatch(/^== Done\n!! The app runs here, but https:\/\/app\.test doesn't answer from outside\.\n.*run the same command again/);
    expect(run(server, server, "")).toMatch(/^== NOT DONE: the update didn't go through/);
    for (const outside of [vercel, dead]) {
      expect(run(outside, dead)).toMatch(/^== NOT DONE: the app doesn't answer on this server/);
      expect(run(outside, dead)).not.toContain("== Done");
    }
  });
});
