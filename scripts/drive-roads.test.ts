import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** What the server fetches the roads for the weather along a drive with: written by vps/forecast.sh, run here for real on files of its own. */
const setup = readFileSync(path.resolve(import.meta.dirname, "../vps/forecast.sh"), "utf8");
const script = /cat >\/usr\/local\/bin\/stormcentral-drive-roads <<EOF\n([\s\S]*?)\nEOF\n/.exec(setup)![1]!;

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "drive-roads-"));
  mkdirSync(path.join(dir, "from"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const publish = (roads: string, sum = createHash("sha256").update(roads).digest("hex")) => {
  writeFileSync(path.join(dir, "from/roads.bin.gz"), gzipSync(roads));
  writeFileSync(path.join(dir, "from/roads.bin.sha256"), `${sum}  roads.bin\n`);
};
function run() {
  // As the shell writes it out of the here-document.
  const text = script.replaceAll("\\$", "$").replaceAll("TO=$FC/roads.bin", `TO=${dir}/roads.bin`).replaceAll("systemctl", `echo >>${dir}/asked`);
  const { status } = spawnSync("bash", ["-c", text], { encoding: "utf8", env: { ...process.env, DRIVE_ROADS_FROM: `file://${dir}/from` } });
  const read = (f: string) => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), "utf8").trim() : null);
  const asked = read("asked");
  rmSync(path.join(dir, "asked"), { force: true });
  return { ok: status === 0, roads: read("roads.bin"), asked, rest: existsSync(path.join(dir, "roads.bin.new")) };
}

describe.skipIf(process.platform !== "linux")("fetching the roads", () => {
  it("starts the drives with the first ones too, and leaves them alone while nothing is new", () => {
    expect(run()).toMatchObject({ ok: false, roads: null, asked: null });
    publish("one");
    // Not try-restart: that does nothing for a service that was waiting for these.
    expect(run()).toEqual({ ok: true, roads: "one", asked: "restart stormcentral-drive", rest: false });
    expect(run()).toMatchObject({ ok: true, asked: null });
    publish("two");
    expect(run()).toMatchObject({ roads: "two", asked: "restart stormcentral-drive" });
  });

  it("keeps the ones it has when the new ones aren't what their sum says", () => {
    publish("one");
    run();
    publish("cut sho", "a".repeat(64));
    expect(run()).toEqual({ ok: false, roads: "one", asked: null, rest: false });
    publish("two", "<html>not found</html>");
    expect(run()).toMatchObject({ ok: false, roads: "one", asked: null });
  });
});
