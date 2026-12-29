import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it, vi } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "sc-notes-"));
Object.assign(process.env, { DATABASE_URL: `file:${path.join(dir, "t.db")}`, SMTP_URL: "smtp://x" });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let refuses: Error | null = null;
let tries = 0;
/** Whether the last one was said to be tried again. */
let again = false;
const mails: { to: string; subject: string; text: string }[] = [];
vi.mock("./mailer", async (orig) => ({ ...(await orig<typeof import("./mailer")>()), sendMail: async (m: { to: string; subject: string; text: string }, how?: { again?: boolean }) => {
  tries++;
  again = !!how?.again;
  if (refuses) throw refuses;
  mails.push(m);
} }));

const { notesOf, sendKept, tellOwner } = await import("./owner-mail");
const { MAILS } = await import("./mail-share");
const { getDb } = await import("../db/client");
const { keptNotes, sentMails, users } = await import("../db/schema");
const settled = () => new Promise((ok) => setTimeout(ok, 60));

it("keeps a note that finds no room, and sends it once when there is some, with the time it was about", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const db = await getDb();
  const user = (id: string, emailConfirmedAt: number | null) => ({ id, username: id, email: `${id}@example.com`, passwordHash: "h", displayName: id, avatarHue: 1, createdAt: 1, emailConfirmedAt });
  await db.insert(users).values([user("kim", 1), user("lee", null)]);
  await db.insert(sentMails).values(Array.from({ length: MAILS.note.all }, (_, i) => ({ id: `n${i}`, kind: "password", userId: `u${i}`, unsure: 0, at: Date.now() })));
  tellOwner("kim", "google", "en");
  tellOwner("lee", "google", "en");
  await settled();
  expect(mails).toEqual([]);
  expect((await db.select().from(keptNotes)).map((k) => [k.userId, k.kind])).toEqual([["kim", "google"], ["lee", "google"]]);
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
  expect(mails[0]!.text).toMatch(/Your account can now also be signed in to with Google\. This happened on .* UTC\./);
  // Where the address isn't confirmed the account shows it.
  expect([await notesOf("kim"), (await notesOf("lee")).length]).toEqual([[], 1]);
});

it("is written in the language of the page, also when it's sent later", async () => {
  const db = await getDb();
  mails.length = 0;
  tellOwner("kim", "password", "es");
  tellOwner("kim", "passkey", "es", "Safari, iPhone");
  await vi.waitFor(() => expect(mails).toHaveLength(2));
  expect(mails.map((m) => m.subject).sort()).toEqual(["Se agregó un dispositivo a tu cuenta de Storm Central", "Se cambió tu contraseña de Storm Central"]);
  const about = mails.find((m) => m.text.includes("Safari"))!.text;
  expect(about).toMatch(/^Hola, kim:\n\n.* Dispositivo: Safari, iPhone\. Fecha y hora: .* UTC\. Para quitarlo: Configuración, Cuenta\.\n\nSi fuiste tú/);
  // What to do is there in the other language too: whoever did it may read another one than the owner.
  expect(about).toMatch(/Si no fuiste tú, elige [\s\S]*\n---\n\nA device was added to your Storm Central account\.\n\nIf this was you[\s\S]*If it wasn't you, set a new password right away/);
  // Kept from before the language was: in English.
  mails.length = 0;
  await db.insert(keptNotes).values([{ userId: "kim", kind: "google", at: Date.now(), lang: "es" }, { userId: "kim", kind: "no google", at: Date.now() }]);
  sendKept(Date.now() + 60 * 60_000);
  await vi.waitFor(() => expect(mails).toHaveLength(2));
  expect(mails.map((m) => m.subject).sort()).toEqual(["Google was removed from your Storm Central account", "Se agregó Google a tu cuenta de Storm Central"]);
  expect(mails.find((m) => m.text.startsWith("Hola"))!.text).toMatch(/ Fecha y hora: .* UTC\./);
});

it("keeps a note that the mailbox doesn't take, shows it meanwhile, and sends it once the mailbox takes mails again", async () => {
  const db = await getDb();
  await db.delete(keptNotes);
  await db.delete(sentMails);
  mails.length = tries = 0;
  refuses = new Error("535 5.7.8 Username and Password not accepted");
  tellOwner("kim", "password", "es");
  tellOwner("kim", "passkey", "es", "Safari, iPhone");
  await vi.waitFor(async () => expect((await notesOf("kim")).map((k) => k.kind).sort()).toEqual(["passkey", "password"]));
  expect(again).toBe(false);
  // Tried again and refused again: one is enough to know, it stays, and it's left alone for an hour.
  const start = Date.now() + 100 * 60 * 60_000;
  const kept = await db.select().from(keptNotes);
  tries = 0;
  await db.update(keptNotes).set({ at: start });
  sendKept(start);
  await settled();
  expect([tries, again]).toEqual([1, true]);
  expect(await db.select().from(keptNotes)).toHaveLength(kept.length);
  expect((await db.select().from(keptNotes)).every((k) => k.lang === "es")).toBe(true);
  refuses = null;
  sendKept(start + 30 * 60_000);
  await settled();
  expect(mails).toEqual([]);
  sendKept(start + 61 * 60_000);
  await vi.waitFor(() => expect(mails).toHaveLength(2));
  await settled();
  expect(await notesOf("kim")).toEqual([]);
});

it("goes on to the others where only one's address is refused", async () => {
  const db = await getDb();
  await db.delete(sentMails);
  tries = 0;
  refuses = new Error("553 5.1.3 The recipient address isn't valid");
  const start = Date.now() + 200 * 60 * 60_000;
  await db.insert(keptNotes).values([{ userId: "kim", kind: "google", at: start - 2 }, { userId: "kim", kind: "no google", at: start - 1 }]);
  sendKept(start);
  await settled();
  expect([tries, (await notesOf("kim")).length]).toEqual([2, 2]);
});

it("lets the first kept one after a start tell of the mailbox, and no other that's tried again", async () => {
  const db = await getDb();
  await db.delete(sentMails);
  await db.delete(keptNotes);
  refuses = new Error("535 5.7.8 Username and Password not accepted");
  const start = Date.now() + 300 * 60 * 60_000;
  await db.insert(keptNotes).values({ userId: "kim", kind: "google", at: start });
  vi.resetModules();
  const anew = await import("./owner-mail");
  tries = 0;
  const told: boolean[] = [];
  for (const hours of [0, 2, 4]) {
    anew.sendKept(start + hours * 60 * 60_000);
    await settled();
    told.push(!again);
  }
  expect([tries, told]).toEqual([3, [true, false, false]]);
});
