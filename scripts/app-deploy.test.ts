import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * vps/app-deploy.sh, run for real with its folders in a temporary one: a small git repository stands in for main, and
 * what needs a server (npm, the build, systemd, the health check) is a few lines of shell. It only runs on Linux.
 */
const dir = mkdtempSync(path.join(tmpdir(), "app-deploy-"));
const [app, repo, bin] = ["app", "repo", "bin"].map((d) => path.join(dir, d)) as [string, string, string];
const env = { ...process.env, NODE_OPTIONS: "", PATH: `${bin}:${process.env.PATH}`, STORMCENTRAL_REPO: repo, APP: app };

/** As a settings file can have them, and what the app gets of them. The first is a key. */
const SECRET = randomUUID();
const SETTINGS = {
  DATABASE_AUTH_TOKEN: [`"${SECRET}  two spaces "`, `${SECRET}  two spaces `],
  NEXT_PUBLIC_X: ["1", "1"],
  NEXT_PUBLIC_PLAIN: ["$HOME `id` $(id) \\n a=b * “ñ”", "$HOME `id` $(id) \\n a=b * “ñ”"],
  NEXT_PUBLIC_SINGLE: [`'has "inner" ones'`, `has "inner" ones`],
  NEXT_PUBLIC_HALF: [`"half`, `"half`],
  NEXT_PUBLIC_EMPTY: ["", ""],
};
const TOKEN = SETTINGS.DATABASE_AUTH_TOKEN[1]!;

const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();
/**
 * A new commit on main. `extra` names a file: "broken" doesn't build, "mistyped" has a type error, "sick" doesn't come
 * up, "mapless" has no radar map that builds. `places`: a new list.
 */
function commit(version: string, extra?: "broken" | "mistyped" | "sick" | "mapless" | "off-while-packed", places?: string) {
  for (const f of ["broken", "mistyped", "sick", "mapless", "off-while-packed"]) rmSync(path.join(repo, f), { force: true });
  writeFileSync(path.join(repo, "version"), version);
  if (extra) writeFileSync(path.join(repo, extra), "");
  if (places) {
    rmSync(path.join(repo, "public/places"), { recursive: true, force: true });
    mkdirSync(path.join(repo, "public/places"), { recursive: true });
    for (const name of ["same", places]) writeFileSync(path.join(repo, "public/places", `${name}.bin`), name);
  }
  git("add", "-A");
  git("commit", "-qm", version);
  return git("rev-parse", "HEAD");
}
const deploy = (...args: string[]) => spawnSync("bash", [path.join(dir, "deploy.sh"), ...args], { env, encoding: "utf8" });
const running = () => path.basename(realpathSync(path.join(app, "current")));
/** The versions whose files a release (or the kept folder of one) has. */
const filesOf = (folder: string) =>
  readdirSync(path.join(folder, "chunks"))
    .filter((f) => f !== "shared.js")
    .map((f) => f.replace(".js", ""))
    .sort();
const served = (sha = running()) => filesOf(path.join(app, "releases", sha, ".next/static"));
const daysAgo = (kept: string, days: number, folder = "static") => {
  const at = Date.now() / 1000 - days * 86_400;
  utimesSync(path.join(app, folder, kept), at, at);
};
/** So long a run of the next hour's chance may take here. One that doesn't hang has to come through also when the machine is busy: with a second it was cut off now and then before it had begun. */
const RUN_S = 5;
/** Each of these runs the script up to eight times, with all the programs it starts: the longest took 4 seconds alone, and once 29 beside other test runs. */
const TIME_LIMIT = { timeout: 120_000 };
const placesOf = (sha = running()) => readdirSync(path.join(app, "releases", sha, "public/places")).sort();

