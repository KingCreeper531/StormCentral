import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-mails-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { MAILS, mayMail, PER_ACCOUNT, PER_DEVICE, RESERVE_PER_ACCOUNT } = await import("./mail-share");
const { getDb } = await import("../db/client");
const { sentMails } = await import("../db/schema");

type Standing = "sure" | "unsure" | "older";
const account = (id: string, s: Standing) => ({ id, emailConfirmedAt: s === "sure" ? 1 : null, older: s === "older" ? 1 : 0 });
/** How many of them go out, each to somebody else unless said. */
async function out(kind: string, times: number, s: Standing = "sure", to?: string, device?: (i: number) => string) {
  let n = 0;
  for (let i = 0; i < times; i++) if (await mayMail(kind, account(to ?? `${s}-${i}`, s), { device: device?.(i) })) n++;
  return n;
}
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await (await getDb()).delete(sentMails);
});
afterEach(() => vi.useRealTimers());

describe("the day's mails", () => {
  it("have a share for each kind", async () => {
    expect(await out("password", 200)).toBe(MAILS.note.all);
    expect(await out("code", 300)).toBe(MAILS.code.all);
    expect(await out("reset", 200)).toBe(MAILS.reset.all);
    expect(await out("reports", 100)).toBe(MAILS.reports.all);
    // The reserves are still there, and that's all of it.
    expect(await out("code", 100, "sure", undefined, (i) => `d${i}`)).toBe(MAILS.code.known);
    expect(await out("reset", 100, "sure", undefined, (i) => `d${i}`)).toBe(MAILS.reset.known);
    expect(await (await getDb()).select().from(sentMails)).toHaveLength(MAILS.all);
    expect(MAILS.all).toBeLessThan(500);
  });

  it("tell a moderator of reports once an hour, and never out of the notes' share", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    expect(await out("reports", 5, "sure", "mo")).toBe(1);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(await out("reports", 5, "sure", "mo")).toBe(1);
    for (let i = 0; i < 100; i++) await mayMail("reports", account(`m${i}`, "sure"));
    expect(await out("password", 200)).toBe(MAILS.note.all);
  });

  it("have a part for addresses that aren't confirmed yet", async () => {
    let notes = 0;
    for (const kind of ["google", "no google", "password"]) notes += await out(kind, 100, "unsure");
    expect(notes).toBe(MAILS.note.unsure);
    expect(await out("google", 100)).toBe(MAILS.note.all - MAILS.note.unsure);
    for (const kind of ["code", "reset"] as const) {
      expect(await out(kind, 300, "unsure")).toBe(MAILS[kind].unsure);
      // Accounts from before addresses were confirmed count as if theirs was.
      expect(await out(kind, 300, "older")).toBe(MAILS[kind].all - MAILS[kind].unsure);
    }
  });

  it("have two of a kind for a known device out of the reserve", async () => {
    await out("reset", 200);
    expect(await out("reset", 5, "sure", "kim", () => "phone")).toBe(PER_DEVICE);
    expect(await out("code", 5, "sure", "kim", () => "phone")).toBe(5);
    expect(await mayMail("code", account("kim", "sure"), { crowded: true })).toBe(false);
    expect(await mayMail("code", account("kim", "sure"), { crowded: true, device: "phone" })).toBe(true);
    // Notes aren't asked for: no device matters.
    await out("password", 5, "sure", "kim");
    expect(await out("password", 1, "sure", "kim", () => "phone")).toBe(0);
  });

  it("have a reserve for confirmed accounts, a few for each", async () => {
    await out("reset", 200);
    expect(await out("reset", 60, "unsure", undefined, (i) => `d${i}`)).toBe(0);
    expect(await out("reset", 60, "sure", "kim", (i) => `d${i}`)).toBe(RESERVE_PER_ACCOUNT);
    expect(await out("reset", 2, "older", "lee", () => "old phone")).toBe(PER_DEVICE);
  });

  it("are counted over any twenty-four hours, not from midnight", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 23, 50), toFake: ["Date"] });
    expect(await out("code", 300)).toBe(MAILS.code.all);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 0, 10));
    expect(await out("code", 5)).toBe(0);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 23, 51));
    expect(await out("code", 5)).toBe(5);
    expect(await (await getDb()).select().from(sentMails)).toHaveLength(5);
  });

  it("are no more when many are asked for at the same moment", async () => {
    const got = await Promise.all(Array.from({ length: 60 }, () => mayMail("code", account("one", "sure"), { device: "d" })));
    expect(got.filter(Boolean)).toHaveLength(PER_ACCOUNT.code + PER_DEVICE);
  });

  it("have a number for each account, by kind", async () => {
    expect(await out("password", 9, "sure", "kim")).toBe(PER_ACCOUNT.note);
    expect(await out("google", 9, "sure", "kim")).toBe(PER_ACCOUNT.notes - 5);
    expect(await out("password", 9, "unsure", "lee")).toBe(1);
    expect(await out("reset", 40, "sure", "kim")).toBe(30);
  });

  it("say in the log that a share is used up, but not with each one", async () => {
    vi.useFakeTimers({ now: Date.now() + 90 * 3_600_000, toFake: ["Date"] });
    await out("code", MAILS.code.all + 50);
    expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1);
  });
});
