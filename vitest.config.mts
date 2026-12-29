import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Tests run server modules directly; the marker only matters to bundlers.
      "server-only": path.resolve(import.meta.dirname, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    // The radar math takes a second or two, and several times that beside other work. Tests of speed have limits of their own.
    testTimeout: 20_000,
    environment: "node",
    include: ["src/**/*.test.ts", "shorts/**/*.test.ts", "desktop/*.test.mjs", "scripts/**/*.test.ts", "stories/**/*.test.ts", "record/**/*.test.ts", "outlook/**/*.test.ts", "forecast-server/*.test.ts", "drive-server/*.test.ts", "radar-server/*.test.ts", "mosaic/**/*.test.ts"],
  },
});
