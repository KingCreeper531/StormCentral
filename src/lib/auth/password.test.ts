import { describe, expect, it } from "vitest";
import { hashPassword, PasswordsBusy, verifyAgainstDummy, verifyPassword } from "./password";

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

  it("turns away more than it can get to in a few seconds, but never one that must run", async () => {
    const rush = Array.from({ length: 40 }, () => hashPassword("rush").then(() => "done", (err: unknown) => err));
    const must = hashPassword("reset", { mustRun: true });
    const all = await Promise.all(rush);
    expect(all.filter((r) => r === "done")).toHaveLength(32);
    expect(all.filter((r) => r instanceof PasswordsBusy)).toHaveLength(8);
    expect(await must).toMatch(/^scrypt/);
    expect(await hashPassword("after")).toMatch(/^scrypt/);
  });
});
