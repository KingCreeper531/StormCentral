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
  writeFileSync(path.join(dir, "failover.env"), "CF_API_TOKEN=t\nCF_ZONE_ID=z\nAPP_DOMAIN=app.test\nAPP_IP=192.0.2.1\nBACKUP_HOST=backup.test\nNTFY_TOPIC=topic\n");
  writeFileSync(
    path.join(dir, "bin/curl"),
    `#!/usr/bin/env bash
for a in "$@"; do last=$a; done
case "$*" in
  *ntfy.sh*) while [ "$1" != -d ]; do shift; done; echo "$2" >>${dir}/told ;;
  *api/health*) cat ${dir}/health 2>/dev/null || exit 22 ;;
  *"-X "*) echo "$*" >>${dir}/changed; echo '{"success":true}' ;;
  *) echo '{"success":true,"result":[{"type":"A","content":"192.0.2.1","proxied":true,"id":"r"}]}' ;;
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

  it("still moves the app to the backup after three minutes without it", () => {
    minutes(2, null);
    expect(lines("changed")).toEqual([]);
    minutes(1, null);
    expect(lines("changed")).toEqual([expect.stringContaining('"content":"backup.test"')]);
    expect(lines("told")).toEqual([expect.stringMatching(/runs on the backup/)]);
  });
});
