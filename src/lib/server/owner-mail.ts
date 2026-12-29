import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "../db/client";
import { waysIn } from "../auth/identities";
import { keptNotes, users } from "../db/schema";
import { mayMail } from "./mail-share";
import { mailConfigured, mailError, sendMail } from "./mailer";

/** Goes on after the answer is out: nobody waits for the mail server, and how long it takes tells nobody anything. */
export function afterwards(work: () => Promise<void>) {
  const safely = () => work().catch((err: unknown) => console.error("[mail] not sent:", mailError(err)));
  try {
    after(safely);
  } catch {
    void safely(); // outside a request
  }
}

const SAYS = {
  password: ["Your Storm Central password was changed", "The password of your account was just changed, and it was signed out everywhere else."],
  google: ["Google now opens your Storm Central account", "Signing in with Google was just added to your account."],
  "password and google": ["Your Storm Central password was changed", "The password of your account was just changed, it was signed out everywhere else, and signing in with Google was added."],
  passkey: ["A device now opens your Storm Central account", "Signing in with Face ID, a fingerprint or a PIN was just added to your account."],
  "no passkey": ["A device no longer opens your Storm Central account", "Signing in with Face ID, a fingerprint or a PIN was just taken off your account for one device, and it was signed out everywhere else."],
  "no google": ["Google no longer opens your Storm Central account", "Signing in with Google was just taken off your account, and it was signed out everywhere else."],
} as const;

type Note = keyof typeof SAYS;

/** Sends a note if the day's share has room for it. Otherwise it's kept, if the address is known to be its owner's. */
async function note(userId: string, what: Note, at: number, device: string | null, kept = false): Promise<boolean> {
/** Sends a note if the day's share has room for it. Otherwise it's kept: Settings, Account shows it meanwhile. */
async function note(userId: string, what: Note, at: number, kept = false): Promise<boolean> {
  const db = await getDb();
  const [user] = await db.select({ id: users.id, email: users.email, username: users.username, emailConfirmedAt: users.emailConfirmedAt, older: users.older }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return false;
  if (!(await mayMail(what, user))) {
    if (!kept && (user.emailConfirmedAt !== null || user.older)) await db.insert(keptNotes).values({ userId, kind: what, at, device }).onConflictDoUpdate({ target: [keptNotes.userId, keptNotes.kind], set: { at, device } });
    if (!kept) await db.insert(keptNotes).values({ userId, kind: what, at }).onConflictDoUpdate({ target: [keptNotes.userId, keptNotes.kind], set: { at } });
    return false;
  }
  const [subject, said] = SAYS[what];
  // A change in Settings leaves it, and whoever knew the old password may have joined their own.
  const ways = what === "password" ? await waysIn(userId) : null;
  const still = [...(ways?.google ? [`Google (${ways.google.email})`] : []), ...(ways?.passkeys.map((k) => k.name) ?? [])];
  const when = `${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(at)} UTC`;
  const which = device ? ` The device: ${device}, on ${when}.${what === "passkey" ? " To remove it: Settings, Account." : ""}` : kept ? ` This happened on ${when}.` : "";
  const text = still.length ? `${said}${which} These can still sign in to it: ${still.join("; ")}. If you don't know one of them, remove it in Settings, Account.` : `${said}${which}`;
  const site = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const not = `If that was you, there's nothing to do. If it wasn't, set a new password right away${site ? `: ${site}/forgot-password` : ""}. That signs everybody else out.`;
  await sendMail({ to: user.email, subject, text: `Hi ${user.username},\n\n${text}\n\n${not}\n`, html: `<p>Hi ${user.username},</p><p>${text}</p><p>${not}</p>` });
  return true;
}

/** Tells an account's owner when a way into it changed: that's how they notice somebody else who did it. */
export function tellOwner(userId: string, what: Note, device?: string) {
  if (!mailConfigured()) return;
  const at = Date.now();
  afterwards(async () => void (await note(userId, what, at, device ?? null)));
}

const LOOK_EVERY_MS = 10 * 60_000;
const KEPT_MS = 14 * 24 * 60 * 60_000;
let lookedAt = 0;
/** Sends what was kept, a few at a time, the oldest first. Asked at any visit of somebody signed in, and does something every ten minutes at most. */
export function sendKept(now = Date.now()) {
  if (!mailConfigured() || now - lookedAt < LOOK_EVERY_MS) return;
  lookedAt = now;
  afterwards(async () => {
    const db = await getDb();
    await db.delete(keptNotes).where(lt(keptNotes.at, now - KEPT_MS));
    // Where nobody confirmed the address it's only shown: accounts made by the dozen would stand in the owners' way here.
    const sure = db.select({ id: users.id }).from(users).where(or(isNotNull(users.emailConfirmedAt), eq(users.older, 1)));
    for (const k of await db.select().from(keptNotes).where(inArray(keptNotes.userId, sure)).orderBy(keptNotes.at).limit(10)) {
      // Taken away before it's sent: two servers at once don't send it twice.
      const [mine] = await db.delete(keptNotes).where(and(eq(keptNotes.userId, k.userId), eq(keptNotes.kind, k.kind), eq(keptNotes.at, k.at))).returning({ at: keptNotes.at });
      if (mine && !(await note(k.userId, k.kind as Note, k.at, k.device, true))) await db.insert(keptNotes).values(k).onConflictDoNothing();
    }
  });
}

/** What an account's owner hasn't been told by mail yet, the newest first. */
export const notesOf = async (userId: string) => (await getDb()).select({ kind: keptNotes.kind, at: keptNotes.at, device: keptNotes.device }).from(keptNotes).where(eq(keptNotes.userId, userId)).orderBy(desc(keptNotes.at));
