import type { ScryptOptions } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword, MAX_WAITING, PasswordsBusy, verifyAgainstDummy, verifyPassword } from "./password";

/** The line's order is the same with work that takes no time. With the real one it took up to 7 seconds, and beside other work more than a test may. */
const light = vi.hoisted(() => ({ on: false }));
vi.mock(import("node:crypto"), async (real) => {
  const crypto = await real();
  const scrypt = (pw: string, salt: Buffer, length: number, opts: ScryptOptions, done: (err: Error | null, key: Buffer) => void) => crypto.scrypt(pw, salt, length, light.on ? { ...opts, N: 2 } : opts, done);
  return { ...crypto, scrypt: scrypt as typeof crypto.scrypt };
});

describe("password hashing", () => {
  it("verifies correct passwords and rejects wrong ones", async () => {
    const h = await hashPassword("correct horse battery staple");
    expect(h.startsWith("scrypt$32768$8$3$")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", h)).toBe(true);
    expect(await verifyPassword("Correct horse battery staple", h)).toBe(false);
    expect(await verifyPassword("x", "bcrypt$whatever")).toBe(false);
    expect(await verifyAgainstDummy("anything")).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

});

describe("the line for it", () => {
  beforeAll(() => void (light.on = true));

  it("gives whoever tried least the next turn, however many are waiting", async () => {
    const done: string[] = [];
    const flood = Array.from({ length: 30 }, (_, i) => hashPassword("guess", { tries: 5 + (i % 30) }).then(() => done.push("guess"), () => done.push("busy")));
    const one = hashPassword("right", { tries: 1 }).then(() => done.push("right"));
    const reset = hashPassword("reset", { mustRun: true }).then(() => done.push("reset"));
    await Promise.all([one, reset]);
    // The two under way when they came, and at most one more that was handed its turn just then.
    expect(done.indexOf("right")).toBeLessThanOrEqual(4);
    expect(done.indexOf("reset")).toBeLessThanOrEqual(4);
    await Promise.all(flood);
    expect(done.filter((d) => d === "guess")).toHaveLength(30);
  });

  it("gets somebody in past the first wave of a flood, where everybody has tried once", async () => {
    const done: string[] = [];
    const flood = Array.from({ length: 45 }, () => hashPassword("guess", { tries: 1 }).then(() => done.push("guess")));
    await hashPassword("right", { tries: 1 }).then(() => done.push("right"));
    expect(done.length).toBeLessThanOrEqual(4);
    await Promise.all(flood);
  });

  it("turns away those who tried most when the line is too long", async () => {
    let busy = 0;
    const flood = Array.from({ length: MAX_WAITING + 2 }, (_, i) => hashPassword("guess", { tries: 100 + i }).catch((err: unknown) => void (err instanceof PasswordsBusy && busy++)));
    const one = hashPassword("right", { tries: 1 });
    await expect(one).resolves.toMatch(/^scrypt/);
    expect(busy).toBe(1);
    await Promise.all(flood);
    expect(busy).toBe(1);
  });
});
