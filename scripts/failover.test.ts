import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** vps/failover.sh run for real, with a stand-in for curl: the app server, Cloudflare and ntfy.sh. */
let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "failover-"));
  mkdirSync(path.join(dir, "bin"));
  writeFileSync(path.join(dir, "failover.env"), "CF_API_TOKEN=the-token\nCF_ZONE_ID=z\nAPP_DOMAIN=app.test\nAPP_IP=192.0.2.1\nBACKUP_HOST=backup.test\nNTFY_TOPIC=the-topic\n");
  writeFileSync(
    path.join(dir, "bin/curl"),
    `#!/usr/bin/env bash
echo "$*" >>${dir}/args
said="$*"
for a in "$@"; do case "$a" in /dev/fd/* | @/dev/fd/*) said+=" $(cat "\${a#@}")" ;; esac; done
echo "$said" >>${dir}/said
case "$said" in
  *ntfy.sh*) while [ "$1" != -d ]; do shift; done; echo "$2" >>${dir}/told ;;
  *backup.test/api/health*) cat ${dir}/backup 2>/dev/null || exit 22 ;;
  *--resolve*api/health*) cat ${dir}/health 2>/dev/null || exit 22 ;;
  *api/health*) cat ${dir}/public 2>/dev/null || exit 22 ;;
  *"-X "*) echo "$*" >>${dir}/changed; echo '{"success":true}' ;;
  *) if [ -f ${dir}/on-backup ]; then echo '{"success":true,"result":[{"type":"CNAME","content":"backup.test","proxied":true,"id":"r"}]}'; else echo '{"success":true,"result":[{"type":"A","content":"192.0.2.1","proxied":true,"id":"r"}]}'; fi ;;
esac
`,
    { mode: 0o755 },
  );
  const script = readFileSync(path.resolve(import.meta.dirname, "../vps/failover.sh"), "utf8");
  writeFileSync(path.join(dir, "failover.sh"), script.replaceAll("/etc/stormcentral", dir).replace("/run/stormcentral/failover", path.join(dir, "state")));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const lines = (file: string) => {
  try {
    return readFileSync(path.join(dir, file), "utf8").trim().split("\n");
  } catch {
    return [];
  }
};
let clock = 1_800_000_000;
const run = (at = (clock += 60)) => {
  const ran = spawnSync("bash", [path.join(dir, "failover.sh")], { env: { ...process.env, FAILOVER_NOW: String(at), PATH: `${dir}/bin:${process.env.PATH}` }, encoding: "utf8" });
  expect(ran.status, ran.stderr).toBe(0);
  expect(ran.stderr).toBe("");
};
/** So many minutes with this answer of the app's server; null: none. */
function minutes(n: number, health: object | null) {
  rmSync(path.join(dir, "health"), { force: true });
  if (health) writeFileSync(path.join(dir, "health"), JSON.stringify(health));
  for (let i = 0; i < n; i++) run();
}

