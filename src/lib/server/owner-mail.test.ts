import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-notes-"));
Object.assign(process.env, { DATABASE_URL: `file:${path.join(dir, "t.db")}`, SMTP_URL: "smtp://x" });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const mails: { to: string; text: string }[] = [];
vi.mock("./mailer", async (orig) => ({ ...(await orig<typeof import("./mailer")>()), sendMail: async (m: { to: string; text: string }) => void mails.push(m) }));

const { notesOf, sendKept, tellOwner } = await import("./owner-mail");
const { MAILS } = await import("./mail-share");
const { getDb } = await import("../db/client");
const { keptNotes, sentMails, users } = await import("../db/schema");
const settled = () => new Promise((ok) => setTimeout(ok, 60));

it("keeps a note that finds no room, and sends it once when there is some, with the time it was about", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const db = await getDb();
  const user = (id: string, emailConfirmedAt: number | null) => ({ id, username: id, email: `${id}@example.com`, passwordHash: "h", displayName: id, avatarHue: 1, createdAt: 1, emailConfirmedAt });
  await db.insert(users).values([user("kim", 1), user("stranger", null)]);
  await db.insert(sentMails).values(Array.from({ length: MAILS.note.all }, (_, i) => ({ id: `n${i}`, kind: "password", userId: `u${i}`, unsure: 0, at: Date.now() })));
  tellOwner("kim", "google");
  tellOwner("stranger", "google");
  await settled();
  expect(mails).toEqual([]);
  expect((await db.select().from(keptNotes)).map((k) => [k.userId, k.kind])).toEqual([["kim", "google"], ["stranger", "google"]]);
  expect(await notesOf("kim")).toMatchObject([{ kind: "google" }]);
  // Still no room: it stays.
  const now = Date.now();
  sendKept(now);
  await settled();
  expect([mails.length, (await db.select().from(keptNotes)).length]).toEqual([0, 2]);

  await db.delete(sentMails);
  sendKept(now + 60_000); // looked a minute ago
  await settled();
  expect(mails).toEqual([]);
  sendKept(now + 11 * 60_000);
  sendKept(now + 22 * 60_000);
  await settled();
  expect(mails).toHaveLength(1);
  expect(mails[0]).toMatchObject({ to: "kim@example.com" });
  expect(mails[0]!.text).toMatch(/Signing in with Google was just added to your account\. This happened on .* UTC\./);
  // An address nobody confirmed gets none later either: its account shows it.
  expect([await notesOf("kim"), (await notesOf("stranger")).length]).toEqual([[], 1]);
});
