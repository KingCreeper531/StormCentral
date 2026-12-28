import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** The part of vps/setup.sh that clears away the live stream a server once ran, run for real in a folder of its own; systemctl is a few lines of shell. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const part = setup.slice(setup.indexOf("# ── The old live stream"), setup.indexOf("# The web app's settings (.env.example lists them)"));

let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "setup-old-stream-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function write(...files: string[]) {
  for (const f of files) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), "x");
  }
}
const files = () => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(dir, path.join(f.parentPath, f.name))).filter((f) => f !== "asked").sort();
const SETTINGS = "etc/stormcentral/setup.env";
const answers = (a: Record<string, string>) => {
  write(SETTINGS);
  writeFileSync(path.join(dir, SETTINGS), Object.entries(a).map(([k, v]) => `${k}=${v}\n`).join(""));
};

/** Runs it, with what is in setup.env, as setup.sh does. `user` is the one the stream ran as: whoever runs this test, so what write() makes is its own. */
function run({ env = {}, user = userInfo().username, stuck = "" }: { env?: Record<string, string>; user?: string; stuck?: string } = {}) {
  const script = `set -euo pipefail
main() {
BASE=${dir}/opt/stormcentral CONF=${dir}/etc/stormcentral SETTINGS=${dir}/${SETTINGS} SVC_USER=${user}
DOMAIN="" APP_DOMAIN="" OWN_RADAR="no" NEXT_HOUR="no" SECOND_CODE="" FORECAST_ON="second" WATCHER_IP="" WATCH_DOMAIN="" WATCH_IP="" CF_API_TOKEN="" NTFY_TOPIC="" BACKUP_HOST=backup.test
[ -f "$SETTINGS" ] && . "$SETTINGS"
say() { echo "$*"; }
warn() { echo "!! $*"; }
systemctl() {
  echo "$*" >>${dir}/asked
  case $1 in cat) [ -e "${dir}/units/$2" ] ;; disable) [ "$3" != "${stuck}" ] ;; esac
}
${part.replaceAll("/etc/systemd/system", `${dir}/units`).replaceAll("find /tmp ", `find ${dir}/tmp `)}
echo "on to the parts"
}
main`;
  rmSync(path.join(dir, "asked"), { force: true });
  const { stdout, stderr, status } = spawnSync("bash", ["-c", script], { encoding: "utf8", env: { ...process.env, ...env } });
  expect(status, stderr).toBe(0);
  expect(stderr).toBe("");
  const asked = existsSync(path.join(dir, "asked")) ? readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n") : [];
  return { said: stdout, asked, saved: readFileSync(path.join(dir, SETTINGS), "utf8") };
}

/** The other parts of a server: none of it may change. */
const OTHERS = [
  "etc/caddy/Caddyfile",
  "etc/stormcentral/app.env",
  "etc/stormcentral/failover.env",
  "opt/stormcentral/StormCentral/pro-server/.env",
  "opt/stormcentral/app/current/server.js",
  "tmp/node-compile-cache/x",
  "tmp/stormcentral-other/x",
  "units/stormcentral-app-deploy.service",
  "units/stormcentral-app-deploy.timer",
  "units/stormcentral-app.service",
  "units/stormcentral-failover.service",
  "units/stormcentral-failover.timer",
];
const CHROMIUM = ["tmp/.org.chromium.Chromium.aB3dE6/x", "tmp/org.chromium.Chromium.aB3dE6/x", "tmp/playwright-artifacts-aB3dE6/x"];
const STREAM = [
  ...CHROMIUM,
  "etc/stormcentral/stream.env",
  "opt/stormcentral/browsers/chromium/chrome",
  "opt/stormcentral/stream-state.json",
  "opt/stormcentral/stream/director.mjs",
  "tmp/scl-chat-aB3/x",
  "tmp/scl-chromium-aB3/x",
  "tmp/stormcentral-chromium/x",
  "tmp/stormcentral-segments/x",
  "units/stormcentral-stream-restart.service",
  "units/stormcentral-stream-restart.timer",
  "units/stormcentral-stream.service",
];
const VERTICAL = ["etc/stormcentral/stream-vertical.env", "opt/stormcentral/stream-vertical-state.json", "tmp/stormcentral-chromium-vertical/x", "tmp/stormcentral-segments-vertical/x", "units/stormcentral-stream-vertical.service"];
const OLLAMA = ["units/ollama.service", "usr/share/ollama/models/x"];
const DROP_IN = "units/ollama.service.d/stormcentral.conf";
const KEYS = { YT_STREAM_KEY: "secret-1", YT_VERTICAL_STREAM_KEY: "secret-2", YT_CLIENT_ID: "secret-3", YT_CLIENT_SECRET: "secret-4", YT_REFRESH_TOKEN: "secret-5", ANTHROPIC_API_KEY: "secret-6", GEMINI_API_KEY: "secret-7", STREAM_EXTRA_OUTPUTS: "rtmp://secret-8" };
const stop = (unit: string) => [`disable --now ${unit}`, `reset-failed ${unit}`];

