/** For Vitest (`npm run stormy:native -- --test`): the tests of Stormy and of everything written in it run on machine code instead of WebAssembly. */
import { appendFileSync } from "node:fs";
import path from "node:path";
import { afterAll, expect, vi } from "vitest";
import { nativeHas, sameMath, takeOver, teach, teachKernels } from "./native";

vi.mock("@/lib/stormy/compiler/compile", async (original) => {
  const real = await original<typeof import("@/lib/stormy/compiler/compile")>();
  return {
    ...real,
    compile(source: string, options?: Parameters<typeof real.compile>[1]) {
      const c = real.compile(source, options);
      if (nativeHas(source, options)) teach("test", source, options, c.wasm);
      return c;
    },
  };
});

sameMath();
teachKernels();
const count = takeOver();
/** A list of what ran as machine code: a run where nothing did would pass for the wrong reason. */
afterAll(() => {
  if (process.env.STORMY_COUNTS) appendFileSync(process.env.STORMY_COUNTS, `${path.basename(expect.getState().testPath ?? "?")} native ${count.opened} webassembly ${count.left}\n`);
});
