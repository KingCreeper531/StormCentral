/**
 * Community "Spotter Network" — shared (client + server) definitions. What the server checks requests with is in
 * community-schemas.ts: every page loads this file, and only the server needs the validation library.
 */
import type { ModReason } from "./automod/reasons";
import type { ConditionsSnapshot } from "./community-schemas";
import type { ReportCheck } from "./report-check";
import type { NwsReportRef } from "./nws-match";
import { translator, type Translator } from "./i18n/core";

export type { ConditionsSnapshot, ModerationAction, RoleChange } from "./community-schemas";

export const CATEGORIES = {
  observation: { label: "Observation", icon: "cloudy-2-day", color: "#94a3b8" },
  rain: { label: "Heavy rain", icon: "rainy-3", color: "#38bdf8" },
  snow: { label: "Snow / ice", icon: "snowy-2", color: "#e0f2fe" },
  hail: { label: "Hail", icon: "hail", color: "#a5f3fc" },
  wind: { label: "Wind damage", icon: "wind", color: "#fbbf24" },
  tornado: { label: "Tornado / funnel", icon: "tornado", color: "#f43f5e" },
  flooding: { label: "Flooding", icon: "rainy-3", color: "#0f9d8a" },
  lightning: { label: "Lightning", icon: "thunderstorms", color: "#c084fc" },
  fog: { label: "Fog / visibility", icon: "fog", color: "#cbd5e1" },
  sky: { label: "Sky photo", icon: "clear-day", color: "#fde68a" },
} as const;

export type Category = keyof typeof CATEGORIES;
export const CATEGORY_IDS = Object.keys(CATEGORIES) as [Category, ...Category[]];

export const SEVERITY_LABELS = ["Info", "Notable", "Significant", "Dangerous"] as const;

export const TIERS = [
  { min: 500, name: "Legend", color: "#f472b6" },
  { min: 100, name: "Storm Chaser", color: "#f97316" },
  { min: 25, name: "Trusted Spotter", color: "#a78bfa" },
  { min: 5, name: "Spotter", color: "#38bdf8" },
  { min: 0, name: "Observer", color: "#94a3b8" },
] as const;

export function tierFor(reputation: number) {
  return TIERS.find((t) => reputation >= t.min) ?? TIERS[TIERS.length - 1]!;
}

/** Confirmations needed for the Trusted Spotter rank. */
export const TRUSTED_SPOTTER_MIN = TIERS.find((t) => t.name === "Trusted Spotter")!.min;

/** What someone ranks as: their confirmations, raised to Trusted Spotter when they were granted it (TRUSTED_SPOTTERS). */
export const rankOf = (author: { reputation: number; trusted?: boolean }) => (author.trusted ? Math.max(author.reputation, TRUSTED_SPOTTER_MIN) : author.reputation);

/** Shown instead of the rank for the people who build Storm Central. */
export const DEVELOPER_BADGE = { name: "Developer", color: "#5b9cf6" } as const;

/** The badge next to someone's name: Developer, or their rank. */
export function badgeFor(author: { reputation: number; developer?: boolean; trusted?: boolean }) {
  return author.developer ? DEVELOPER_BADGE : tierFor(rankOf(author));
}

/** The most posts one answer for a part of the map has. */
export const MAX_VIEW_POSTS = 300;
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

export type FlagReason = keyof typeof FLAG_REASONS;
export const FLAG_REASON_IDS = Object.keys(FLAG_REASONS) as [FlagReason, ...FlagReason[]];
export const FLAG_TARGETS = ["post", "comment", "user"] as const;
export type FlagTarget = (typeof FLAG_TARGETS)[number];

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
export type GrantableRole = (typeof GRANTABLE_ROLES)[number];
export const ROLE_LABELS: Record<GrantableRole, string> = { trusted: "Trusted Spotter", warngen: "WarnGen", moderator: "Moderator" };

/** One account's roles, for the moderators' Roles panel. */
export interface RoleInfoDto {
  username: string;
  displayName: string;
  /** Roles from the code or the environment (MODERATORS, WARNGEN_ISSUERS, TRUSTED_SPOTTERS, DEVELOPERS): shown, never changed in the app. */
  builtIn: { moderator: boolean; warngen: boolean; trusted: boolean; developer: boolean };
  /** Roles given in the app, with who gave them and when. */
  granted: { role: GrantableRole; by: string | null; at: number }[];
  /** Which roles the viewer may change for this account. */
  canChange: Record<GrantableRole, boolean>;
}

/** The Roles panel's list: every role given in the app, newest first, and what the viewer may change. */
export interface GrantedListDto {
  granted: GrantedRoleDto[];
  canChange: Record<GrantableRole, boolean>;
  /** The viewer's username: nobody changes their own roles. */
  you: string;
}

export interface GrantedRoleDto {
  username: string;
  displayName: string;
  role: GrantableRole;
  by: string | null;
  at: number;
}

/** "This account is suspended until Oct 20, 2026." / "This account has been suspended." for permanent suspensions. */
export function suspensionText(until: number, t: Translator = translator("en")) {
  if (until >= PERMANENT_SUSPENSION) return t("This account has been suspended.");
  const date = new Date(until).toLocaleDateString(t.locale, { dateStyle: "medium", timeZone: "UTC" });
  return t("This account is suspended until {date}.", { date });
}

