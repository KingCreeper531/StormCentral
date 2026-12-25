import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The part of vps/setup.sh that writes Cloudflare's cache rules, run for real; the app server and Cloudflare are a few lines of shell. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8");
const part = setup.slice(setup.indexOf("  # Cache the app's feeds at Cloudflare"), setup.indexOf('\n  umask 077\n  cat >"$CONF/failover.env"'));

const PAGE_HEADER = "cloudflare-cdn-cache-control: public, max-age=60";
const [FEEDS, PAGE, AHEAD] = ["Storm Central: cache the app's feeds", "Storm Central: cache the app's page", "Storm Central: cache the main screens asked for ahead"];
const theirs = { expression: '(http.host eq "x.test")', action: "set_cache_settings", action_parameters: { cache: false }, description: "Somebody else's", enabled: false };

function run({ header = PAGE_HEADER, ahead = PAGE_HEADER, alwaysOnline = "off", rules = [] as { description: string }[], answer = { success: true, result: { rules } } as object | string } = {}) {
  const script = `set -euo pipefail
CF=x ZONE_ID=z ZONE_NAME=app.test WATCH_DOMAIN=www.app.test WATCH_IP=192.0.2.1
warn() { echo "$*" >&2; }
curl() { case "$*" in *next-router-prefetch*) h=$AHEAD ;; *) h=$HEADER ;; esac; case $h in down) return 7 ;; 502) printf 'HTTP/2 502\\r\\n' ;; *) printf 'HTTP/2 200\\r\\n%s\\r\\n' "$h" ;; esac; }
cfapi() {
  case "$*" in
    *always_online) echo "$ALWAYS_ONLINE" ;;
    -X*) printf '%s' "$5" >&3; echo '{"success":true}' ;;
    *) printf '%s' "$RULES" ;;
  esac
}
${part}`;
  const env = { ...process.env, HEADER: header, AHEAD: ahead, ALWAYS_ONLINE: alwaysOnline ? JSON.stringify({ success: true, result: { value: alwaysOnline } }) : '{"success":false}', RULES: typeof answer === "string" ? answer : JSON.stringify(answer) };
  // What it sends to Cloudflare comes out on a pipe of its own.
  const { output, stderr, status } = spawnSync("bash", ["-c", script], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe", "pipe"] });
  expect(status, stderr).toBe(0);
  return { sent: output[3], rules: (JSON.parse(output[3] || '{"rules":[]}') as { rules: { description: string; expression: string }[] }).rules, said: stderr };
}

describe.skipIf(process.platform !== "linux")("vps/setup.sh's cache rules", () => {
  it("are for the feeds, the page and the main screens, beside the zone's own", () => {
    const first = run({ rules: [theirs] });
    expect(first.rules.map((r) => r.description)).toEqual([theirs.description, FEEDS, PAGE, AHEAD]);
    expect(first.rules[0]).toEqual(theirs);
    expect(first.rules[2]!.expression).toBe('(http.host eq "www.app.test" and http.request.uri.path eq "/" and not http.request.uri.query contains "_rsc=" and not has_key(http.request.headers, "rsc") and not has_key(http.request.headers, "next-router-prefetch") and not has_key(http.request.headers, "next-router-segment-prefetch"))');
    expect(first.rules[3]!.expression).toContain('and any(http.request.headers["rsc"][*] eq "1") and has_key(http.request.headers, "next-router-prefetch") and not has_key(http.request.headers, "next-router-state-tree")');
    expect(first.said).toBe("");
    // Run again, they are replaced, not added twice.
    expect(run({ rules: first.rules }).rules).toEqual(first.rules);
  });

  it("leave the page out until the app says how long it may be kept, and take its rule away again", () => {
    const { rules, said } = run({ header: "cache-control: s-maxage=31536000", rules: [{ description: PAGE }] });
    expect(rules.map((r) => r.description)).toEqual([FEEDS]);
    expect(said).toContain("doesn't say yet");
  });

  it("stay as they are while the app server doesn't answer: that says nothing about the page", () => {
    const rules = run({ rules: [theirs] }).rules;
    for (const header of ["down", "502"]) {
      const now = run({ header, rules });
      expect(now.rules.map((r) => r.description).sort()).toEqual([theirs.description, FEEDS, PAGE, AHEAD].sort());
      for (const r of rules) expect(now.rules).toContainEqual(r);
      expect(now.said).toContain("doesn't answer right now");
      // None is made up either.
      expect(run({ header }).rules.map((r) => r.description)).toEqual([FEEDS]);
    }
    expect(run({ ahead: "down", rules }).rules.map((r) => r.description).sort()).toEqual([theirs.description, FEEDS, PAGE, AHEAD].sort());
  });

  it("leave the main screens out until the app says how long they may be kept: Next.js says a year", () => {
    expect(run({ ahead: "cache-control: s-maxage=31536000" }).rules.map((r) => r.description)).toEqual([FEEDS, PAGE]);
  });

  it("leave the page out while Always Online would hide that the server is down", () => {
    const { rules, said } = run({ alwaysOnline: "on" });
    expect(rules.map((r) => r.description)).toEqual([FEEDS]);
    expect(said).toContain("Always Online");
    expect(run({ alwaysOnline: "" }).rules.map((r) => r.description)).toEqual([FEEDS]);
  });

  it("are sent only when Cloudflare said which ones are there: sending replaces all of the zone's", () => {
    const none = { success: false, errors: [{ code: 10003, message: "could not find entrypoint ruleset" }], result: null };
    expect(run({ answer: none }).rules.map((r) => r.description)).toEqual([FEEDS, PAGE, AHEAD]);
    for (const answer of [{ success: false, errors: [{ code: 10000, message: "Authentication error" }], result: null }, { success: false }, { success: true, result: null }, "<html>502</html>", ""]) {
      const { sent, said } = run({ answer });
      expect(sent, JSON.stringify(answer)).toBe("");
      expect(said).toContain("stay as they are");
    }
  });
});
