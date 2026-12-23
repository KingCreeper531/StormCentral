import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("the site's content policy lets WebAssembly start, and no other code made from text", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const { default: config } = await import("../../../next.config");
  const policy = (await config.headers!())[0]!.headers.find((h) => h.key === "Content-Security-Policy")!.value;
  const scripts = policy.split("; ").find((d) => d.startsWith("script-src "))!;
  expect(scripts).toBe("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'");
});
