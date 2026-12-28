import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { keptHelper } from "./helper";

it("whatever happens in the helper, the app goes on and the next question is answered", async () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "helper-")), "x.mjs");
  writeFileSync(
    file,
    `const parentPort = { postMessage: (x) => process.send(x) };
     process.on("disconnect", () => process.exit());
     process.on("message", (m) => {
       if (m === "throw") throw new Error("a broken file");
       if (m === "exit") process.exit(3);
       if (m === "hang") for (;;);
       if (m === "eat") { const all = []; for (;;) all.push(new Array(10_000).fill(m)); }
       if (m === "later") { parentPort.postMessage("ok"); setTimeout(() => { throw new Error("after its answer"); }, 20); return; }
       parentPort.postMessage([m, process.env.AUTH_SECRET ?? null]);
     });`,
  );
  vi.stubEnv("AUTH_SECRET", "ours");
  const t = keptHelper(file, 64, 3_000);
  const ok = () => expect(t.ask("hello")).resolves.toEqual(["hello", null]);
  await ok();
  await expect(t.ask("throw")).rejects.toThrow("ended (1)");
  await ok();
  await expect(t.ask("exit")).rejects.toThrow("ended (3)");
  await ok();
  await expect(t.ask("eat")).rejects.toThrow("ended (SIGABRT)");
  await ok();
  await expect(t.ask("hang")).rejects.toThrow("took too long");
  await ok();
  await expect(t.ask("later")).resolves.toBe("ok");
  await new Promise((r) => setTimeout(r, 150));
  await ok();
  t.stop();
  vi.unstubAllEnvs();
}, 20_000);
