// @ts-check
import { spawn } from "node:child_process";
import { once } from "node:events";
import { expect, it } from "vitest";

it("goes on when nobody reads any more what it prints, and doesn't write about that without end", async () => {
  const code = `const { createLog } = await import(${JSON.stringify(new URL("./log.mjs", import.meta.url).href)});
    const { mkdtempSync, readFileSync } = await import("node:fs");
    const file = mkdtempSync((await import("node:os")).tmpdir() + "/log-") + "/main.log", log = createLog(file);
    process.on("uncaughtException", (err) => log("error: " + err.message));
    log("one");
    setTimeout(() => log("two"), 500);
    setTimeout(() => (console.error(readFileSync(file, "utf8").trim().split("\\n").length), process.exit()), 800);`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, STORMCENTRAL_QUIET: "" } });
  let said = "";
  child.stderr.on("data", (d) => (said += d));
  await once(child.stdout, "data");
  child.stdout.destroy();
  await once(child, "close");
  expect(said.trim()).toBe("2");
});
