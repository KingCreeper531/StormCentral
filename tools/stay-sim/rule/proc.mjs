import { fork } from "node:child_process";
import { mkdtempSync, readdirSync } from "node:fs";
const D = import.meta.dirname;
for (const [how, wait] of [["disconnect", 1000], ["SIGKILL", 1000]]) {
  const dir = mkdtempSync(D + "/../res/disk-");
  const c = fork(D + "/out/w.mjs", { serialization: "advanced" });
  const got = await new Promise((r) => { c.on("message", r); c.send({ source: "is", now: Date.now() && Date.parse("2026-12-29T23:30:00Z"), dir }); });
  await new Promise((r) => setTimeout(r, wait));
  how === "SIGKILL" ? c.kill("SIGKILL") : c.disconnect();
  await new Promise((r) => c.on("exit", r));
  console.log(`answered with ${got.warnings.length} warning(s); ${how} ${wait} ms later; on the disk:`, readdirSync(dir));
}
