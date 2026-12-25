import { spawnSync } from "node:child_process";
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
  *api/health*) cat ${dir}/health 2>/dev/null || exit 22 ;;
  *"-X "*) echo "$*" >>${dir}/changed; echo '{"success":true}' ;;
  *) if [ -f ${dir}/on-backup ]; then echo '{"success":true,"result":[{"type":"CNAME","content":"backup.test","proxied":true,"id":"r"}]}'; else echo '{"success":true,"result":[{"type":"A","content":"192.0.2.1","proxied":true,"id":"r"}]}'; fi ;;
esac
`,
    { mode: 0o755 },
  );
  const script = readFileSync(path.resolve(import.meta.dirname, "../vps/failover.sh"), "utf8");
  writeFileSync(path.join(dir, "failover.sh"), script.replaceAll("/etc/stormcentral", dir).replace("/var/lib/stormcentral/failover", path.join(dir, "state")));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const lines = (file: string) => {
  try {
    return readFileSync(path.join(dir, file), "utf8").trim().split("\n");
  } catch {
    return [];
  }
};
/** So many minutes with this answer of the app's server; null: none. */
function minutes(n: number, health: object | null) {
  rmSync(path.join(dir, "health"), { force: true });
  if (health) writeFileSync(path.join(dir, "health"), JSON.stringify(health));
  for (let i = 0; i < n; i++) {
    const run = spawnSync("bash", [path.join(dir, "failover.sh")], { env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}` }, encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stderr).toBe("");
  }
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
    expect(lines("told")).toEqual([expect.stringMatching(/runs on the backup/)]);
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
});
