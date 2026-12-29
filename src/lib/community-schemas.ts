/**
 * What the server checks the spotter network's requests with. Only route handlers and the repositories load it: a page
 * that needs a type imports the type alone (community.ts passes them on), so the validation library stays out of the app.
 */
import { z } from "zod";
import { CATEGORY_IDS } from "./community";
import { FLAG_REASON_IDS, FLAG_TARGETS, GRANTABLE_ROLES, SUSPENSION_DAYS } from "./community-more";

const username = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(24, "Username must be at most 24 characters")
  .regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and underscores only");

/** In the order of the page's fields: the first that's wrong is the one it says. */
export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")).pipe(z.string().max(254)),
  username,
  password: z.string().min(10, "Use at least 10 characters").max(200, "Password is too long"),
  displayName: z.string().trim().max(40).optional(),
});

const newPassword = z.string().min(10, "Use at least 10 characters").max(200, "Password is too long");

/** The language a page is read in, for the mail it asks for. */
const lang = z.enum(["en", "es"]).catch("en");
/** The same out of any body: our pages send it along with everything about signing in. */
export const langOf = (body: unknown) => lang.parse((body as { lang?: unknown } | null)?.lang);

export const forgotSchema = z.object({
  lang,
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")).pipe(z.string().max(254)),
});

export const resetSchema = z.object({
  token: z.string().min(16).max(128),
  password: newPassword,
});

/** For the one who comes from a provider and has no account here yet. */
export const chooseNameSchema = z.object({ username });

export const joinSchema = z.object({ password: z.string().min(1, "Enter your password").max(200) });

/** `current` is missing for an account that has no password yet. */
export const changePasswordSchema = z.object({
  current: z.string().max(200).optional(),
  password: newPassword,
  /** Nothing else opens the account from then on. */
  alone: z.boolean().optional(),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(1, "Enter a display name").max(40, "Keep it under 40 characters"),
  bio: z.string().trim().max(300, "Keep your bio under 300 characters").optional(),
});

export const deleteAccountSchema = z.object({
  /** Missing for an account without one: that types its username instead. */
  password: z.string().max(200).optional(),
  username: z.string().max(100).optional(),
});

export const loginSchema = z.object({
  // With or without the @ that names are written with here.
  identifier: z
    .string()
    .trim()
    .transform((s) => s.replace(/^@/, ""))
    .pipe(z.string().min(1, "Enter your username or email").max(254)),
  password: z.string().min(1, "Enter your password").max(200),
});

/** A new account that's opened with a face, finger or PIN. */
export const passkeyAccountSchema = registerSchema.pick({ email: true, username: true });

/** Who wants a sign-in code by email. */
export const codeSchema = loginSchema.pick({ identifier: true }).extend({ lang });

/** What takes the place of a password from before the address was confirmed, or that it stays. */
export const firstPasswordSchema = z.union([z.object({ keep: z.literal(true) }), z.object({ password: newPassword })]);

export const conditionsSchema = z
  .object({
    tempC: z.number().min(-90).max(65).nullable(),
    code: z.number().int().min(0).max(99).nullable(),
    windMs: z.number().min(0).max(150).nullable(),
    gustMs: z.number().min(0).max(150).nullable(),
    /** Model precipitation this hour (mm) and its probability (%); scored by the forecast scorecard. */
    precipMm: z.number().min(0).max(500).nullable().optional(),
    precipProb: z.number().min(0).max(100).nullable().optional(),
  })
  .strict();

export type ConditionsSnapshot = z.infer<typeof conditionsSchema>;

export const postSchema = z.object({
  body: z.string().trim().min(3, "Say a little more").max(1000, "Keep it under 1000 characters"),
  category: z.enum(CATEGORY_IDS),
  severity: z.coerce.number().int().min(0).max(3),
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  place: z.string().trim().max(80).optional(),
  /** Opt-in: keep ~100 m precision. Default rounds to ~1 km for privacy. */
  precise: z
    .union([z.boolean(), z.enum(["true", "false", "on"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "on"),
  /** Opt-in: also send it to NOAA's mPING, as this MPING_OPTIONS entry (lib/mping). */
  mping: z.string().trim().max(40).optional(),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1).max(500),
});

export const flagSchema = z.object({
  type: z.enum(FLAG_TARGETS),
  id: z.string().trim().min(1).max(64),
  reason: z.enum(FLAG_REASON_IDS),
  details: z.string().trim().max(500, "Keep it under 500 characters").optional(),
});

export const blockSchema = z.object({ username });

export const moderationActionSchema = z.discriminatedUnion("action", [
  /** Close the flags and show the content again. */
  z.object({ action: z.literal("keep"), type: z.enum(FLAG_TARGETS), id: z.string().min(1).max(64) }),
  /** Delete the report or comment and close its flags. */
  z.object({ action: z.literal("remove"), type: z.enum(["post", "comment"]), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("suspend"), username, days: z.literal(SUSPENSION_DAYS) }),
  z.object({ action: z.literal("unsuspend"), username }),
]);
export type ModerationAction = z.infer<typeof moderationActionSchema>;

export const roleChangeSchema = z.object({ username, role: z.enum(GRANTABLE_ROLES), on: z.boolean() });
export type RoleChange = z.infer<typeof roleChangeSchema>;

export function firstIssue(err: z.ZodError) {
  return err.issues[0]?.message ?? "Invalid input";
}

/** The same, with the field it's about: the page says it beside that one. */
export function wrongField(err: z.ZodError): { error: string; field?: string } {
  const field = err.issues[0]?.path[0];
  return { error: firstIssue(err), ...(typeof field === "string" && { field }) };
}