describe.skipIf(process.platform !== "linux")("vps/failover.sh", () => {
  const push = (state: string) => ({ ok: true, host: "server", push: { state } });

  it("says once that warnings for closed phones are stuck, once that they work again, and switches nothing for it", () => {
    minutes(2, push("late"));
    minutes(1, push("on"));
    expect(lines("told")).toEqual([]);
    minutes(6, push("late"));
    expect(lines("told")).toEqual([expect.stringMatching(/^Warnings for closed phones are late: .*National Weather Service.*still check by themselves\.$/)]);
    minutes(3, push("on"));
    expect(lines("told")).toHaveLength(2);
    expect(lines("told")[1]).toBe("Warnings for closed phones work again.");
    minutes(3, push("failing"));
    expect(lines("told")[2]).toMatch(/failing: the push service refuses them/);
    expect(lines("changed")).toEqual([]);
  });

  it("says nothing of them where they are off, or for a version that doesn't know them", () => {
    minutes(4, push("off"));
    minutes(4, { ok: true });
    minutes(4, push("recording"));
    expect(lines("told")).toEqual([]);
  });

  it("shows other users of the server neither the token nor the topic", () => {
    writeFileSync(path.join(dir, "backup"), '{"ok":true}');
    minutes(3, null);
    // All a list of processes has of it, and what reached curl.
    expect(lines("args").join("\n")).not.toMatch(/the-token|the-topic/);
    const said = lines("said").join("\n");
    expect(said).toMatch(/-X .*Authorization: Bearer the-token$/m);
    expect(said).toMatch(/url = "https:\/\/ntfy\.sh\/the-topic"$/m);
    // vps/setup.sh asks Cloudflare the same way.
    const cfapi = /^ *cfapi\(\) .*$/m.exec(readFileSync(path.resolve(import.meta.dirname, "../vps/setup.sh"), "utf8"))![0];
    rmSync(path.join(dir, "args"));
    rmSync(path.join(dir, "said"));
    spawnSync("bash", ["-c", `CF_API_TOKEN=$(sed -n s/^CF_API_TOKEN=//p ${dir}/failover.env)\n${cfapi}\ncfapi x`], { env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}` } });
    expect(lines("args")).toEqual([expect.not.stringContaining("the-token")]);
    expect(lines("said")).toEqual([expect.stringMatching(/ x Authorization: Bearer the-token$/)]);
  });

  it("still moves the app to the backup after three minutes without it", () => {
    writeFileSync(path.join(dir, "backup"), '{"ok":true,"host":"vercel"}');
    minutes(2, null);
    expect(lines("changed")).toEqual([]);
    minutes(1, null);
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"backup.test"')]);
    expect(lines("told")).toEqual([expect.stringMatching(/runs on the backup \(backup\.test, version unknown\)/)]);
  });

  it.each([["says nothing", null], ["is switched off, with a page of its host", "<html>This deployment is paused</html>"], ["isn't well", '{"ok":false}']])("doesn't move it to a backup that %s, and says so once", (_, says) => {
    if (says) writeFileSync(path.join(dir, "backup"), says);
    minutes(9, null);
    expect(lines("changed")).toEqual([]);
    expect(lines("told")).toEqual([expect.stringMatching(/^SERVER DOWN, COPY DEAD, NOTHING SWITCHED: .*\(backup\.test\) doesn't say it's well\./)]);
    // The next time the server is down it's told again; and a backup that is back by then is used.
    minutes(1, push("off"));
    minutes(3, null);
    expect(lines("told")).toHaveLength(2);
    writeFileSync(path.join(dir, "backup"), '{"ok":true}');
    minutes(1, null);
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"backup.test"')]);
  });

  it("leaves a backup that dies while it's in use, not for one lost answer", () => {
    writeFileSync(path.join(dir, "on-backup"), "");
    writeFileSync(path.join(dir, "backup"), '{"ok":true}');
    minutes(5, null);
    rmSync(path.join(dir, "backup"));
    minutes(2, null);
    expect(lines("changed")).toEqual([]);
    minutes(1, null);
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"192.0.2.1"')]);
    expect(lines("told")).toEqual([expect.stringMatching(/^SERVER DOWN, COPY DEAD, THE ADDRESS LEAVES THE COPY: /)]);
  });

  const copy = (says: object | null) => (says ? writeFileSync(path.join(dir, "backup"), JSON.stringify(says)) : rmSync(path.join(dir, "backup"), { force: true }));
  const onBackup = (yes: boolean) => (yes ? writeFileSync(path.join(dir, "on-backup"), "") : rmSync(path.join(dir, "on-backup"), { force: true }));

  it("says which version the backup is", () => {
    copy({ ok: true, version: '08b9b6da0b1c2d3e4f"; x' });
    minutes(3, null);
    expect(lines("told")).toEqual([expect.stringContaining("(backup.test, version 08b9b6da0b1c)")]);
  });

  it("switches nothing while the app answers at its public address, and says once that its own way there is broken", () => {
    copy({ ok: true });
    writeFileSync(path.join(dir, "public"), '{"ok":true,"host":"server"}');
    minutes(8, null);
    expect(lines("changed")).toEqual([]);
    expect(lines("told")).toEqual([expect.stringMatching(/^The watcher can't reach the app server directly, but the app answers at app\.test/)]);
    // A copy's answer there isn't the server's.
    writeFileSync(path.join(dir, "public"), '{"ok":true,"host":"vercel"}');
    minutes(1, null);
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"backup.test"')]);
  });

  it("goes back at once to a server that's well when the backup in use isn't, else after five minutes", () => {
    onBackup(true);
    copy({ ok: true });
    minutes(4, push("off"));
    expect(lines("changed")).toEqual([]);
    copy(null);
    minutes(1, null);
    minutes(1, push("off"));
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"192.0.2.1"')]);
    expect(lines("told")).toEqual([expect.stringMatching(/^Back on the main server/)]);
  });

  it("goes back to a backup it has left only when that was well three times in a row", () => {
    onBackup(true);
    minutes(3, null);
    onBackup(false);
    expect(lines("changed")).toHaveLength(1);
    for (let i = 0; i < 3; i++) {
      copy({ ok: true });
      minutes(2, null);
      copy(null);
      minutes(1, null);
    }
    expect(lines("changed")).toHaveLength(1);
    copy({ ok: true });
    minutes(3, null);
    expect(lines("changed")).toHaveLength(2);
    expect(lines("changed")[1]).toContain('"content":"backup.test"');
    // Left once more, it says so once more.
    onBackup(true);
    copy(null);
    minutes(3, null);
    expect(lines("told").map((l) => l.slice(0, 11))).toEqual(["SERVER DOWN", "The app ser", "SERVER DOWN"]);
  });

  it("counts a minute once, however many runs there are in it", async () => {
    copy({ ok: true });
    for (let i = 0; i < 6; i++) run(clock + 60 + i);
    expect(lines("state/fails")).toEqual(["1"]);
    // Another run is at it.
    const other = spawn("flock", [path.join(dir, "state/lock"), "-c", "echo in; read -r _"], { stdio: ["pipe", "pipe", "ignore"] });
    const gone = once(other, "exit");
    await once(other.stdout, "data");
    minutes(1, null);
    expect(lines("state/fails")).toEqual(["1"]);
    other.stdin.end("\n");
    await gone;
    minutes(1, null);
    expect(lines("state/fails")).toEqual(["2"]);
  });

  it("counts in memory, which a full disk doesn't stop", () => {
    const script = readFileSync(path.resolve(import.meta.dirname, "../vps/failover.sh"), "utf8");
    expect(script).toMatch(/^STATE=\/run\//m);
    // Nothing else is written, anywhere.
    expect(script.replaceAll('>"$STATE/', "").replace(/>\s?(\/dev\/null|&\d)/g, "")).not.toMatch(/[^-<=&]>>?\s?["$/\w]/);
  });

  it.each([["empty", ""], ["full of something else", "x y\n"], ["cut short", "0\n08"], ["a number with a zero before it", "08\n"]])("still does its work when its own files are %s", (_, left) => {
    mkdirSync(path.join(dir, "state"));
    const spoil = () => ["ran", "fails", "oks", "backup_fails", "backup_oks", "push_late"].forEach((f) => writeFileSync(path.join(dir, "state", f), left));
    copy({ ok: true });
    spoil();
    minutes(4, null);
    expect(lines("changed")[0]).toContain('"content":"backup.test"');
    spoil();
    minutes(1, push("late"));
    expect(lines("state/fails")).toEqual(["0"]);
  });
});
