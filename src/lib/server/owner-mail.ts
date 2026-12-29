import "server-only";
import { and, desc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "../db/client";
import { waysIn } from "../auth/identities";
import { keptNotes, users } from "../db/schema";
import { localeFor, type Lang } from "../i18n/lang";
import { mayMail } from "./mail-share";
import { mailConfigured, mailError, noSuchAddress, sendMail } from "./mailer";

/** Goes on after the answer is out: nobody waits for the mail server, and how long it takes tells nobody anything. */
export function afterwards(work: () => Promise<void>) {
  const safely = () => work().catch((err: unknown) => console.error("[mail] not sent:", mailError(err)));
  try {
    after(safely);
  } catch {
    void safely(); // outside a request
  }
}

const EN_OUT = "It was signed out everywhere except where this was done.";
const EN = {
  password: ["Your Storm Central password was changed", `The password of your account was changed. ${EN_OUT}`],
  "password alone": ["Your Storm Central password was changed", `The password of your account was changed, and the other ways to sign in (Google, devices) were removed. ${EN_OUT}`],
  google: ["Google was added to your Storm Central account", "Your account can now also be signed in to with Google."],
  "password and google": ["Your Storm Central password was changed", `The password of your account was changed, and signing in with Google was added. ${EN_OUT}`],
  passkey: ["A device was added to your Storm Central account", "Your account can now be signed in to on one more device, with Face ID, a fingerprint or a PIN."],
  "no passkey": ["A device was removed from your Storm Central account", `One device can no longer sign in to your account with Face ID, a fingerprint or a PIN. ${EN_OUT}`],
  "no google": ["Google was removed from your Storm Central account", `Your account can no longer be signed in to with Google. ${EN_OUT}`],
} as const;

type Note = keyof typeof EN;

const ES_OUT = "Se cerró la sesión en todas partes, menos donde se hizo este cambio.";
const ES: Record<Note, readonly [subject: string, said: string]> = {
  password: ["Se cambió tu contraseña de Storm Central", `Se cambió la contraseña de tu cuenta. ${ES_OUT}`],
  "password alone": ["Se cambió tu contraseña de Storm Central", `Se cambió la contraseña de tu cuenta y se quitaron las otras formas de iniciar sesión (Google, dispositivos). ${ES_OUT}`],
  google: ["Se agregó Google a tu cuenta de Storm Central", "Ahora también se puede iniciar sesión en tu cuenta con Google."],
  "password and google": ["Se cambió tu contraseña de Storm Central", `Se cambió la contraseña de tu cuenta y se agregó el inicio de sesión con Google. ${ES_OUT}`],
  passkey: ["Se agregó un dispositivo a tu cuenta de Storm Central", "Ahora se puede iniciar sesión en tu cuenta desde un dispositivo más, con Face ID, huella o PIN."],
  "no passkey": ["Se quitó un dispositivo de tu cuenta de Storm Central", `Un dispositivo ya no puede iniciar sesión en tu cuenta con Face ID, huella o PIN. ${ES_OUT}`],
  "no google": ["Se quitó Google de tu cuenta de Storm Central", `Ya no se puede iniciar sesión en tu cuenta con Google. ${ES_OUT}`],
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
    fine: "If this was you, there's nothing to do.",
    not: ["If it wasn't you", ", set a new password right away. That signs everybody out and removes every other way to sign in"],
  },
  es: {
    says: ES,
    hi: (name: string) => `Hola, ${name}:`,
    device: (device: string, when: string) => `Dispositivo: ${device}. Fecha y hora: ${when}.`,
    remove: "Para quitarlo: Configuración, Cuenta.",
    happened: (when: string) => `Fecha y hora: ${when}.`,
    still: (ways: string) => `Todavía se puede iniciar sesión en tu cuenta con: ${ways}. Si no reconoces alguno, quítalo en Configuración, Cuenta.`,
    fine: "Si fuiste tú, no tienes que hacer nada.",
    not: ["Si no fuiste tú", ", elige una contraseña nueva de inmediato. Así se cierra la sesión de todos y se quitan las otras formas de iniciar sesión"],
  },
} as const;