describe.skipIf(process.platform !== "linux")("vps/app-deploy.sh keeps every version's files for three days", TIME_LIMIT, () => {
  const sha: Record<string, string> = {};

  beforeAll(() => {
    for (const d of [repo, bin]) mkdirSync(d);
    writeFileSync(path.join(dir, "app.env"), `# note\nPUSH_PRIVATE_KEY=another\n${Object.entries(SETTINGS).map(([name, [written]]) => `${name}=${written}`).join("\n")}\n`);
    let script = readFileSync(path.resolve(import.meta.dirname, "../vps/app-deploy.sh"), "utf8");
    for (const [from, to] of [
      ["APP=/opt/stormcentral/app", `APP=${app}`],
      ["SVC_USER=stormcentral", `SVC_USER=${userInfo().username}`],
      ["ENV_FILE=/etc/stormcentral/app.env", `ENV_FILE=${dir}/app.env`],
      ["/run/stormcentral-app-deploy.lock", `${dir}/lock`],
      ["timeout -k 5 60 systemctl", `timeout -k 5 ${RUN_S} systemctl`],
    ] as const) {
      expect(script).toContain(from);
      script = script.replace(from, to);
    }
    writeFileSync(path.join(dir, "deploy.sh"), script);
    const stubs = {
      // As the real one, it stays while what it started runs.
      runuser: 'if [ -e /proc/self/fd/9 ]; then echo "$*" >>"$APP/../got-lock"; fi; shift 3; if [ "$2" = clone ] && [ -f "$APP/../no-clone" ]; then exit 137; fi; AS_USER=1 "$@"',
      npm: `echo "npm $* [$DATABASE_AUTH_TOKEN$PUSH_PRIVATE_KEY]" >>${dir}/ran; if [ -f ${dir}/switch-off ]; then rm -f ${dir}/next-hour-installed; fi`,
      npx: `echo "npx $* [$DATABASE_AUTH_TOKEN|$PUSH_PRIVATE_KEY|$NEXT_PUBLIC_X|$NODE_ENV|$NEXT_DEPLOYMENT_ID]"  >>${dir}/ran; [ "$1" = next ] && ps axww -o args >>${dir}/processes && env -0 >${dir}/got; ` + 'echo "$* types=${TYPES_CHECKED:-0} ${NODE_OPTIONS:-}" >> "$APP/../npx"; if [ "$1" = esbuild ]; then if [ -f mapless ]; then exit 1; fi; if [ -f off-while-packed ]; then touch "$APP/../map-off"; fi; cat version > .mosaic.mjs; exit 0; fi; if [ "$1" = tsc ]; then [ ! -f mistyped ]; exit; fi; if [ "$2" != build ]; then exit 0; fi; echo build >> "$APP/../order"; if [ -f broken ]; then exit 1; fi; mkdir -p .next/static/chunks; echo same > .next/static/chunks/shared.js; cat version > ".next/static/chunks/$(cat version).js"; mkdir -p .next/cache/turbopack; cat version >> .next/cache/turbopack/built; echo >> .next/cache/turbopack/built',
      // Our own radar map, and the chance for the next hour, are there when a test says so.
      systemctl:
        'if [ "$2" = apt-daily-upgrade.service ]; then if [ -f "$APP/../updating" ]; then echo activating; else echo inactive; fi; exit 3; fi; case "$1" in is-enabled | is-active) case "${!#}" in *next-hour*) [ -f "$APP/../next-hour-installed" ] ;; *) [ -f "$APP/../map-installed" ] && ! { [ "$1" = is-enabled ] && [ -f "$APP/../map-off" ]; } ;; esac; exit ;; stop) echo "$2 stops" >> "$APP/../paused"; exit ;; start) echo "${!#} $([ "$2" = --no-block ] && echo goes on || echo runs)" >> "$APP/../paused"; case "${!#}" in *next-hour.service) echo run >> "$APP/../order"; if [ -f "$APP/../run-fails" ]; then exit 1; fi; if [ "$2" != --no-block ] && [ -f "$APP/../run-hangs" ]; then exec /bin/sleep 300; fi ;; esac; exit ;; esac; echo restart >> "$APP/../order"; echo "$2 $(cat "$APP/current/version")" >> "$APP/../restarted"',
      journalctl: "exit 0",
      sleep: "exit 0",
      curl: 'if [ ! -f "$APP/current/sick" ]; then echo \'{"ok":true}\'; fi',
    };
    for (const [name, body] of Object.entries(stubs)) {
      writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(path.join(bin, name), 0o755);
    }
    // What changes files, noted when root does it itself (without runuser).
    for (const tool of ["chmod", "chown", "cp", "install", "ln", "mkdir", "mv", "rm", "tee", "touch"]) {
      const real = spawnSync("bash", ["-c", `type -P ${tool}`], { encoding: "utf8" }).stdout.trim();
      writeFileSync(path.join(bin, tool), `#!/bin/bash\n[ -n "$AS_USER" ] || echo "${tool} $*" >>${dir}/as-root\nexec ${real} "$@"\n`, { mode: 0o755 });
    }
    git("init", "-q", "-b", "main");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("takes in the version an older script left running", () => {
    sha.v1 = commit("v1");
    expect(deploy().status).toBe(0);
    // Outside packages run nothing and see no keys; the build has the settings, but for the key it has no use for.
    expect(readFileSync(path.join(dir, "ran"), "utf8").trim().split("\n")).toEqual([
      "npm ci --ignore-scripts --include=dev --no-audit --no-fund --loglevel=error []",
      "npm run --silent postinstall []",
      `npx next typegen [${TOKEN}||1|production|${sha.v1}]`,
      "npx tsc -p tsconfig.build.json --noEmit --incremental false [|||production|]",
      `npx next build [${TOKEN}||1|production|${sha.v1}]`,
    ]);
    // Every setting as the file has it, and none for other users of the server to see: they can list the processes.
    const got = readFileSync(path.join(dir, "got"), "utf8").split("\0");
    expect(got).toEqual(expect.arrayContaining(Object.entries(SETTINGS).map(([name, [, value]]) => `${name}=${value}`)));
    const processes = readFileSync(path.join(dir, "processes"), "utf8");
    expect(processes.match(/runuser .* next (typegen|build)$/gm)).toHaveLength(2);
    // Not with the whole list in the message: this machine's other processes are nobody's business.
    expect(processes.includes(SECRET)).toBe(false);
    rmSync(path.join(app, "static"), { recursive: true });
    rmSync(path.join(app, "releases", sha.v1, ".kept"));

    sha.v2 = commit("v2");
    expect(deploy().status).toBe(0);
    expect(running()).toBe(sha.v2);
    expect(served()).toEqual(["v1", "v2"]);
    // Only its own are kept as its own, or they would never go; and they are the same files, not copies.
    expect(filesOf(path.join(app, "static", sha.v2))).toEqual(["v2"]);
    expect(statSync(path.join(app, "static", sha.v1, "chunks/v1.js")).ino).toBe(statSync(path.join(app, "releases", sha.v2, ".next/static/chunks/v1.js")).ino);
  });

  it("waits while Ubuntu installs its updates, but not for somebody who asks for it", () => {
    writeFileSync(path.join(dir, "updating"), "");
    const next = commit("v2b");
    expect(deploy()).toMatchObject({ status: 0, stdout: "" });
    expect(running()).toBe(sha.v2);
    rmSync(path.join(dir, "updating"));
    // (The version goes back to what the tests below count on.)
    git("reset", "-q", "--hard", sha.v2!);
    expect(next).not.toBe(sha.v2);
  });

  it("changes nothing with --force or after a build that failed", () => {
    expect(deploy("--force").status).toBe(0);
    expect(served()).toEqual(["v1", "v2"]);
    const broken = commit("v3", "broken");
    expect(deploy().status).toBe(1);
    expect(running()).toBe(sha.v2);
    expect(served()).toEqual(["v1", "v2"]);
    expect(existsSync(path.join(app, "static", broken))).toBe(false);
  });

  /** What was started to build, in order, since the last look. */
  const steps = () => {
    const file = path.join(dir, "npx");
    const lines = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
    rmSync(file, { force: true });
    return lines;
  };

  it("checks the types before the build, not in it, and doesn't build a version with a type error", () => {
    const before = running();
    steps();
    const mistyped = commit("v3b", "mistyped");
    expect(deploy()).toMatchObject({ status: 1, stdout: expect.stringContaining(`Build of ${mistyped} failed`) as string });
    expect(steps().map((l) => l.split(" ", 2).join(" "))).toEqual(["next typegen", "tsc -p"]);
    expect(running()).toBe(before);
    expect(existsSync(path.join(app, "releases", mistyped))).toBe(false);

    commit("v3c", "broken");
    expect(deploy().status).toBe(1);
    const [types, check, build] = steps();
    expect(types).toContain("next typegen types=0");
    expect(check).toContain("tsc -p tsconfig.build.json --noEmit");
    // Its limit is for the check alone.
    expect(check).toContain("--max-old-space-size=");
    expect(build!.trim()).toBe("next build types=1");
  });

  it("only leaves the types out of a build when they were checked", () => {
    const config = readFileSync(path.resolve(import.meta.dirname, "../next.config.ts"), "utf8");
    expect(config.match(/ignoreBuildErrors/g)).toHaveLength(1);
    expect(config).toContain('process.env.TYPES_CHECKED === "1" && { typescript: { ignoreBuildErrors: true } }');
    expect(existsSync(path.resolve(import.meta.dirname, "../tsconfig.build.json"))).toBe(true);
  });

  it("tries a commit that wouldn't build once more, an hour later", () => {
    const failed = path.join(app, "failed");
    const hourAgo = () => utimesSync(failed, Date.now() / 1000 - 3_700, Date.now() / 1000 - 3_700);
    const broken = git("rev-parse", "HEAD");
    const before = running();
    expect(readFileSync(failed, "utf8").trim()).toBe(broken);
    expect(deploy()).toMatchObject({ status: 0, stdout: "" });
    hourAgo();
    expect(deploy()).toMatchObject({ status: 1, stdout: expect.stringContaining("failed") as string });
    hourAgo();
    expect(deploy()).toMatchObject({ status: 0, stdout: "" });
    expect(running()).toBe(before);
  });

  it("has the files of a version that didn't come up after going back", () => {
    commit("v4", "sick");
    expect(deploy().status).toBe(1);
    expect(running()).toBe(sha.v2);
    expect(served()).toEqual(["v1", "v2", "v4"]);
  });

  it("gets a commit the next time when it couldn't be fetched, and says when --force finds another update running", () => {
    const next = commit("v4b");
    writeFileSync(path.join(dir, "no-clone"), "");
    expect(deploy()).toMatchObject({ status: 1, stdout: expect.stringContaining(`Couldn't get ${next}`) as string });
    expect(existsSync(path.join(app, "releases", next))).toBe(false);
    rmSync(path.join(dir, "no-clone"));
    const locked = (arg: string) => spawnSync("flock", [path.join(dir, "lock"), "bash", path.join(dir, "deploy.sh"), arg], { env: { ...env, WAIT_SECONDS: "1" }, encoding: "utf8" });
    expect(locked("--force")).toMatchObject({ status: 1, stdout: expect.stringMatching(/already; waiting[^]*so this one did nothing/) as string });
    expect(locked("")).toMatchObject({ status: 0, stdout: "" });
    // No update takes two hours: then it isn't silent any more.
    const hours = (n: number) => utimesSync(path.join(dir, "lock"), Date.now() / 1000 - n * 3600, Date.now() / 1000 - n * 3600);
    hours(1.9);
    expect(locked("")).toMatchObject({ status: 0, stdout: "" });
    hours(2.1);
    for (let i = 0; i < 2; i++) expect(locked("")).toMatchObject({ status: 1, stdout: expect.stringContaining("over two hours") as string });
    hours(0);
    expect(running()).toBe(sha.v2);
  });

  it("gives the older versions the new one's files, for going back by hand", () => {
    sha.v5 = commit("v5");
    expect(deploy().status).toBe(0);
    expect(served()).toEqual(["v1", "v2", "v4", "v5"]);
    expect(served(sha.v2)).toEqual(["v1", "v2", "v4", "v5"]);
  });

  it("lets a version's files go three days after it was replaced", () => {
    // v1 was replaced four days ago; v5 has been running for four days and is replaced now.
    daysAgo(sha.v1!, 4);
    daysAgo(sha.v5!, 4);
    commit("v6");
    expect(deploy().status).toBe(0);
    expect(served()).not.toContain("v1");
    expect(served()).toEqual(expect.arrayContaining(["v5", "v6"]));
    expect(existsSync(path.join(app, "static", sha.v1!))).toBe(false);
  });

  it("keeps the place files of an open page as long, one set for all versions with the same lists", () => {
    const sets = () => readdirSync(path.join(app, "places"));
    // The versions until now had none.
    expect(sets()).toEqual([]);
    commit("v7", undefined, "old");
    expect(deploy().status).toBe(0);
    const [old] = sets() as [string];
    commit("v8");
    expect(deploy().status).toBe(0);
    expect([sets(), placesOf()]).toEqual([[old], ["old.bin", "same.bin"]]);
    // New lists, four days after the old ones were deployed: they were in use until now.
    daysAgo(old, 4, "places");
    sha.v9 = commit("v9", undefined, "new");
    expect(deploy().status).toBe(0);
    expect(placesOf()).toEqual(["new.bin", "old.bin", "same.bin"]);
    expect(sets()).toHaveLength(2);
    // Only its own are kept as its own.
    expect(sets().map((set) => readdirSync(path.join(app, "places", set)).sort())).toEqual(expect.arrayContaining([["new.bin", "same.bin"], ["old.bin", "same.bin"]]));
    // Three more versions, and none is left that had the old ones.
    for (const version of ["v10", "v11", "v12"]) {
      commit(version);
      expect(deploy().status).toBe(0);
    }
    expect(placesOf()).toEqual(["new.bin", "old.bin", "same.bin"]);
    daysAgo(old, 4, "places");
    commit("v13");
    expect(deploy().status).toBe(0);
    expect(placesOf()).toEqual(["new.bin", "same.bin"]);
    expect(sets()).toHaveLength(1);
  });

  it("takes the compiler's cache along from version to version, and starts from nothing after a build that failed", () => {
    const cache = (sha: string) => path.join(app, "releases", sha, ".next/cache/turbopack/built");
    const built = () => readFileSync(cache(running()), "utf8").split("\n").filter(Boolean);
    const one = commit("cache-one");
    expect(deploy().status).toBe(0);
    commit("cache-two");
    expect(deploy().status).toBe(0);
    expect(built().slice(-2)).toEqual(["cache-one", "cache-two"]);
    expect(existsSync(cache(one))).toBe(false);

    commit("cache-three", "broken");
    expect(deploy().status).toBe(1);
    commit("cache-four");
    expect(deploy().status).toBe(0);
    expect(built()).toEqual(["cache-four"]);
  });

  const map = (s = running()) => path.join(app, "releases", s, ".mosaic.mjs");
  /** What systemd was told to restart since the last look, with the version that was in place. */
  const restarted = () => {
    const file = path.join(dir, "restarted");
    const lines = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
    rmSync(file, { force: true });
    return lines;
  };

  it("does nothing for our own radar map where it isn't installed", () => {
    restarted();
    commit("v27");
    expect(deploy().status).toBe(0);
    expect(existsSync(map())).toBe(false);
    expect(restarted()).toEqual(["stormcentral-app v27"]);
  });

  /** What the radar map's process is started from. */
  const program = path.join(app, "mosaic.mjs");

  it("restarts the radar map after the app, and only once the app is up", () => {
    expect(existsSync(program)).toBe(false);
    writeFileSync(path.join(dir, "map-installed"), "");
    commit("v28");
    expect(deploy().status).toBe(0);
    expect(readFileSync(program, "utf8")).toBe("v28");
    expect(restarted()).toEqual(["stormcentral-app v28", "stormcentral-mosaic v28"]);
    commit("v29", "sick");
    expect(deploy().status).toBe(1);
    // The one before goes on: the version that didn't come up never got it.
    expect(readdirSync(path.join(app, "releases")).filter((r) => existsSync(map(r)))).toHaveLength(1);
    expect(restarted()).toEqual(["stormcentral-app v29", "stormcentral-app v28"]);
    expect(readFileSync(program, "utf8")).toBe("v28");
  });

  it("goes over to a version whose radar map doesn't build while the old one runs on, and gives one that was built without it its own", () => {
    commit("v30", "mapless");
    const { status, stdout } = deploy();
    expect(status).toBe(0);
    expect(stdout).toContain("the one that runs stays");
    expect(existsSync(map())).toBe(false);
    // Not restarted, and also after the server starts anew it has its program, however many versions come and go.
    expect(restarted()).toEqual(["stormcentral-app v30"]);
    expect(readFileSync(program, "utf8")).toBe("v28");
    rmSync(path.join(app, "releases", running(), "mapless"));
    expect(deploy("--force").status).toBe(0);
    expect(readFileSync(map(), "utf8")).toBe("v30");
    expect(readFileSync(program, "utf8")).toBe("v30");
    expect(restarted()).toEqual(["stormcentral-app v30", "stormcentral-mosaic v30"]);
  });

  it("stops our own radar map while it builds, and lets it go on however that ends", () => {
    const paused = path.join(dir, "paused");
    writeFileSync(path.join(dir, "map-installed"), "");
    for (const how of [undefined, "broken", "sick"] as const) {
      rmSync(paused, { force: true });
      commit(`pause ${how}`, how);
      expect(deploy().status).toBe(how ? 1 : 0);
      expect(readFileSync(paused, "utf8")).toBe("stormcentral-mosaic stops\nstormcentral-mosaic goes on\n");
    }
    // Nothing new: it isn't touched.
    rmSync(paused);
    expect(deploy().status).toBe(0);
    expect(existsSync(paused)).toBe(false);
  });

  it("doesn't start our own radar map again when somebody switched it off during the build", () => {
    const paused = path.join(dir, "paused");
    rmSync(paused, { force: true });
    rmSync(path.join(dir, "restarted"), { force: true });
    // It still ran when the build began; from then on it's off.
    writeFileSync(path.join(dir, "map-off"), "");
    commit("switched off");
    expect(deploy().status).toBe(0);
    expect(readFileSync(paused, "utf8")).toBe("stormcentral-mosaic stops\n");
    expect(readFileSync(path.join(dir, "restarted"), "utf8")).not.toContain("mosaic");
    for (const f of [paused, path.join(dir, "map-off")]) rmSync(f);
  });

  it("doesn't start it either when it's switched off while its new version is packed", () => {
    rmSync(path.join(dir, "restarted"), { force: true });
    commit("off while packed", "off-while-packed");
    expect(deploy().status).toBe(0);
    expect(readFileSync(program, "utf8")).toBe("off while packed");
    expect(readFileSync(path.join(dir, "restarted"), "utf8")).not.toContain("mosaic");
    for (const f of ["paused", "map-off"]) rmSync(path.join(dir, f));
  });

  it("installs the chance for the next hour once for each content of it, and keeps the one that runs when that fails", () => {
    const AROUND = "stormcentral-next-hour.service runs\nstormcentral-next-hour.timer stops\nstormcentral-next-hour.timer goes on\nstormcentral-next-hour.service goes on\n";
    const folder = path.join(app, "next-hour");
    const current = () => readFileSync(path.join(folder, "current/country.py"), "utf8");
    const from = path.join(repo, "research/next-hour");
    const version = (text: string) => {
      mkdirSync(path.join(from, "weights"), { recursive: true });
      for (const f of ["mrms.py", "chosen.json", "within.json", "requirements.txt", "weights/net_a.onnx"]) writeFileSync(path.join(from, f), f);
      writeFileSync(path.join(from, "country.py"), text);
      commit(`next hour ${text}`);
    };
    // Python makes a folder with a pip that notes what it's asked for, and fails when a test says so.
    const inVenv = `#!/bin/bash\necho "$(basename "$0") $1 $*" >>${dir}/pip; [ ! -f ${dir}/no-pip ]\n`;
    writeFileSync(path.join(bin, "python3"), `#!/bin/bash\nmkdir -p "$3/bin"; for f in pip python; do printf '%s' '${inVenv}' >"$3/bin/$f"; chmod +x "$3/bin/$f"; done\n`, { mode: 0o755 });
    rmSync(path.join(dir, "map-installed"), { force: true });

    // Not asked for: nothing of it.
    version("one");
    expect(deploy().status).toBe(0);
    expect(existsSync(folder)).toBe(false);

    writeFileSync(path.join(dir, "next-hour-installed"), "");
    expect(deploy("--force").status).toBe(0);
    expect(current()).toBe("one");
    expect(readFileSync(path.join(dir, "pip"), "utf8")).toContain("--require-hashes");
    // The same content: nothing is installed again, and its timer pauses for the build.
    rmSync(path.join(dir, "pip"));
    rmSync(path.join(dir, "paused"), { force: true });
    rmSync(path.join(dir, "order"), { force: true });
    commit("something else");
    expect(deploy().status).toBe(0);
    expect(readFileSync(path.join(dir, "pip"), "utf8")).not.toContain("install");
    expect(readFileSync(path.join(dir, "paused"), "utf8")).toBe(AROUND);
    // Built and restarted before the run after it.
    expect(readFileSync(path.join(dir, "order"), "utf8")).toBe("run\nbuild\nrestart\nrun\n");

    // A run that hangs, one that fails, and a build that fails: the update goes its way, and the runs go on.
    for (const [trouble, extra, status] of [["run-hangs", undefined, 0], ["run-fails", undefined, 0], ["run-fails", "broken", 1]] as const) {
      writeFileSync(path.join(dir, trouble), "");
      rmSync(path.join(dir, "paused"));
      const next = commit(`${trouble} ${extra ?? ""}`, extra);
      const began = Date.now();
      expect(deploy().status, trouble).toBe(status);
      expect(Date.now() - began, trouble).toBeLessThan(150_000);
      expect(running() === next, trouble).toBe(status === 0);
      expect(readFileSync(path.join(dir, "paused"), "utf8"), trouble).toBe(AROUND);
      rmSync(path.join(dir, trouble));
    }

    writeFileSync(path.join(dir, "no-pip"), "");
    version("two");
    const failed = deploy();
    expect([failed.status, current()]).toEqual([0, "one"]);
    expect(failed.stdout).toContain("the one that was there stays");
    expect(readdirSync(folder)).toHaveLength(2);

    rmSync(path.join(dir, "no-pip"));
    expect(deploy("--force").status).toBe(0);
    expect(current()).toBe("two");
    expect(readdirSync(folder)).toHaveLength(2);

    // Its Python is gone (a newer Ubuntu): the same content is installed again.
    rmSync(path.join(folder, "current/venv/bin/python"));
    expect(deploy("--force").status).toBe(0);
    expect(existsSync(path.join(folder, "current/venv/bin/python"))).toBe(true);

    // Too little disk, or a disk that fills up under it: the update goes through to its end all the same.
    version("three");
    writeFileSync(path.join(bin, "df"), `#!/bin/bash\necho Avail; if [ -f ${dir}/asked-df ]; then echo 120M; else : >${dir}/asked-df; echo 5000M; fi\n`, { mode: 0o755 });
    const small = deploy();
    expect([small.status, current()], small.stdout + small.stderr).toEqual([0, "two"]);
    expect(small.stdout).toContain("Less than 1 GB of disk is free");
    rmSync(path.join(bin, "df"));
    rmSync(path.join(dir, "asked-df"));
    const cp = readFileSync(path.join(bin, "cp"), "utf8");
    writeFileSync(path.join(bin, "cp"), cp.replace("\nexec", `\ncase "$*" in *next-hour*) echo "cp: No space left on device" >&2; exit 1 ;; esac\nexec`));
    mkdirSync(path.join(app, "releases/half-built"));
    const full = deploy("--force");
    expect([full.status, current(), readdirSync(folder).length]).toEqual([0, "two", 2]);
    expect(full.stdout).toContain("Couldn't install the chance of rain in the next hour");
    expect(existsSync(path.join(app, "releases/half-built"))).toBe(false);
    // And when there was none before, it says so.
    rmSync(folder, { recursive: true });
    expect(deploy("--force").stdout).toContain("it isn't installed.");
    writeFileSync(path.join(bin, "cp"), cp);

    // Switched off while an update is built: it isn't started again.
    rmSync(path.join(dir, "paused"), { force: true });
    writeFileSync(path.join(dir, "switch-off"), "");
    commit("built meanwhile");
    expect(deploy().status).toBe(0);
    expect(readFileSync(path.join(dir, "paused"), "utf8")).toBe("stormcentral-next-hour.service runs\nstormcentral-next-hour.timer stops\n");
    rmSync(path.join(dir, "switch-off"));
    // The script runs some fifteen times here: 38 seconds beside four busy test runs.
  }, 240_000);

  it("never writes to the app's folder as root: its user could put a link there to any file of the server", () => {
    // Through all of the updates above: good and bad ones, rolled back, cleaned up after.
    expect(readdirSync(path.join(app, "releases")).length).toBeGreaterThan(1);
    const byRoot = readFileSync(path.join(dir, "as-root"), "utf8").trim().split("\n");
    expect(byRoot.filter((l) => l !== `chmod 600 ${dir}/lock` && l !== `touch ${dir}/lock`)).toEqual([]);
    // Nor does the shell itself.
    const lines = readFileSync(path.join(dir, "deploy.sh"), "utf8").split("\n");
    expect(lines.filter((l) => />\s*"?\$/.test(l) && !/^write\(\) \{ runuser /.test(l) && !/>"\$lock"\)?$/.test(l))).toEqual([]);
  });

  it("keeps its lock to root: whoever could open it, or was given it, could keep every update away", () => {
    expect(statSync(path.join(dir, "lock")).mode & 0o777).toBe(0o600);
    expect(existsSync(path.join(dir, "got-lock")) ? readFileSync(path.join(dir, "got-lock"), "utf8") : "").toBe("");
    // One from before that everybody can read. And its date says since when it's held.
    chmodSync(path.join(dir, "lock"), 0o644);
    utimesSync(path.join(dir, "lock"), 1, 1);
    expect(deploy().status).toBe(0);
    expect(Date.now() - statSync(path.join(dir, "lock")).mtimeMs).toBeLessThan(60_000);
    expect(statSync(path.join(dir, "lock")).mode & 0o777).toBe(0o600);
  });

  it("isn't held up by what the app's user puts into its folder: names like options, and pipes", () => {
    // As an option, "-V" makes grep say its version, and all is well; as a name, it's a set nobody has.
    mkdirSync(path.join(app, "places/-V"));
    daysAgo("-V", 4, "places");
    commit("odd names");
    expect(deploy().status).toBe(0);
    expect(existsSync(path.join(app, "places/-V"))).toBe(false);
    // Nobody ever writes into these.
    const pipes = ["deployed", "failed"].map((f) => path.join(app, f));
    for (const pipe of pipes) {
      rmSync(pipe, { force: true });
      spawnSync("mkfifo", [pipe]);
    }
    const { status, stdout } = spawnSync("bash", [path.join(dir, "deploy.sh")], { env, encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL" });
    expect([status, stdout]).toEqual([0, `Now running ${running()}.\n`]);
    expect(readFileSync(pipes[0]!, "utf8")).toBe(`${running()}\n`);
    // A link isn't followed, whatever it points to, also when it comes in the file's place just as that is read.
    writeFileSync(path.join(dir, "elsewhere"), `${running()}\n`);
    rmSync(pipes[0]!);
    symlinkSync(path.join(dir, "elsewhere"), pipes[0]!);
    expect(deploy().stdout).toContain("Now running");
    expect(lstatSync(pipes[0]!).isSymbolicLink()).toBe(false);
  });

  it("waits for another update when somebody asked for one, and then does its own", async () => {
    const next = commit("waited for");
    const lock = path.join(dir, "lock");
    // The other one goes on until this one says that it waits.
    const other = spawn("flock", [lock, "cat"], { stdio: ["pipe", "ignore", "ignore"] });
    spawnSync("bash", ["-c", `until ! flock -n ${lock} true; do sleep 0.02; done`]);
    const mine = spawn("bash", [path.join(dir, "deploy.sh"), "--force"], { env });
    let said = "";
    mine.stdout.setEncoding("utf8").on("data", (text: string) => {
      said += text;
      if (said.includes("already; waiting")) other.stdin.end();
    });
    const [status] = (await once(mine, "close")) as [number];
    expect([status, said]).toEqual([0, expect.stringMatching(/already; waiting[^]*Now running/)]);
    expect(running()).toBe(next);
  });

  it("doesn't build on a disk that's nearly full, and pauses nothing for it; the oldest version makes room first", () => {
    const releases = () => readdirSync(path.join(app, "releases"));
    for (const v of ["room 1", "room 2", "room 3"]) {
      commit(v);
      expect(deploy().status).toBe(0);
    }
    expect(releases()).toHaveLength(3);
    const before = running();
    writeFileSync(path.join(dir, "map-installed"), "");
    rmSync(path.join(dir, "map-off"), { force: true });
    rmSync(path.join(dir, "paused"), { force: true });
    const sha = commit("room 4");
    // Each version takes 1000 MB of the 4500 there are.
    writeFileSync(path.join(bin, "df"), `#!/bin/bash\necho Avail; echo $((SIZE - 1000 * $(ls ${app}/releases | wc -l)))M\n`, { mode: 0o755 });
    const sized = (mb: number) => spawnSync("bash", [path.join(dir, "deploy.sh")], { env: { ...env, SIZE: String(mb) }, encoding: "utf8" });
    const full = sized(3500);
    expect([full.status, running(), releases().length]).toEqual([1, before, 2]);
    expect(full.stdout).toContain("Less than 2 GB of disk is free, too little to build");
    expect(existsSync(path.join(dir, "paused"))).toBe(false);
    // Not a version that failed: it's built as soon as there's room, here by the version that went.
    expect(existsSync(path.join(app, "failed"))).toBe(false);
    expect([sized(4500).status, running()]).toEqual([0, sha]);
    rmSync(path.join(bin, "df"));
    rmSync(path.join(dir, "map-installed"), { force: true });
  });
});
