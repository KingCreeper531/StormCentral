import { eq, or } from "drizzle-orm";
import { CODE_MINUTES, expectCode, makeCode } from "@/lib/auth/codes";
import { deviceOf, MARK_COOKIE } from "@/lib/auth/known-device";
import { readBriefCookie } from "@/lib/auth/session";
import { codeSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { mailConfigured, sendMail } from "@/lib/server/mailer";
import { afterwards } from "@/lib/server/owner-mail";
import { clientHome, rateLimit } from "@/lib/server/rate-limit";
import { mayMail } from "@/lib/server/mail-share";
import { CODES_PER_DAY, CODES_PER_HOUR, CODES_PER_IP, CODES_PER_IP_DAY } from "@/lib/server/sign-in-limits";

const NO_STORE = { "Cache-Control": "no-store" };
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Emails six digits to sign in with. The answer, and the time it takes, are the same whether or not anybody has that name or address. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  if (!mailConfigured()) return Response.json({ error: "Sign-in codes by email aren't set up on this server." }, { status: 503, headers: NO_STORE });
  const from = clientHome(req);
  for (const [key, most, ms] of [["code-ip", CODES_PER_IP, 15 * 60_000], ["code-ip-day", CODES_PER_IP_DAY, DAY]] as const) {
    const ip = await rateLimit(`${key}:${from}`, most, ms);
    if (!ip.ok) return tooMany(ip.retryAfterSec);
  }
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = codeSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400, headers: NO_STORE });
  const { identifier, lang } = parsed.data;
  // By what was typed, whoever it is: said the same for a name nobody has.
  const typed = await rateLimit(`code-for:${from} ${identifier.toLowerCase()}`, CODES_PER_HOUR, HOUR);
  if (!typed.ok) return tooMany(typed.retryAfterSec, `That's many codes already. Try again in ${Math.max(1, Math.ceil(typed.retryAfterSec / 60))} min.`);

  const token = await expectCode();
  const mark = await readBriefCookie(MARK_COOKIE);
  afterwards(async () => {
    const [user] = await (await getDb())
      .select({ id: users.id, username: users.username, email: users.email, emailConfirmedAt: users.emailConfirmedAt, older: users.older, deviceKey: users.deviceKey })
      .from(users)
      .where(or(eq(users.username, identifier), eq(users.email, identifier.toLowerCase())))
      .limit(1);
    if (!user) return;
    // And for the mailbox, which has a name and an address. Nobody is told: it would say that the two are one account.
    const hour = await rateLimit(`code-hour:${from} ${user.id}`, CODES_PER_HOUR, HOUR);
    const crowded = !hour.ok || !(await rateLimit(`code-day:${from} ${user.id}`, CODES_PER_DAY, DAY)).ok;
    if (!(await mayMail("code", user, { device: deviceOf(mark, user.deviceKey), crowded }))) return;
    const code = await makeCode(token, user.id);
    await sendMail({ to: user.email, ...codeMail(lang, user.username, code) });
  });
  return Response.json({ ok: true }, { headers: NO_STORE });
}

/** In the language the page was read in. */
function codeMail(lang: "en" | "es", username: string, code: string) {
  const w =
    lang === "es"
      ? {
          subject: "Tu código para entrar a Storm Central",
          hi: `Hola, ${username}:`,
          is: "Tu código es",
          works: `Funciona una sola vez, durante ${CODE_MINUTES} minutos, en el navegador o la app donde lo pediste.`,
          never: "Nadie de Storm Central te pedirá nunca este código.",
          not: "Si no lo pediste, puedes ignorar este correo.",
        }
      : {
          subject: "Your Storm Central sign-in code",
          hi: `Hi ${username},`,
          is: "Your sign-in code is",
          works: `It works once, for ${CODE_MINUTES} minutes, in the browser or app where you asked for it.`,
          never: "Nobody from Storm Central will ever ask you for this code.",
          not: "If you didn't ask for it, you can ignore this email.",
        };
  return {
    subject: w.subject,
    text: `${w.hi}\n\n${w.is} ${code}\n\n${w.works}\n\n${w.never} ${w.not}\n`,
    html: `<p>${w.hi}</p><p>${w.is}</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>${w.works}</p><p><strong>${w.never}</strong> ${w.not}</p>`,
  };
}