/** What to do about it. The link has a line of its own, so that no mail program takes a period into it. */
function toDo(lang: Lang, link: string | null) {
  const { fine, not } = WORDS[lang];
  return {
    text: `${fine}\n\n${not.join("")}${link ? `:\n${link}` : "."}`,
    html: `<p>${fine}</p><p><strong>${not[0]}</strong>${not[1]}${link ? `:<br><a href="${link}">${link}</a>` : "."}</p>`,
  };
}

/** The first kept one that is tried after a start of the server tells as much about the mailbox as a new one. */
let triedKept = false;

interface About {
  at: number;
  /** Which device it was about. */
  device: string | null;
  lang: Lang;
}

/** Sends a note if the day's share has room for it. Otherwise, and when the mailbox doesn't take it, it's kept: Settings, Account shows it meanwhile. */
async function note(userId: string, what: Note, { at, device, lang }: About, kept = false): Promise<boolean> {
  const db = await getDb();
  const [user] = await db.select({ id: users.id, email: users.email, username: users.username, emailConfirmedAt: users.emailConfirmedAt, older: users.older }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return false;
  const keep = async () => {
    if (!kept) await db.insert(keptNotes).values({ userId, kind: what, at, device, lang }).onConflictDoUpdate({ target: [keptNotes.userId, keptNotes.kind], set: { at, device, lang } });
  };
  if (!(await mayMail(what, user))) {
    await keep();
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
  const link = site ? `${site}/forgot-password` : null;
  const hi = w.hi(user.username);
  // Whoever changed it may read another language than the owner: what matters is there in both.
  const other = lang === "es" ? "en" : "es";
  const [own, too] = [toDo(lang, link), toDo(other, link)];
  const same = WORDS[other].says[what][0];
  const mail = {
    to: user.email,
    subject,
    text: `${hi}\n\n${text}\n\n${own.text}\n\n---\n\n${same}.\n\n${too.text}\n`,
    html: `<p>${hi}</p><p>${text}</p>${own.html}<hr><div lang="${other}"><p>${same}.</p>${too.html}</div>`,
  };
  const again = kept && triedKept;
  if (kept) triedKept = true;
  await sendMail(mail, { again }).catch(async (err: unknown) => {
    await keep();
    throw err;
  });
  return true;
}

/** Tells an account's owner when a way into it changed: that's how they notice somebody else who did it. `lang`: of the page it was done on. */
export function tellOwner(userId: string, what: Note, lang: Lang, device?: string) {
  if (!mailConfigured()) return;
  const at = Date.now();
  afterwards(async () => void (await note(userId, what, { at, device: device ?? null, lang })));
}

const LOOK_EVERY_MS = 10 * 60_000;
/** After the mailbox didn't take one: each try counts as one of the day's mails. */
const REFUSED_MS = 60 * 60_000;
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
      if (!mine) continue;
      const back = () => db.insert(keptNotes).values(k).onConflictDoNothing();
      try {
        if (!(await note(k.userId, k.kind as Note, { ...k, lang: k.lang === "es" ? "es" : "en" }, true))) await back();
      } catch (err) {
        await back();
        if (noSuchAddress(err)) continue;
        // The others wouldn't get through either.
        lookedAt = now + REFUSED_MS - LOOK_EVERY_MS;
        throw err;
      }
    }
  });
}

/** What an account's owner hasn't been told by mail yet, the newest first. */
export const notesOf = async (userId: string) => (await getDb()).select({ kind: keptNotes.kind, at: keptNotes.at, device: keptNotes.device }).from(keptNotes).where(eq(keptNotes.userId, userId)).orderBy(desc(keptNotes.at));
