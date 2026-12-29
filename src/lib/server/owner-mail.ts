import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "../db/client";
import { waysIn } from "../auth/identities";
import { keptNotes, users } from "../db/schema";
import { localeFor, type Lang } from "../i18n/lang";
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

const EN = {
  password: ["Your Storm Central password was changed", "The password of your account was just changed, and it was signed out everywhere else."],
  "password alone": ["Your Storm Central password was changed", "The password of your account was just changed, it was signed out everywhere else, and the other ways to sign in to it (Google, devices) were removed."],
  google: ["Google now opens your Storm Central account", "Signing in with Google was just added to your account."],
  "password and google": ["Your Storm Central password was changed", "The password of your account was just changed, it was signed out everywhere else, and signing in with Google was added."],
  passkey: ["A device now opens your Storm Central account", "Signing in with Face ID, a fingerprint or a PIN was just added to your account."],
  "no passkey": ["A device no longer opens your Storm Central account", "Signing in with Face ID, a fingerprint or a PIN was just taken off your account for one device, and it was signed out everywhere else."],
  "no google": ["Google no longer opens your Storm Central account", "Signing in with Google was just taken off your account, and it was signed out everywhere else."],
} as const;

type Note = keyof typeof EN;

const ES: Record<Note, readonly [subject: string, said: string]> = {
  password: ["Se cambió tu contraseña de Storm Central", "Se acaba de cambiar la contraseña de tu cuenta y se cerró la sesión en todos los demás dispositivos."],
  "password alone": ["Se cambió tu contraseña de Storm Central", "Se acaba de cambiar la contraseña de tu cuenta, se cerró la sesión en todos los demás dispositivos y se quitaron las otras formas de iniciar sesión (Google, dispositivos)."],
  google: ["Google ahora abre tu cuenta de Storm Central", "Se acaba de agregar a tu cuenta el inicio de sesión con Google."],
  "password and google": ["Se cambió tu contraseña de Storm Central", "Se acaba de cambiar la contraseña de tu cuenta, se cerró la sesión en todos los demás dispositivos y se agregó el inicio de sesión con Google."],
  passkey: ["Un dispositivo ahora abre tu cuenta de Storm Central", "Se acaba de agregar a tu cuenta el inicio de sesión con Face ID, huella o PIN."],
  "no passkey": ["Un dispositivo ya no abre tu cuenta de Storm Central", "Se acaba de quitar de tu cuenta el inicio de sesión con Face ID, huella o PIN en un dispositivo, y se cerró la sesión en todos los demás."],
  "no google": ["Google ya no abre tu cuenta de Storm Central", "Se acaba de quitar de tu cuenta el inicio de sesión con Google y se cerró la sesión en todos los demás dispositivos."],
};

/** The rest of a note, around what it says. */
const WORDS = {
  en: {
    says: EN,
    hi: (name: string) => `Hi ${name},`,
    device: (device: string, when: string) => `The device: ${device}, on ${when}.`,
    remove: "To remove it: Settings, Account.",
    happened: (when: string) => `This happened on ${when}.`,
    still: (ways: string) => `These can still sign in to it: ${ways}. If you don't know one of them, remove it in Settings, Account.`,
    not: (link: string) => `If that was you, there's nothing to do. If it wasn't, set a new password right away${link}. That signs everybody else out.`,
  },
  es: {
    says: ES,
    hi: (name: string) => `Hola, ${name}:`,
    device: (device: string, when: string) => `El dispositivo: ${device}, ${when}.`,
    remove: "Para quitarlo: Configuración, Cuenta.",
    happened: (when: string) => `Fecha y hora: ${when}.`,
    still: (ways: string) => `Con esto todavía se puede iniciar sesión en ella: ${ways}. Si no reconoces algo, quítalo en Configuración, Cuenta.`,
    not: (link: string) => `Si fuiste tú, no tienes que hacer nada. Si no, elige una contraseña nueva de inmediato${link}. Eso cierra la sesión de todos los demás.`,
  },
};

interface About {
  at: number;
  /** Which device it was about. */
  device: string | null;
  lang: Lang;
}

/** Sends a note if the day's share has room for it. Otherwise it's kept: Settings, Account shows it meanwhile. */
async function note(userId: string, what: Note, { at, device, lang }: About, kept = false): Promise<boolean> {
  const db = await getDb();
  const [user] = await db.select({ id: users.id, email: users.email, username: users.username, emailConfirmedAt: users.emailConfirmedAt, older: users.older }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return false;
  if (!(await mayMail(what, user))) {
    if (!kept) await db.insert(keptNotes).values({ userId, kind: what, at, device, lang }).onConflictDoUpdate({ target: [keptNotes.userId, keptNotes.kind], set: { at, device, lang } });
    return false;
  }
  const w = WORDS[lang];
  const [subject, said] = w.says[what];
  // A change in Settings leaves them: named, so that the owner can check them.
  const ways = what === "password" ? await waysIn(userId) : null;
  const still = [...(ways?.google ? [`Google (${ways.google.email})`] : []), ...(ways?.passkeys.map((k) => k.name) ?? [])];
  const when = `${new Intl.DateTimeFormat(localeFor(lang), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(at)} UTC`;
  const text = [said, ...(device ? [w.device(device, when), ...(what === "passkey" ? [w.remove] : [])] : kept ? [w.happened(when)] : []), ...(still.length ? [w.still(still.join("; "))] : [])].join(" ");
  const site = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const hi = w.hi(user.username);
  const not = w.not(site ? `: ${site}/forgot-password` : "");
  await sendMail({ to: user.email, subject, text: `${hi}\n\n${text}\n\n${not}\n`, html: `<p>${hi}</p><p>${text}</p><p>${not}</p>` });
  return true;
}

/** Tells an account's owner when a way into it changed: that's how they notice somebody else who did it. `lang`: of the page it was done on. */
export function tellOwner(userId: string, what: Note, lang: Lang, device?: string) {
  if (!mailConfigured()) return;
  const at = Date.now();
  afterwards(async () => void (await note(userId, what, { at, device: device ?? null, lang })));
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
    // To confirmed addresses. The others see it in Settings.
    const sure = db.select({ id: users.id }).from(users).where(or(isNotNull(users.emailConfirmedAt), eq(users.older, 1)));
    for (const k of await db.select().from(keptNotes).where(inArray(keptNotes.userId, sure)).orderBy(keptNotes.at).limit(10)) {
      // Taken away before it's sent: two servers at once don't send it twice.
      const [mine] = await db.delete(keptNotes).where(and(eq(keptNotes.userId, k.userId), eq(keptNotes.kind, k.kind), eq(keptNotes.at, k.at))).returning({ at: keptNotes.at });
      if (mine && !(await note(k.userId, k.kind as Note, { ...k, lang: k.lang === "es" ? "es" : "en" }, true))) await db.insert(keptNotes).values(k).onConflictDoNothing();
    }
  });
}

/** What an account's owner hasn't been told by mail yet, the newest first. */
export const notesOf = async (userId: string) => (await getDb()).select({ kind: keptNotes.kind, at: keptNotes.at, device: keptNotes.device }).from(keptNotes).where(eq(keptNotes.userId, userId)).orderBy(desc(keptNotes.at));
