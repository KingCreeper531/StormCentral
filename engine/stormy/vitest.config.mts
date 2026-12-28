import path from "node:path";
import { defineConfig, mergeConfig } from "vitest/config";
import base from "../../vitest.config.mts";

const root = path.resolve(import.meta.dirname, "../..");
export default mergeConfig(base, defineConfig({
  root,
  test: {
    include: ["engine/stormy/native.test.ts"],
    // How the loader copes when WebAssembly itself gives out: a memory that can't grow, a stack that's too small.
    exclude: ["src/lib/stormy/runtime.test.ts"],
    setupFiles: [path.join(import.meta.dirname, "native.setup.ts")],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
}));
