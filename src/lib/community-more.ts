/** Flags, suspensions, roles and ranks: for the community's own pages and the server. */
import { translator, type Translator } from "./i18n/core";
import { type FlagReason, type GrantableRole } from "./community";

export const TIERS = [
  { min: 500, name: "Legend", color: "#f472b6" },
  { min: 100, name: "Storm Chaser", color: "#f97316" },
  { min: 25, name: "Trusted Spotter", color: "#a78bfa" },
  { min: 5, name: "Spotter", color: "#38bdf8" },
  { min: 0, name: "Observer", color: "#94a3b8" },
] as const;
/** Confirmations needed for the Trusted Spotter rank. */
export const TRUSTED_SPOTTER_MIN = TIERS.find((t) => t.name === "Trusted Spotter")!.min;
export const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
/* ---------- Blocking and moderation ---------- */

/** Why someone flags a report, comment or account for the moderators. */
export const FLAG_REASONS = {
  spam: "Spam or advertising",
  harassment: "Harassment or bullying",
  hate: "Hateful or abusive content",
  sexual: "Sexual or graphic content",
  violence: "Threats or violence",
  misleading: "False or misleading weather report",
  privacy: "Shares someone's private information",
  other: "Something else",
} as const;
export const FLAG_REASON_IDS = Object.keys(FLAG_REASONS) as [FlagReason, ...FlagReason[]];
export const FLAG_TARGETS = ["post", "comment", "user"] as const;
/** Open flags from this many different people hide a report or comment until a moderator looks at it. */
export const AUTO_HIDE_FLAGS = 3;
/** Suspension lengths a moderator can choose, in days; 0 means permanent. */
export const SUSPENSION_DAYS = [1, 7, 30, 0] as const;
/** Stored for permanent suspensions (year 9999). */
export const PERMANENT_SUSPENSION = 253_402_300_799_000;
/**
 * Roles a moderator can give or take away in the app (stored in user_roles),
 * lowest first. Trusted Spotter: any moderator. WarnGen (issuing spotter
 * warnings) and Moderator: only the moderators named in MODERATORS, so a
 * moderator appointed in the app can't hand out the higher roles.
 */
export const GRANTABLE_ROLES = ["trusted", "warngen", "moderator"] as const;
export const ROLE_LABELS: Record<GrantableRole, string> = { trusted: "Trusted Spotter", warngen: "WarnGen", moderator: "Moderator" };
/** "This account is suspended until Oct 20, 2026." / "This account has been suspended." for permanent suspensions. */
export function suspensionText(until: number, t: Translator = translator("en")) {
  if (until >= PERMANENT_SUSPENSION) return t("This account has been suspended.");
  const date = new Date(until).toLocaleDateString(t.locale, { dateStyle: "medium", timeZone: "UTC" });
  return t("This account is suspended until {date}.", { date });
}
