import "server-only";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "../db/client";
import { waysIn } from "../auth/identities";
import { users } from "../db/schema";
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
  "no passkey": ["A device no longer opens your Storm Central account", "Signing in with Face ID, a fingerprint or a PIN was just taken off your account for one device."],
  "no google": ["Google no longer opens your Storm Central account", "Signing in with Google was just taken off your account."],
} as const;

/** Tells an account's owner when a way into it changed: that's how they notice somebody else who did it. */
export function tellOwner(userId: string, what: keyof typeof SAYS) {
  if (!mailConfigured()) return;
  afterwards(async () => {
    const [user] = await (await getDb()).select({ email: users.email, username: users.username }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return;
    const [subject, said] = SAYS[what];
    // A change in Settings leaves it, and whoever knew the old password may have joined their own.
    const ways = what === "password" ? await waysIn(userId) : null;
    const still = [...(ways?.google ? [`Google (${ways.google.email})`] : []), ...(ways?.passkeys.map((k) => k.name) ?? [])];
    const text = still.length ? `${said} ${still.join(" and ")} can still sign in to it: if that isn't yours, remove it in Settings, Account.` : said;
    const site = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
    const not = `If that was you, there's nothing to do. If it wasn't, set a new password right away${site ? `: ${site}/forgot-password` : ""}. That puts everybody else out.`;
    await sendMail({ to: user.email, subject, text: `Hi ${user.username},\n\n${text}\n\n${not}\n`, html: `<p>Hi ${user.username},</p><p>${text}</p><p>${not}</p>` });
  });
}