export interface BlockedUserDto {
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  blockedAt: number;
}

/** A suspended account, for the moderators to see and lift. */
export interface SuspendedDto {
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  suspendedUntil: number;
}

/** One item in the moderation queue: what people flagged or the auto mod sent there, with every open reason. */
export interface QueueItemDto {
  type: FlagTarget;
  id: string;
  /** Hidden from others while it waits for review. */
  hidden: boolean;
  firstFlaggedAt: number;
  flags: { reason: FlagReason; details: string | null; reporter: string; createdAt: number }[];
  /** What the auto mod or the info checker made of it, and the words it went by. */
  auto: { reason: ModReason; found: string | null; createdAt: number }[];
  author: { username: string; displayName: string; avatarHue: number; avatarUrl: string | null; suspendedUntil: number | null } | null;
  /** The flagged text: a report's or comment's body, or an account's bio. */
  body: string | null;
  image: string | null;
  createdAt: number | null;
  /** For a comment: the report it belongs to. */
  postId: string | null;
  /** For a report: what kind it was posted as, how bad, and where. */
  report?: { category: Category; severity: number; place: string | null; lat: number; lon: number };
  /** For a report: what the info checker went by. */
  check?: ReportCheck;
  /** On the last item shown of an account: how many more of its things are waiting. */
  more?: number;
}

export interface QueueDto {
  items: QueueItemDto[];
  /** Waiting besides those shown (and besides `more`). */
  waiting: number;
}

/** GET /api/moderation: what's waiting for review, and who is suspended now. */
export interface ModerationDto extends QueueDto {
  suspended: SuspendedDto[];
}

/** Placeholder names that say nothing about where a report is ("My location"). */
export const isGenericPlace = (p: string | null | undefined) => !p || /^(my|current|your)( current)? location$/i.test(p.trim());

/**
 * "5 km al N de Norman, OK": how far from a town a phone puts itself, in its person's units and language. A report everybody
 * reads doesn't take that; the server says it in miles and English, like every other report.
 */
export const isMeasuredPlace = (p: string) => /^\d+ (?:mi|km) (?:[NESWO]{1,2} of|al [NESO]{1,2} de) /.test(p.trim());

/** Public URL of a profile picture stored in `media`. */
export const avatarUrl = (mediaId: string | null | undefined) => (mediaId ? `/api/media/${mediaId}` : null);

export interface PostAuthor {
  username: string;
  displayName: string;
  avatarHue: number;
  avatarUrl: string | null;
  reputation: number;
  /** One of the app's developers (DEVELOPERS); shown as a badge instead of the rank. */
  developer: boolean;
  /** Granted the Trusted Spotter rank (TRUSTED_SPOTTERS), whatever their confirmations. */
  trusted: boolean;
}

export interface PostDto {
  id: string;
  body: string;
  category: Category;
  severity: number;
  lat: number;
  lon: number;
  place: string | null;
  createdAt: number;
  image: { url: string; width: number | null; height: number | null } | null;
  conditions: ConditionsSnapshot | null;
  author: PostAuthor;
  verifications: number;
  comments: number;
  viewerVerified: boolean;
  isOwn: boolean;
  /** Only ever true for the author: hidden from everyone else while flags await a moderator. */
  hidden: boolean;
  /** Only for the author: why the auto mod keeps it out of sight until a moderator has looked. */
  held?: ModReason;
  /** The words it was held for. */
  heldFor?: string;
  /** The NWS Local Storm Report that confirmed it (lib/nws-match), when one did. */
  nws: NwsReportRef | null;
  /** An alert about it says that it isn't confirmed yet (needsCaution in lib/report-check). */
  unconfirmed?: true;
  /** Whether it fits the radar and the rest (lib/report-check). Missing: nothing to say. */
  check?: ReportCheck;
  distanceKm?: number;
}

export interface CommentDto {
  id: string;
  body: string;
  createdAt: number;
  author: Omit<PostAuthor, "reputation">;
  isOwn: boolean;
  hidden: boolean;
  /** As on a report. */
  held?: ModReason;
  heldFor?: string;
}

/** What POST /api/posts and …/comments answer: it was stored, and what became of it. */
export interface PostedDto {
  id: string;
  /** Out of sight until a moderator lets it through, and why. */
  held?: ModReason;
  /** The words it was held for. */
  found?: string;
  /** Taken out of the text before it went up. */
  removed?: ("contact" | "address" | "link")[];
  /** The writer, or someone with them, may be in danger. */
  danger?: true;
}

/** Someone confirmed or commented on one of your reports (GET /api/activity). */
export interface ActivityItem {
  /** Stable id: "c:<commentId>", "v:<postId>:<username>" or "n:<postId>" (the NWS confirmed it). */
  id: string;
  kind: "confirm" | "comment" | "nws";
  at: number;
  postId: string;
  /** The start of your report's text. */
  postPreview: string;
  actor: { username: string; displayName: string };
  /** The comment, for comments. */
  text: string | null;
}

export interface FeedResponse {
  posts: PostDto[];
  nextCursor: string | null;
}
