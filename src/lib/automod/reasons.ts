/**
 * What the auto mod can say about a text, and the words for it. Small and free of the word lists, so pages may load
 * it; the rules themselves (rules.ts) stay on the server.
 */
import type { Category } from "../community";

/** Reports people act on: never refused for their words, and hidden only when it must be. */
export const HAZARDS: ReadonlySet<string> = new Set<Category>(["tornado", "hail", "flooding", "wind", "lightning", "snow", "rain"]);

/** "misfit" comes from the info checker (lib/report-check): a report that doesn't fit the radar. */
export const MOD_REASONS = ["spam", "link", "slur", "threat", "sexual", "contact", "address", "insult", "repeat", "flood", "misfit"] as const;
export type ModReason = (typeof MOD_REASONS)[number];
export const isModReason = (v: unknown): v is ModReason => MOD_REASONS.includes(v as ModReason);

/** Why something wasn't posted, and what to change. Shown to the person who wrote it. */
export const REFUSED: Record<ModReason, string> = {
  spam: "Not posted: this reads like advertising. The spotter network is for weather reports only.",
  link: "Not posted: links to sites we don't know aren't allowed. Take the link out and post again.",
  slur: "Not posted: it has a slur or hateful words in it. Take them out and post again.",
  threat: "Not posted: it reads like a threat. Take that out and post again.",
  sexual: "Not posted: it has sexual content in it. Take that out and post again.",
  contact: "Not posted: it has a phone number or email address in it. Take that out and post again.",
  address: "Not posted: it says where someone lives. Take the address out and post again.",
  insult: "Not posted: it insults someone. Take that out and post again.",
  repeat: "Not posted: you already posted this.",
  flood: "Not posted: that's a lot of posts in a short time. Wait a minute and try again.",
  misfit: "Not posted: it doesn't fit the radar.",
};

const each = (words: (reason: ModReason) => string) => Object.fromEntries(MOD_REASONS.map((r) => [r, words(r)])) as Record<ModReason, string>;

/** The same for a display name or username. */
export const REFUSED_NAME: Record<ModReason, string> = {
  ...each(() => "Pick another name: this one can't be used here."),
  spam: "Pick another name: this one reads like advertising.",
  slur: "Pick another name: this one has hateful words in it.",
  threat: "Pick another name: this one reads like a threat.",
  sexual: "Pick another name: this one has sexual content in it.",
  insult: "Pick another name: this one insults people.",
  link: "Pick another name: this one has a link in it.",
  contact: "Pick another name: this one has a phone number or email address in it.",
};

/** The same for a bio. */
export const REFUSED_BIO: Record<ModReason, string> = {
  ...each(() => "Bio not saved: it can't be used here."),
  spam: "Bio not saved: it reads like advertising.",
  slur: "Bio not saved: it has a slur or hateful words in it.",
  threat: "Bio not saved: it reads like a threat.",
  sexual: "Bio not saved: it has sexual content in it.",
  insult: "Bio not saved: it insults someone.",
  link: "Bio not saved: links to sites we don't know aren't allowed.",
  contact: "Bio not saved: it has someone's phone number or email address in it.",
  address: "Bio not saved: it says where someone lives.",
};

/** Why something waits for a moderator, for the person who wrote it. Follows "Waiting for a moderator." */
export const HELD: Record<ModReason, string> = {
  spam: "It may be advertising.",
  link: "It links to a site we don't know.",
  slur: "It may have hateful words in it.",
  threat: "It may be a threat.",
  sexual: "It may have sexual content in it.",
  contact: "It may have someone's phone number or email address in it.",
  address: "It may say where someone lives.",
  insult: "It may insult someone.",
  repeat: "The same text was posted several times.",
  flood: "Many reports came from this account in a short time.",
  misfit: "It doesn't fit the radar.",
};

/** The same reasons as the moderators' queue lists them. */
export const MOD_REASON_LABELS: Record<ModReason, string> = {
  spam: "Reads like advertising",
  link: "Links to an unknown site",
  slur: "Slur or hateful words",
  threat: "Reads like a threat",
  sexual: "Sexual content",
  contact: "Someone's phone number or email address",
  address: "Someone's address",
  insult: "Insults someone",
  repeat: "Same text again and again",
  flood: "Many reports in a short time",
  misfit: "Doesn't fit the radar",
};
