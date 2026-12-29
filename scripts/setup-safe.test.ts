import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  it("starts nothing as root whose path, or where it's looked for, goes through a folder the web app's user can write to", () => {
    const forecast = readFileSync(path.resolve(import.meta.dirname, "../vps/forecast.sh"), "utf8");
    // All of $BASE is that user's: neither the code that root runs nor the programs beside it lie there.
    const place = (name: string) => new RegExp(`^${name}=(\\S+)$`, "m").exec(`${setup}\n${forecast}`)![1]!;
    for (const name of ["SRC", "FC"]) expect(place(name), name).toMatch(/^\/usr\/local\/lib\/stormcentral-[a-z]+$/);
    // What root does with $BASE itself: only these, which follow no link and run nothing.
    const harmless = [
      /^(# |BASE=|OLD_SRC=)/,
      /^(User|WorkingDirectory|ConditionPathExists|ExecStart)=/, // (all with User=; not EnvironmentFile, which systemd reads as root)
      /^for f in .*"\$BASE"\/\{stream,/, // taken away with rm -rf
      /useradd .*--home-dir "\$BASE"/,
      /^chmod 755 "\$BASE"$/,
      /runuser -u "\$SVC_USER" -- [^&;|]*"\$BASE\/app/,
    ];
    const lines = setup.split("\n").map((l) => l.trim());
    expect(lines.filter((l) => /\$\{?BASE\b/.test(l) && !harmless.some((h) => h.test(l)))).toEqual([]);
    expect(lines.filter((l) => l.includes("$OLD_SRC") && !l.startsWith("#") && !/^(if|before=\$OLD_SRC|rm -rf "\$OLD_SRC" \|\| warn )/.test(l))).toEqual([]);
    // npx looks for a program in every folder above the one it's in.
    expect(lines.filter((l) => /\bnpx\b/.test(l) && !l.startsWith("#"))).toEqual([]);
    expect(forecast).toContain('"$FC/node_modules/.bin/esbuild" forecast-server/serve.ts');
    // A name that user gave a folder can look like an option ("-r…" made grep search the whole server).
    for (const script of ["setup.sh", "worker.sh", "worker-update.sh", "forecast.sh", "europe.sh", "line.sh", "app-deploy.sh", "trouble.sh", "trouble-tells.sh", "failover.sh"]) {
      const text = readFileSync(path.resolve(import.meta.dirname, "../vps", script), "utf8").split("\n").filter((l) => !/^\s*#/.test(l));
      expect(text.filter((l) => /\bbasename (?!-- )/.test(l) || /\bgrep (-[a-zA-Z]+ )*"\$[({a-z]/.test(l)), script).toEqual([]);
    }
  });

  it("mends what was broken off the same way on both servers", () => {
    const [app, second] = ["setup.sh", "worker.sh"].map((script) => /^half_unpacked\(\) .*?^}$/ms.exec(readFileSync(path.resolve(import.meta.dirname, "../vps", script), "utf8"))?.[0]);
    expect(app).toContain("--reinstall");
    expect(app).toBe(second);
  });

  it("gives nothing a name that bash uses itself: in a window it writes the window's height into LINES", () => {
    const own = /(^|[\s;&(])(local |read (-\S+ )*)?(LINES|COLUMNS|SECONDS|RANDOM|SRANDOM|UID|EUID|PPID|GROUPS|DIRSTACK|LINENO|REPLY|PIPESTATUS|FUNCNAME|HOSTNAME|HOSTTYPE|OSTYPE|MACHTYPE|OPTIND|OPTARG|OPTERR|COMP_\w+|BASH\w*|EPOCH\w+)\+?=/;
    for (const script of ["setup.sh", "worker.sh", "worker-update.sh", "forecast.sh", "line.sh", "app-deploy.sh", "trouble.sh", "trouble-tells.sh", "failover.sh"]) {
      const text = readFileSync(path.resolve(import.meta.dirname, "../vps", script), "utf8").split("\n").filter((l) => !/^\s*#/.test(l));
      expect(text.filter((l) => own.test(l)), script).toEqual([]);
    }
  });

  describe("the Pro data server's settings in the old place, where the app's user can write", () => {
    const part = `${between("  # What was added there by hand", "  systemctl enable --now docker")}\nfi\n${between("# (A Pro data server that isn't", "# ── Web app")}`;
    const at = (...p: string[]) => path.join(dir, ...p);
    const env = () => readFileSync(at("code/pro-server/.env"), "utf8");
    /** `stat` is a stand-in: these files belong to whoever runs the test. `meanwhile`: what happens while the opened file is looked at. */
    const run = ({ owner = "0 regular file", meanwhile = "", rm = "" } = {}) => {
      mkdirSync(at("bin"), { recursive: true });
      writeFileSync(at("bin/stat"), `#!/bin/bash\n${meanwhile}\necho "${owner}"\n`, { mode: 0o755 });
      return bash(`${rm}\nwarn() { echo "!! $*"; }\nif true; then\n${part}`, { SRC: at("code"), OLD_SRC: at("old"), DOMAIN: "pro.test", APP_DOMAIN: "", PRO_LOCAL_PORT: "8081", PATH: `${at("bin")}:${process.env.PATH}` });
    };
    const HONEST = "DOMAIN=old.test\n# Less memory\nPRO_HTTP=1\nGOES_WIDTH=2000\nPRODUCTS=mrms-mesh,mrms-vil   # or all\n";
    const saved = (text: string) => writeFileSync(at("old/pro-server/.env"), text);
    beforeEach(() => {
      for (const d of ["code", "old"]) mkdirSync(at(d, "pro-server"), { recursive: true });
      writeFileSync(at("code/pro-server/docker-compose.yml"), readFileSync(path.resolve(import.meta.dirname, "../pro-server/docker-compose.yml")));
    });

    it("come along once, and the old place goes", () => {
      saved(HONEST);
      expect(run()).toMatchObject({ status: 0, stdout: "", stderr: "" });
      expect([env(), existsSync(at("old"))]).toEqual(["DOMAIN=pro.test\nGOES_WIDTH=2000\nPRODUCTS=mrms-mesh,mrms-vil\n", false]);
      // From then on its own, with whatever was added.
      writeFileSync(at("code/pro-server/.env"), `${env()}LIGHTNING=0\n`);
      expect(run()).toMatchObject({ status: 0, stdout: "", stderr: "" });
      expect(env()).toBe("DOMAIN=pro.test\nGOES_WIDTH=2000\nPRODUCTS=mrms-mesh,mrms-vil\nLIGHTNING=0\n");
    });

    it("stay behind when Docker itself goes by them or couldn't read them, and it says which", () => {
      saved(`${HONEST}COMPOSE_FILE=/tmp/mine.yml\nLOG_LEVEL="\nKEEP_FRAMES=6 $(id)\n`);
      const { status, stdout } = run();
      expect([status, env()]).toEqual([0, "DOMAIN=pro.test\nGOES_WIDTH=2000\nPRODUCTS=mrms-mesh,mrms-vil\n"]);
      expect(stdout).toContain("this wasn't taken along: COMPOSE_FILE LOG_LEVEL KEEP_FRAMES.");
      // The only copy stays, and is spoken of, until everything of it is there or somebody deletes it.
      expect(run()).toMatchObject({ status: 0, stdout });
      writeFileSync(at("code/pro-server/.env"), `${env()}KEEP_FRAMES=6\nLOG_LEVEL=INFO\n`);
      expect(run().stdout).toContain("along: COMPOSE_FILE.");
      saved(HONEST);
      expect(run()).toMatchObject({ status: 0, stdout: "" });
      expect([env(), existsSync(at("old"))]).toEqual([expect.stringContaining("KEEP_FRAMES=6\nLOG_LEVEL=INFO\n"), false]);
    });

    it("don't stop the setup when the old place can't be deleted", () => {
      saved(HONEST);
      const { status, stdout } = run({ rm: "rm() { return 1; }" });
      expect([status, stdout]).toEqual([0, expect.stringContaining("Couldn't delete all of")]);
    });

    it("are the last ones, where one stands there twice, as Docker takes them", () => {
      saved("GOES_WIDTH=1500\nKEEP_FRAMES=6\nGOES_WIDTH=2500 # better\n");
      expect(run()).toMatchObject({ status: 0, stdout: "", stderr: "" });
      expect(env()).toBe("DOMAIN=pro.test\nKEEP_FRAMES=6\nGOES_WIDTH=2500\n");
    });

    it("aren't read from a file that isn't root's, through a link, or from a pipe", () => {
      const refused = (how: Parameters<typeof run>[0] = {}) => {
        const { status, stdout } = run(how);
        expect([status, env()]).toEqual([0, "DOMAIN=pro.test\n"]);
        expect(stdout).toContain("this wasn't taken along: all of it.");
        rmSync(at("code/pro-server/.env"));
        rmSync(at("old/pro-server/.env"));
      };
      saved(HONEST);
      refused({ owner: "998 regular file" });
      writeFileSync(at("elsewhere"), HONEST);
      symlinkSync(at("elsewhere"), at("old/pro-server/.env"));
      refused();
      spawnSync("mkfifo", [at("old/pro-server/.env")]);
      refused();
    });

    it("are those of the file that was looked at, though another comes in its place just then", () => {
      saved(HONEST);
      expect(run({ meanwhile: `rm -f ${at("old/pro-server/.env")}; echo GOES_WIDTH=1 >${at("old/pro-server/.env")}` }).status).toBe(0);
      expect(env()).toContain("GOES_WIDTH=2000\n");
    });
  });

  describe("the app's update, run by the setup", () => {
    const part = between("  UPDATED=yes\n", "  systemctl enable --now stormcentral-app-deploy.timer").replaceAll("/usr/local/bin/stormcentral-app-deploy", "$DIR/update");
    /** An update holds its lock, and what it starts goes on when only the script itself is ended. */
    const update = (does: string) => writeFileSync(path.join(dir, "update"), `#!/bin/bash\nexec 9>>${dir}/lock; flock -n 9 || exit 1\n${does}\n`, { mode: 0o755 });
    const HANGS = `(touch "$DIR/started"; sleep 987.${process.pid}; echo late)`;
    const free = () => spawnSync("flock", ["-w", "5", path.join(dir, "lock"), "true"]).status === 0;
    const leftOver = () => spawnSync("pgrep", ["-f", `^sleep 987.${process.pid}$`], { encoding: "utf8" }).stdout;

    it("is waited for, and says when it failed", () => {
      const run = () => bash(`${part}\necho "[$UPDATED]"`, { DIR: dir });
      update("sleep 0.2; echo through");
      expect(run()).toMatchObject({ status: 0, stdout: "through\n[yes]\n" });
      update("exit 1");
      expect(run()).toMatchObject({ status: 0, stdout: "[]\n" });
    });

    it("has the limits it has when the timer starts it, where systemd can give it some", () => {
      update("echo through");
      const said = path.join(dir, "limits");
      const { stdout } = bash(`systemd-run() { echo "$*" >>${said}; while [ "$1" != choom ] && [ "$1" != true ]; do shift; done; "$@"; }\n${part}\necho "[$UPDATED]"`, { DIR: dir });
      expect(stdout).toBe("through\n[yes]\n");
      const unit = between("  cat >/etc/systemd/system/stormcentral-app-deploy.service", "\nEOF");
      const given = [...readFileSync(said, "utf8").trim().split("\n").at(-1)!.matchAll(/-p (\S+)/g)].map((m) => m[1]!);
      expect(given).toHaveLength(4);
      for (const limit of given) expect(unit).toContain(`\n${limit}\n`);
    });

    it("is ended with all it started when it takes too long, and the next one can come", () => {
      update(HANGS);
      const { status, stdout } = bash(`${part}\necho "[$UPDATED]"`, { DIR: dir, UPDATE_LIMIT: "1" });
      expect([status, stdout]).toEqual([0, "The update wasn't through after 90 minutes and was ended.\n[]\n"]);
      expect([free(), leftOver()]).toEqual([true, ""]);
    });

    it("ends with the setup when that is stopped", async () => {
      update(HANGS);
      const setupRun = spawn("bash", ["-c", `set -euo pipefail\n${part}\necho on`], { env: { ...process.env, DIR: dir }, stdio: "ignore" });
      const code = new Promise((r) => setupRun.on("exit", r));
      while (!existsSync(path.join(dir, "started"))) await new Promise((r) => setTimeout(r, 20));
      setupRun.kill("SIGINT");
      expect(await code).toBe(130);
      expect([free(), leftOver()]).toEqual([true, ""]);
    });
  });

  it("starts the app with its version from the version's own folder, and without one too", () => {
    const start = /^ExecStart=\/bin\/sh -c '(.*next start.*)'$/m.exec(setup)![1]!.replace("$(command -v node)", "node").replace("node_modules/next/dist/bin/next", "say.cjs");
    writeFileSync(path.join(dir, "say.cjs"), "console.log(process.env.DEPLOYMENT_VERSION ?? 'none', ...process.argv.slice(2))");
    const run = () => spawnSync("sh", ["-c", start], { encoding: "utf8", cwd: dir, env: { PATH: process.env.PATH } as unknown as NodeJS.ProcessEnv }).stdout;
    expect(run()).toBe("none start -H 127.0.0.1 -p 3000\n");
    writeFileSync(path.join(dir, ".deploy.env"), "DEPLOYMENT_VERSION=0a1b2c\n");
    expect(run()).toBe("0a1b2c start -H 127.0.0.1 -p 3000\n");
    // One that can't be read, from a run by hand, doesn't keep the app from starting. (Root can read it all the same.)
    chmodSync(path.join(dir, ".deploy.env"), 0);
    expect(run()).toMatch(process.getuid!() === 0 ? /^0a1b2c start/ : /^none start/);
    expect(start).toContain("[ -r .deploy.env ]");
  });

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
    const run = (app: string) => (expect(bash(part, { SRC: dir, OLD_SRC: path.join(dir, "none"), DOMAIN: "pro.test", APP_DOMAIN: app, PRO_LOCAL_PORT: "8081" }).status).toBe(0), readFileSync(file, "utf8"));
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

  // With the real apt where there is one, and a source in a folder; only the installing itself is played.
  it.skipIf(spawnSync("apt-get", ["--version"]).status !== 0)("brings Node and Caddy up to date within their main number, and whatever goes wrong with one stops nothing", () => {
    const part = between('OWN_FINE="" OWN_WARN=()', 'if [ -n "$APP_DOMAIN" ]; then update_own Node');
    const [state, bin, proc] = ["state", "bin", "proc/77"].map((d) => path.join(dir, d)) as [string, string, string];
    const lists = path.join(dir, "apt/sources.list.d");
    for (const d of [lists, bin, proc, path.join(state, "lists/partial"), path.join(state, "cache/archives/partial")]) mkdirSync(d, { recursive: true });
    writeFileSync(path.join(state, "status"), "");
    writeFileSync(path.join(dir, "apt.conf"), `Dir::State "${state}";\nDir::State::status "${state}/status";\nDir::Cache "${state}/cache";\nDir::Etc "${dir}/apt";\nAPT::Sandbox::User "root";\nAPT::Architecture "amd64";\n`);
    const HOSTS = { nodejs: "deb.nodesource.com", caddy: "dl.cloudsmith.io" };
    const offers = (pkg: keyof typeof HOSTS, versions: string[] | null) => {
      const repo = path.join(dir, HOSTS[pkg]);
      rmSync(repo, { recursive: true, force: true });
      writeFileSync(path.join(lists, `${pkg}.list`), `deb [trusted=yes] file:${repo} ./\n`);
      if (!versions) return;
      mkdirSync(repo);
      writeFileSync(path.join(repo, "Packages"), versions.map((v) => `Package: ${pkg}\nVersion: ${v}\nArchitecture: amd64\nMaintainer: x\nFilename: ./${v}.deb\nSize: 1\nSHA256: ${"0".repeat(64)}\nDescription: x\n`).join("\n"));
    };
    const has = (name: string) => readFileSync(path.join(dir, name), "utf8").trim();
    /** The server has these; `install` and `runs` are what installing and Caddy do. */
    const run = ({ node = "22.12.0-1nodesource1", caddy = "2.8.4", built = "now", install = ":", runs = "true", exe = "/usr/bin/caddy", owned = true } = {}) => {
      writeFileSync(path.join(dir, "nodejs"), node);
      writeFileSync(path.join(dir, "caddy"), caddy);
      writeFileSync(path.join(dir, "did"), "");
      for (const f of ["node", "caddy"]) spawnSync("bash", ["-c", `rm -f "$1/$2"; printf '#!/bin/sh\\n' >"$1/$2"; chmod +x "$1/$2"; touch -d "$3" "$1/$2"; rm -f "$1/../proc/77/exe"; ln -s "$4" "$1/../proc/77/exe"`, "x", bin, f, built, exe]);
      const done = bash(
        `warn() { echo "!! $*"; }
apt-get() {
  if [ "$1" = update ]; then command apt-get "$@"; return; fi
  echo "$* suspend=\${NEEDRESTART_SUSPEND:-}" >>"$DIR/did"
  local what=\${*: -1}
  ${install}
  echo "\${what#*=}" >"$DIR/\${what%%=*}"
}
dpkg-query() { case $1 in -W) cat "$DIR/$4" ;; -S) ${owned ? 'case $2 in */node) echo "nodejs: $2" ;; *) echo "caddy: $2" ;; esac' : "return 1"} ;; esac; }
systemctl() { case "$1 \${*: -1}" in "is-active caddy") ${runs} ;; "is-active "*) return 3 ;; "show caddy") echo 77 ;; *) echo "systemctl $*" >>"$DIR/did" ;; esac; }
${part}
update_own Node nodejs node deb.nodesource.com || true
update_own Caddy caddy caddy dl.cloudsmith.io || true
own_updates`,
        { DIR: dir, ETC: dir, RUN: dir, PROC: path.join(dir, "proc"), WAIT_SECONDS: "1", APT_CONFIG: path.join(dir, "apt.conf"), PATH: `${bin}:${process.env.PATH}` },
      );
      expect([done.status, done.stderr]).toEqual([0, ""]);
      return done.stdout;
    };
    offers("nodejs", ["22.12.0-1nodesource1", "22.9.0-1nodesource1", "22.23.1-1nodesource1", "24.1.0-1nodesource1"]);
    offers("caddy", ["2.8.4", "2.10.2", "2.9.1", "3.0.0"]);
    expect(run()).toBe("Node 22.23.1, Caddy 2.10.2: up to date.\n");
    expect(has("did").split("\n")).toEqual([expect.stringMatching(/^install .*--only-upgrade .*--force-confold nodejs=22\.23\.1-1nodesource1 suspend=1$/), expect.stringMatching(/--force-confold caddy=2\.10\.2 suspend=1$/)]);
    // Nothing newer: nothing is touched.
    expect(run({ node: "22.23.1-1nodesource1", caddy: "2.10.2" })).toBe("Node 22.23.1, Caddy 2.10.2: up to date.\n");
    expect(has("did")).toBe("");
    // The package didn't restart it.
    run({ exe: "/usr/bin/caddy (deleted)" });
    expect(has("did")).toMatch(/\nsystemctl restart caddy$/);
    // A new Caddy that doesn't start goes again.
    expect(run({ runs: `[ "$(cat "$DIR/caddy")" != 2.10.2 ]` })).toBe("Node 22.23.1: up to date.\n!! Caddy stays at 2.8.4: 2.10.2 doesn't start on this server. The next run of this tries again.\n");
    expect(has("did")).toMatch(/--allow-downgrades .* caddy=2\.8\.4 suspend=$/);
    expect(run({ install: "case $what in nodejs*) return 100 ;; esac" })).toBe("Caddy 2.10.2: up to date.\n!! Node stays at 22.12.0: 22.23.1 couldn't be installed. The next run of this tries again.\n");
    expect(run({ built: "2025-02-03" })).toMatch(/^!! Node 22\.23\.1 is from February 2025, and there is nothing newer .*\n!! Caddy 2\.10\.2 is from February 2025/);
    expect(run({ built: "1980-01-01" })).toBe("Node 22.23.1, Caddy 2.10.2: up to date.\n");
    expect(run({ owned: false })).toMatch(/^!! Node wasn't installed from deb\.nodesource\.com, .*\n!! Caddy wasn't/);
    // While a new version of the app is being built, Node stays.
    const build = spawn("flock", [path.join(dir, "stormcentral-app-deploy.lock"), "sleep", "60"], { detached: true, stdio: "ignore" });
    try {
      while (spawnSync("flock", ["-n", path.join(dir, "stormcentral-app-deploy.lock"), "true"]).status === 0);
      expect(run({ caddy: "2.10.2" })).toMatch(/^The app is being updated; Node waits .*\nCaddy 2\.10\.2: up to date\.\n!! Node stays at 22\.12\.0/);
    } finally {
      process.kill(-build.pid!);
    }
    // A source that's down, although apt still has its list from before; one that was switched off.
    offers("nodejs", null);
    writeFileSync(path.join(lists, "caddy.list"), "# deb https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main\n");
    expect(run({ built: "2025-02-03" })).toBe(
      "!! Node stays at 22.12.0, from February 2025: deb.nodesource.com couldn't be asked for a newer one. The next run of this tries again.\n!! Caddy stays at 2.8.4, from February 2025: dl.cloudsmith.io couldn't be asked for a newer one. The next run of this tries again.\n",
    );
    expect(has("did")).toBe("");
  }, 60_000);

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
