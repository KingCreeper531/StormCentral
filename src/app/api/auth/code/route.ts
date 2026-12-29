import { eq, or } from "drizzle-orm";
import { CODE_MINUTES, expectCode, makeCode } from "@/lib/auth/codes";
import { codeSchema, wrongField } from "@/lib/community-schemas";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { readJson } from "@/lib/server/body";
import { forbidden, sameOrigin, tooMany } from "@/lib/server/guard";
import { mailConfigured, sendMail } from "@/lib/server/mailer";
import { afterwards } from "@/lib/server/owner-mail";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { CODES_PER_DAY, CODES_PER_HOUR, CODES_PER_IP } from "@/lib/server/sign-in-limits";

const NO_STORE = { "Cache-Control": "no-store" };
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** Emails six digits to sign in with. The answer, and the time it takes, are the same whether or not anybody has that name or address. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  if (!mailConfigured()) return Response.json({ error: "Sign-in codes by email aren't set up on this server." }, { status: 503, headers: NO_STORE });
  const ip = await rateLimit(`code-ip:${clientIp(req)}`, CODES_PER_IP, 15 * 60_000);
  if (!ip.ok) return tooMany(ip.retryAfterSec);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = codeSchema.safeParse(body);
  if (!parsed.success) return Response.json(wrongField(parsed.error), { status: 400, headers: NO_STORE });
  const { identifier } = parsed.data;
  // By what was typed, whoever it is: said the same for a name nobody has.
  const typed = await rateLimit(`code-for:${identifier.toLowerCase()}`, CODES_PER_HOUR, HOUR);
  if (!typed.ok) return tooMany(typed.retryAfterSec, `That's many codes already. Try again in ${Math.max(1, Math.ceil(typed.retryAfterSec / 60))} min.`);

  const token = await expectCode();
  afterwards(async () => {
    const [user] = await (await getDb())
      .select({ id: users.id, username: users.username, email: users.email })
      .from(users)
      .where(or(eq(users.username, identifier), eq(users.email, identifier.toLowerCase())))
      .limit(1);
    if (!user) return;
    // And for the mailbox, which has a name and an address. Nobody is told: it would say that the two are one account.
    if (!(await rateLimit(`code-hour:${user.id}`, CODES_PER_HOUR, HOUR)).ok || !(await rateLimit(`code-day:${user.id}`, CODES_PER_DAY, DAY)).ok) return;
    const code = await makeCode(token, user.id);
    const works = `It works once, for ${CODE_MINUTES} minutes, in the browser or app where you asked for it.`;
    const never = "Nobody from Storm Central will ever ask you for this code.";
    const not = "If you didn't ask for it, you can ignore this email.";
    await sendMail({
      to: user.email,
      subject: "Your Storm Central sign-in code",
      text: `Hi ${user.username},\n\nYour sign-in code is ${code}\n\n${works}\n\n${never} ${not}\n`,
      html: `<p>Hi ${user.username},</p><p>Your sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>${works}</p><p><strong>${never}</strong> ${not}</p>`,
    });
  });
  return Response.json({ ok: true }, { headers: NO_STORE });
}
