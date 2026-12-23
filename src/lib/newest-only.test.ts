import { expect, it } from "vitest";
import { newestOnly } from "./newest-only";

it("runs one job at a time, and of those that wait only the newest", async () => {
  const take = newestOnly<string>();
  const started: string[] = [];
  const finish = new Map<string, () => void>();
  const job = (name: string) => () => {
    started.push(name);
    return new Promise<string>((resolve) => finish.set(name, () => resolve(name)));
  };
  const [a, b, c] = [take(job("a")), take(job("b")), take(job("c"))];
  expect(started).toEqual(["a"]);
  expect(await b).toBeNull();
  finish.get("a")!();
  expect(await a).toBe("a");
  await new Promise((r) => setTimeout(r));
  expect(started).toEqual(["a", "c"]);
  finish.get("c")!();
  expect(await c).toBe("c");
  // With nothing running, the next one starts at once.
  await new Promise((r) => setTimeout(r));
  void take(job("d"));
  expect(started).toEqual(["a", "c", "d"]);
});

it("goes on after a job that failed", async () => {
  const take = newestOnly<number>();
  const bad = take(() => Promise.reject(new Error("no")));
  const good = take(() => Promise.resolve(2));
  await expect(bad).rejects.toThrow("no");
  expect(await good).toBe(2);
});