describe.skipIf(process.platform !== "linux")("vps/setup.sh on a server that may have run the live stream", () => {
  it("does nothing where there never was one", () => {
    write(...OTHERS, ...OLLAMA);
    answers({ APP_DOMAIN: "app.test", WATCHER_IP: "192.0.2.1" });
    const before = files();
    // Somebody's own Ollama stays on, whatever is set in the shell.
    const { said, asked, saved } = run({ env: { AI: "yes" } });
    expect(files()).toEqual(before);
    expect(asked).toEqual([]);
    expect(said).toBe("on to the parts\n");
    expect(saved).toBe("DOMAIN=''\nAPP_DOMAIN=app.test\nOWN_RADAR=no\nNEXT_HOUR=no\nSECOND_CODE=''\nFORECAST_ON=second\nWATCHER_IP=192.0.2.1\nWATCH_DOMAIN=''\nWATCH_IP=''\nCF_API_TOKEN=''\nBACKUP_HOST=backup.test\nNTFY_TOPIC=''\n");
  });

  it("stops the main stream and takes its files and keys away, and nothing else", () => {
    write(...OTHERS, ...OLLAMA, ...STREAM);
    answers({ ...KEYS, YT_VERTICAL_STREAM_KEY: "''", AI: "no", DOMAIN: "pro.test", APP_DOMAIN: "app.test" });
    const { said, asked, saved } = run();
    expect(files()).toEqual([...OTHERS, ...OLLAMA, SETTINGS].sort());
    expect(asked).toEqual([...stop("stormcentral-stream-restart.timer"), ...stop("stormcentral-stream-restart.service"), ...stop("stormcentral-stream.service"), "daemon-reload"]);
    expect(said).toContain("The live stream is gone from this server");
    expect(said).toMatch(/on to the parts\n$/);
    expect(said).not.toContain("Ollama");
    expect(saved).toContain("DOMAIN=pro.test\nAPP_DOMAIN=app.test\n");
    expect(saved).not.toMatch(/secret|YT_|^AI=/m);
  });

  it("takes both streams away and turns off the Ollama that was installed for them, once", () => {
    write(...OTHERS, ...OLLAMA, DROP_IN, ...STREAM, ...VERTICAL);
    answers({ ...KEYS, AI: "yes", APP_DOMAIN: "app.test" });
    const first = run();
    expect(files()).toEqual([...OTHERS, ...OLLAMA, SETTINGS].sort());
    expect(existsSync(path.join(dir, "units/ollama.service.d"))).toBe(false);
    expect(first.asked).toEqual(expect.arrayContaining([...stop("stormcentral-stream-vertical.service"), "disable --now ollama.service"]));
    expect(first.said.split("\n").filter((l) => l.includes("Ollama"))).toEqual([expect.stringContaining("can be uninstalled")]);
    expect(first.saved).not.toMatch(/secret|YT_|^AI=/m);
    const before = files();
    const again = run();
    expect(again).toEqual({ said: "on to the parts\n", asked: [], saved: first.saved });
    expect(files()).toEqual(before);
  });

  it("doesn't say Ollama is off when it couldn't be turned off, but how to do it", () => {
    write(...OLLAMA);
    answers({ AI: "yes", APP_DOMAIN: "app.test" });
    const { said } = run({ stuck: "ollama.service" });
    expect(said.split("\n").filter((l) => /ollama/i.test(l))).toEqual([expect.stringMatching(/^!! Couldn't turn off Ollama.*sudo systemctl disable --now ollama$/)]);
  });

  it("leaves what other users have in /tmp alone, whatever it's called", () => {
    const theirs = [...CHROMIUM, "tmp/scl-chat-aB3/x", "tmp/stormcentral-chromium/x"];
    write(...theirs);
    answers({ APP_DOMAIN: "app.test" });
    run({ user: "nobody" });
    expect(files()).toEqual([...theirs, SETTINGS].sort());
    run();
    expect(files()).toEqual([SETTINGS]);
  });

  it("keeps somebody's own settings for Ollama, and leaves it on when the answer was no", () => {
    write(...OLLAMA, DROP_IN, "units/ollama.service.d/override.conf");
    answers({ AI: "no", APP_DOMAIN: "app.test" });
    const { said, asked } = run();
    expect(asked).toEqual(["daemon-reload", "cat ollama.service"]);
    expect(said).toContain("Ollama, once set up for the stream, stays as it is.");
    expect(files()).toEqual([...OLLAMA, "units/ollama.service.d/override.conf", SETTINGS].sort());
  });

  it("ends with a word about it, not an error, when the stream was the server's only part", () => {
    write(...STREAM);
    answers({ ...KEYS, AI: "yes" });
    const { said, saved } = run();
    expect(files()).toEqual([SETTINGS]);
    expect(said).toMatch(/The live stream was this server's only part, so there's nothing left for it to run\. .*\n$/);
    expect(saved).not.toMatch(/secret|YT_|^AI=/m);
    expect(run().said).toBe("\nNo part picked, so nothing was installed. To pick one, run the same command again.\n");
  });
});
