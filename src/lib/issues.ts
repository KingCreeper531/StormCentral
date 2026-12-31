/**
 * What people report about Storm Central itself, on the website's Reports page (scripts/code-site/reports.js): the kinds, the
 * limits, and the shapes that go over the line. "Issues" in the code, because "reports" are the spotters' weather reports.
 */
import { z } from "zod";

export const ISSUE_KINDS = ["bug", "warning", "idea", "security"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];
/** These are for us alone, whatever a moderator presses: a hole isn't told to everybody, and a place somebody lives in neither. */
export const PRIVATE_KINDS: ReadonlySet<string> = new Set<IssueKind>(["warning", "security"]);

export const ISSUE_STATES = ["open", "working", "fixed", "closed"] as const;
export type IssueState = (typeof ISSUE_STATES)[number];

export const MAX_PICTURES = 3;
export const MAX_ANSWERS = 30;
/** So many of each kind the moderators see at a time. */
export const QUEUE_OF_A_KIND = 50;

/** Text as typed, without characters nobody sees (they can turn the reading direction around) and without a wall of empty lines. */
const typed = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.toWellFormed().replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, "").replace(/\n{3,}/g, "\n\n").trim())
    .pipe(z.string().max(max, `Keep it under ${max} characters`));
const maybe = (max: number) => typed(max).optional().transform((s) => s || undefined);

/** 32 random bytes in base64url, made by the writer's browser: the secret part of their link. */
const key = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "This page is out of date. Load it again.");
const id = z.string().regex(/^[a-z0-9]{12}$/);

export const newIssueSchema = z
  .object({
    kind: z.enum(ISSUE_KINDS),
    body: typed(4000).pipe(z.string().min(10, "Say a little more about what happened")),
    expected: maybe(1000),
    place: maybe(120),
    happened: maybe(120),
    device: maybe(160),
    key,
  })
  // Where and when is only asked, and only kept, for a warning.
  .transform((v) => (v.kind === "warning" ? v : { ...v, place: undefined, happened: undefined }));
export type NewIssue = z.infer<typeof newIssueSchema>;

export const mineSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), id, key }),
  z.object({ action: z.literal("answer"), id, key, body: typed(2000).pipe(z.string().min(2)) }),
  z.object({ action: z.literal("delete"), id, key }),
]);

/**
 * What a moderator does with a report. `read`: the writer's new answers that were on their screen. Only these count as seen then: one
 * that came in the meantime still waits.
 */
const on = { id, read: z.array(z.string().uuid()).max(MAX_ANSWERS).default([]) };
export const issueActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("show"), ...on, title: typed(120).pipe(z.string().min(3)) }),
  z.object({ action: z.literal("hide"), ...on }),
  z.object({ action: z.literal("state"), ...on, state: z.enum(ISSUE_STATES), fixedIn: maybe(40) }),
  z.object({ action: z.literal("answer"), ...on, body: typed(2000).pipe(z.string().min(2)) }),
  /** Read, and there's nothing to do. */
  z.object({ action: z.literal("seen"), ...on }),
  z.object({ action: z.literal("refuse"), ...on }),
  z.object({ action: z.literal("delete"), ...on }),
  /** It's about a hole or a warning after all. There is no way back. It waits anew then, as a refused one that's brought back does. */
  z.object({ action: z.literal("private"), id, kind: z.enum(["warning", "security"]) }),
  z.object({ action: z.literal("restore"), id }),
  z.object({ action: z.literal("refuse-all"), ids: z.array(id).min(1).max(QUEUE_OF_A_KIND) }),
  z.object({ action: z.literal("part"), what: z.enum(["answer", "picture"]), part: z.string().uuid(), do: z.enum(["show", "hide", "delete"]) }),
]);
export type IssueAction = z.infer<typeof issueActionSchema>;

export interface IssueRow {
  id: string;
  kind: IssueKind;
  title: string;
  state: IssueState;
  fixedIn: string | null;
  createdAt: number;
  answers: number;
}
export interface IssuesDto {
  /** Whether a report can be sent now, and Turnstile's public key where that is used. Without one our own check is (own-check.ts). */
  open: boolean;
  siteKey: string | null;
  issues: IssueRow[];
}
export interface IssuePictureDto {
  id: string;
  width: number | null;
  height: number | null;
}
export interface IssueDto extends IssueRow {
  body: string;
  expected: string | null;
  device: string | null;
  replies: { ours: boolean; body: string; createdAt: number }[];
  pictures: IssuePictureDto[];
}
/** The writer's own view: also what isn't let through yet. */
export interface MyIssueDto extends Omit<IssueDto, "replies"> {
  place: string | null;
  happened: string | null;
  /** Everybody can read it. */
  shown: boolean;
  private: boolean;
  /** Nobody else will read it, and it's deleted for good after 30 days. The writer can do that sooner. */
  refused: boolean;
  /** The answer just written sounds as if somebody were in danger: the page says to call for help. */
  danger?: boolean;
  replies: { ours: boolean; body: string; createdAt: number; waiting: boolean }[];
}
/** What the moderators see. */
export interface QueuedIssueDto extends Omit<MyIssueDto, "replies" | "pictures" | "danger"> {
  /** Waits for us: nobody has done anything with it yet, or its writer has answered since (`unseen` below). */
  waits: boolean;
  /** Nobody has done anything with it, nor has anybody answered: it can be refused together with others. */
  untouched: boolean;
  auto: string | null;
  same: number;
  changedAt: number;
  replies: { id: string; ours: boolean; body: string; createdAt: number; shown: boolean; unseen: boolean; auto: string | null }[];
  pictures: (IssuePictureDto & { shown: boolean })[];
}

export interface IssueQueueDto {
  /** At most QUEUE_OF_A_KIND of each kind, what waits first. */
  issues: QueuedIssueDto[];
  /** How many there are in all, and how many of them wait for us. */
  counts: Record<IssueKind, { waiting: number; all: number }>;
}

/** The first sentence, short enough for a list. */
export function titleOf(body: string): string {
  const line = body.split("\n")[0]!.trim();
  const first = line.match(/^.{12,}?[.!?](?=\s|$)/)?.[0] ?? line;
  const plain = first.replace(/[.!]$/, "");
  if (plain.length <= 90) return plain;
  // Between whole characters as people see them: an emoji can be many of the computer's.
  let cut = "";
  for (const { segment } of new Intl.Segmenter("en").segment(plain.slice(0, 200))) {
    if (cut.length + segment.length > 85) break;
    cut += segment;
  }
  const space = cut.lastIndexOf(" ");
  return `${space > 40 ? cut.slice(0, space) : cut} …`;
}
