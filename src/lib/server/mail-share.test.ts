import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-mails-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { MAILS, mayMail, CODES_PER_MAILBOX, NOTES_PER_KIND } = await import("./mail-share");
const { getDb } = await import("../db/client");
const { sentMails } = await import("../db/schema");

/** How many of them go out, each to somebody else unless said. */
async function out(kind: string, times: number, to?: string, confirmed = true) {
  let n = 0;
  for (let i = 0; i < times; i++) if (await mayMail(kind, to ?? `${kind}-${i}`, confirmed)) n++;
  return n;
}
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await (await getDb()).delete(sentMails);
});
afterEach(() => vi.useRealTimers());

describe("the day's mails", () => {
  it("stay below what our mailbox may send, with a share for new passwords that nothing else uses up", async () => {
    expect(await out("code", 300)).toBe(MAILS.codes);
    // What's left of the others' share is for notes to owners.
    expect(await out("password", 200)).toBe(MAILS.all - MAILS.forResets - MAILS.codes);
    expect(await out("reset", 200)).toBe(MAILS.forResets);
    expect(MAILS.all).toBeLessThan(500);
  });

  it("are counted over any twenty-four hours, not from midnight", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 23, 50), toFake: ["Date"] });
    expect(await out("code", 300)).toBe(MAILS.codes);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 0, 10));
    expect(await out("code", 5)).toBe(0);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 23, 51));
    expect(await out("code", 5)).toBe(5);
    expect(await (await getDb()).select().from(sentMails)).toHaveLength(5);
  });

  it("are no more when many are asked for at the same moment", async () => {
    const got = await Promise.all(Array.from({ length: 60 }, () => mayMail("code", "one")));
    expect(got.filter(Boolean)).toHaveLength(CODES_PER_MAILBOX);
  });

  it("are few for one account, by kind, so that one kind can't silence another", async () => {
    expect(await out("password", 9, "kim")).toBe(NOTES_PER_KIND);
    expect(await out("google", 9, "kim")).toBe(NOTES_PER_KIND);
    expect(await out("password", 9, "a stranger's address", false)).toBe(1);
    expect(await out("reset", 30, "kim")).toBe(10);
  });

  it("say in the log that a share is used up, but not with each one", async () => {
    vi.useFakeTimers({ now: Date.now() + 90 * 3_600_000, toFake: ["Date"] });
    await out("code", MAILS.codes + 50);
    expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1);
  });
});
