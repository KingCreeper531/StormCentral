import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { openDb } from "./client";

afterEach(() => void vi.restoreAllMocks());

it("gives up on a database that takes requests but never answers", async () => {
  const silent = createServer(() => {}).listen(0, "127.0.0.1");
  await new Promise((r) => silent.once("listening", r));
  const real = AbortSignal.timeout.bind(AbortSignal);
  const asked = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => real(ms / 100));
  await expect(openDb(`http://127.0.0.1:${(silent.address() as AddressInfo).port}`)).rejects.toThrow();
  expect(asked).toHaveBeenCalledWith(10_000);
  silent.closeAllConnections();
  silent.close();
});
