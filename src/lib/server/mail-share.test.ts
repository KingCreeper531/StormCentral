import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-mails-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const { MAILS, mayMail, PER_ACCOUNT } = await import("./mail-share");
const { getDb } = await import("../db/client");
const { sentMails } = await import("../db/schema");

type Standing = "known" | "unconfirmed" | "new";
const account = (id: string, standing: Standing) => ({ id, createdAt: standing === "new" ? Date.now() - 1000 : Date.now() - 72 * 3_600_000, emailConfirmedAt: standing === "known" ? 1 : null });
/** How many of them go out, each to somebody else unless said. */
async function out(kind: string, times: number, standing: Standing = "known", to?: string) {
  let n = 0;
  for (let i = 0; i < times; i++) if (await mayMail(kind, account(to ?? `${standing}-${i}`, standing))) n++;
  return n;
}
const RESETS = MAILS.all - MAILS.codes.all - MAILS.notes.all;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await (await getDb()).delete(sentMails);
});
afterEach(() => vi.useRealTimers());

describe("the day's mails", () => {
  it("stay below what our mailbox may send, and no kind uses up another's share", async () => {
    expect(await out("password", 200)).toBe(MAILS.notes.all);
    expect(await out("code", 300)).toBe(MAILS.codes.all);
    expect(await out("reset", 200)).toBe(RESETS);
    expect([MAILS.all < 500, RESETS]).toEqual([true, 120]);
  });

  it("leave room for the others whatever accounts made just now, or with anybody's address, get", async () => {
    // Three kinds of notes each, as when somebody joins Google, takes it off and changes the password.
    for (const kind of ["google", "no google", "password"]) await out(kind, 100, "new");
    expect(await out("no google", 100, "unconfirmed")).toBe(MAILS.notes.unsure - MAILS.notes.new);
    expect(await out("google", 100)).toBe(MAILS.notes.all - MAILS.notes.unsure);
    expect(await out("code", 300, "new")).toBe(MAILS.codes.new);
    expect(await out("code", 300, "unconfirmed")).toBe(MAILS.codes.all - MAILS.codes.new);
    expect(await out("reset", 300, "new")).toBe(MAILS.resets.new);
    expect(await out("reset", 300, "unconfirmed")).toBe(RESETS - MAILS.resets.new);
  });

  it("are counted over any twenty-four hours, not from midnight", async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 23, 50), toFake: ["Date"] });
    expect(await out("code", 300)).toBe(MAILS.codes.all);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 0, 10));
    expect(await out("code", 5)).toBe(0);
    vi.setSystemTime(Date.UTC(2026, 11, 30, 23, 51));
    expect(await out("code", 5)).toBe(5);
    expect(await (await getDb()).select().from(sentMails)).toHaveLength(5);
  });

  it("are no more when many are asked for at the same moment", async () => {
    const got = await Promise.all(Array.from({ length: 60 }, () => mayMail("code", account("one", "known"))));
    expect(got.filter(Boolean)).toHaveLength(PER_ACCOUNT.code);
  });

  it("are few for one account, by kind, so that one kind can't silence another", async () => {
    expect(await out("password", 9, "known", "kim")).toBe(5);
    expect(await out("google", 9, "known", "kim")).toBe(5);
    expect(await out("password", 9, "unconfirmed", "a stranger's address")).toBe(1);
    expect(await out("reset", 40, "known", "kim")).toBe(30);
  });

  it("say in the log that a share is used up, but not with each one", async () => {
    vi.useFakeTimers({ now: Date.now() + 90 * 3_600_000, toFake: ["Date"] });
    await out("code", MAILS.codes.all + 50);
    expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1);
  });
});
