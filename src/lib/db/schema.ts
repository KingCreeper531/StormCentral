/**
 * Community database schema (SQLite / libSQL via Drizzle).
 * Timestamps are epoch milliseconds. Keep SCHEMA_SQL in sync — the
 * `schema.test.ts` drift test exercises every table through Drizzle
 * against a database created only from SCHEMA_SQL.
 */
import { blob, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  /** Empty: the account has no password, only another way in (`identities`). */
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  avatarHue: integer("avatar_hue").notNull(),
  bio: text("bio"),
  /** Profile picture (a row in `media`), or null for the initial-letter avatar. */
  avatarMediaId: text("avatar_media_id"),
  createdAt: integer("created_at").notNull(),
  /** Set by a moderator: no posting, commenting or confirming until then, and the account's content is hidden. */
  suspendedUntil: integer("suspended_until"),
  /** When its email address was shown to be its owner's: by a code or link we sent there, or by Google. Null: never. */
  emailConfirmedAt: integer("email_confirmed_at"),
  /**
   * What opened the account before its address was confirmed waits: its password, and a provider's person with another
   * address. Whoever has the mailbox says whether that was them (lib/auth/codes.ts). Null: nothing waits.
   */
  pausedAt: integer("paused_at"),
  /** When its owner was offered to sign in with a face, finger or PIN: once, on whichever device that was. */
  passkeyOfferedAt: integer("passkey_offered_at"),
  /** What the marks of its devices are made with (lib/auth/known-device.ts). Null until the next sign-in; a reset takes it away, and with it all of them. */
  deviceKey: text("device_key"),
  /** 1: here since before addresses were ever confirmed. What's new has to be; these can't be blamed for it. */
  older: integer("older").notNull().default(0),
});

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 of the bearer token — the raw token never touches the DB. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time password-reset links. Like sessions, only the token's SHA-256 is stored. */
export const passwordResets = sqliteTable(
  "password_resets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

/**
 * Sign-in codes sent by email (lib/auth/codes.ts). The id is the SHA-256 of a token only the browser that asked has, and
 * the code is hashed together with it. A row is made for every question, before the name is looked up.
 */
export const signInCodes = sqliteTable(
  "sign_in_codes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** Empty: no code opens anything here (nobody has that name, or no mail went out). */
    codeHash: text("code_hash").notNull(),
    tries: integer("tries").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sign_in_codes_user_idx").on(t.userId), index("sign_in_codes_expires_idx").on(t.expiresAt)],
);

/** Keys on somebody's devices that open their account with a face, finger or PIN (lib/auth/passkeys.ts). The id is the browser's own (base64url). */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicKey: blob("public_key", { mode: "buffer" }).notNull(),
    /** How often it was used, where the device counts that. */
    counter: integer("counter").notNull(),
    /** How a browser can reach it (JSON list). */
    transports: text("transports").notNull(),
    /** The device it was made on: "Safari, iPhone". */
    name: text("name").notNull(),
    createdAt: integer("created_at").notNull(),
    usedAt: integer("used_at").notNull(),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** What a device was asked to sign: good for one answer, within a minute. */
export const passkeyChallenges = sqliteTable(
  "passkey_challenges",
  {
    challenge: text("challenge").primaryKey(),
    /** For what: "in", "own" (one more for an account) or "new" (a new account). */
    why: text("why").notNull(),
    /** Whose it will be; not of somebody yet for a new account. */
    userId: text("user_id"),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("passkey_challenges_expires_idx").on(t.expiresAt)],
);

/** One row for each mail that went out in the last day (lib/server/mail-share.ts). */
export const sentMails = sqliteTable(
  "sent_mails",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    userId: text("user_id").notNull(),
    /** 1: nobody had confirmed the account's address. */
    unsure: integer("unsure").notNull(),
    /** The known device that asked, if it went out of the reserve for those. */
    device: text("device"),
    at: integer("at").notNull(),
  },
  (t) => [index("sent_mails_at_idx").on(t.at)],
);

/** Notes to owners that didn't fit into the day's mails: sent when there's room, and shown in Settings until then (lib/server/owner-mail.ts). One of a kind for an account. */
export const keptNotes = sqliteTable(
  "kept_notes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** When it happened. */
    at: integer("at").notNull(),
    /** Which device it was about. */
    device: text("device"),
    /** The language to write it in. */
    lang: text("lang"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/**
 * Other ways into an account than its password (lib/auth/identities.ts): the provider's own number for the person, and
 * the address they have there. One person opens one account, and an account has at most one of each provider's.
 */
export const identities = sqliteTable(
  "identities",
  {
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: integer("created_at").notNull(),
    usedAt: integer("used_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.subject] }), uniqueIndex("identities_user_idx").on(t.userId, t.provider)],
);

/** Known to a provider, but without an account here yet: for an hour, and only for the browser with the token (its SHA-256 is the id). */
export const pendingSignIns = sqliteTable(
  "pending_sign_ins",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    email: text("email").notNull(),
    next: text("next").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("pending_sign_ins_expires_idx").on(t.expiresAt)],
);

export const media = sqliteTable("media", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  width: integer("width"),
  height: integer("height"),
  size: integer("size").notNull(),
  bytes: blob("bytes", { mode: "buffer" }).notNull(),
  createdAt: integer("created_at").notNull(),
});

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    category: text("category").notNull(),
    severity: integer("severity").notNull().default(0),
    lat: real("lat").notNull(),
    lon: real("lon").notNull(),
    place: text("place"),
    mediaId: text("media_id").references(() => media.id, { onDelete: "set null" }),
    /** JSON snapshot of model conditions at post time (ground truth vs. model). */
    conditions: text("conditions"),
    createdAt: integer("created_at").notNull(),
    /** Hidden from everyone but its author while flagged reports await a moderator. */
    hidden: integer("hidden").notNull().default(0),
    /** JSON of the NWS Local Storm Report that confirmed this one (lib/nws-match), when one did. */
    nwsReport: text("nws_report"),
    nwsConfirmedAt: integer("nws_confirmed_at"),
    /** The report's id at NOAA's mPING once it was sent there (lib/mping). */
    mpingId: text("mping_id"),
  },
  (t) => [index("posts_created_idx").on(t.createdAt), index("posts_geo_idx").on(t.lat, t.lon), index("posts_user_idx").on(t.userId)],
);

export const verifications = sqliteTable(
  "verifications",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    hidden: integer("hidden").notNull().default(0),
  },
  (t) => [index("comments_post_idx").on(t.postId, t.createdAt), index("comments_user_idx").on(t.userId, t.createdAt)],
);

/** One person blocking another: neither sees the other's reports or comments, and they can't interact. */
export const blocks = sqliteTable(
  "blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index("blocks_blocked_idx").on(t.blockedId)],
);

/**
 * A person flagging a report, comment or account for moderators. One flag per
 * person per target; `status` is open until a moderator acts on it.
 */
export const flags = sqliteTable(
  "flags",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    reason: text("reason").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"),
    createdAt: integer("created_at").notNull(),
    resolvedAt: integer("resolved_at"),
  },
  (t) => [
    uniqueIndex("flags_once_idx").on(t.reporterId, t.targetType, t.targetId),
    index("flags_target_idx").on(t.targetType, t.targetId, t.status),
    index("flags_status_idx").on(t.status, t.createdAt),
  ],
);

/**
 * What the auto mod (server/automod) and the info checker (server/report-check) passed on to the moderators: a report
 * or comment waiting out of sight, or an account whose name or bio needs a look. One row per thing and reason. A `kept`
 * row remembers what a moderator let through, by `print` (automod/text letThroughPrint), so the same text isn't held again.
 */
export const automodHolds = sqliteTable(
  "automod_holds",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    reason: text("reason").notNull(),
    /** The words, link or count it went by, for the moderators only. */
    found: text("found"),
    print: text("print").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: integer("created_at").notNull(),
    resolvedAt: integer("resolved_at"),
  },
  (t) => [
    uniqueIndex("automod_holds_once_idx").on(t.targetType, t.targetId, t.reason),
    index("automod_holds_status_idx").on(t.status, t.createdAt),
    index("automod_holds_print_idx").on(t.print, t.status),
    index("automod_holds_user_idx").on(t.userId),
  ],
);

/**
 * What the info checker found for a report (lib/report-check): whether it fits the radar, warnings and other data of
 * its place and time, and what it went by. No row: nothing to check, or posted before there was a checker. `mping` is
 * what the spotter picked for mPING while a report that doesn't fit waits for a person to confirm it.
 */
export const reportChecks = sqliteTable(
  "report_checks",
  {
    postId: text("post_id")
      .primaryKey()
      .references(() => posts.id, { onDelete: "cascade" }),
    level: text("level").notNull(),
    reasons: text("reasons").notNull(),
    checkedAt: integer("checked_at").notNull(),
    mping: text("mping"),
  },
);

/**
 * Spotter WarnGen: unofficial warnings a spotter drew and issued from
 * Professional mode, shown only to signed-in spotter-network members. One
 * row per warning; an update replaces the polygon, time and tags and bumps
 * `revision`. The product text is generated from these fields when shown.
 */
export const spotterWarnings = sqliteTable(
  "spotter_warnings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Per-year sequence ("Spotter Tornado Warning #12"). */
    year: integer("year").notNull(),
    number: integer("number").notNull(),
    kind: text("kind").notNull(),
    /** Closed [lon, lat] ring as JSON. */
    polygon: text("polygon").notNull(),
    /** Bounding box, for the time/area queries. */
    west: real("west").notNull(),
    south: real("south").notNull(),
    east: real("east").notNull(),
    north: real("north").notNull(),
    issuedAt: integer("issued_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    cancelledAt: integer("cancelled_at"),
    revision: integer("revision").notNull().default(0),
    /** {lat, lon, t} of the storm when issued, JSON or null. */
    storm: text("storm"),
    /** {headingDeg, speedKt}, JSON or null (stationary). */
    motion: text("motion"),
    basis: text("basis").notNull(),
    hail: real("hail").notNull().default(0),
    wind: integer("wind").notNull().default(0),
    tornadoPossible: integer("tornado_possible").notNull().default(0),
    threat: text("threat").notNull().default("base"),
    notes: text("notes"),
    place: text("place"),
    /** Town names inside the polygon, JSON array. */
    locations: text("locations"),
  },
  (t) => [index("spotter_warnings_expires_idx").on(t.expiresAt), index("spotter_warnings_user_idx").on(t.userId, t.issuedAt), uniqueIndex("spotter_warnings_number_idx").on(t.year, t.number)],
);

/**
 * Spotters sharing their live position as storm chasers: one row each, only
 * the latest fix (no history), deleted when they stop sharing and pruned once
 * stale or past the sharing window.
 */
export const chaserPositions = sqliteTable(
  "chaser_positions",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    lat: real("lat").notNull(),
    lon: real("lon").notNull(),
    /** Degrees clockwise from north; null when standing still or unknown. */
    heading: real("heading"),
    speedKmh: real("speed_kmh"),
    accuracyM: real("accuracy_m"),
    updatedAt: integer("updated_at").notNull(),
    /** Their YouTube live stream link (lib/chasers parseStream), when they gave one. */
    stream: text("stream"),
    /** When sharing turns itself off (the window picked in Settings, at most 12 h). */
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("chaser_positions_updated_idx").on(t.updatedAt)],
);

/** A person's settings, synced between their devices (lib/sync/settings.ts): one row per account. */
export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id").primaryKey(),
  data: text("data").notNull(),
  /** When the device that sent them last changed them (epoch ms), always later than the one before: it names that change. */
  changedAt: integer("changed_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/** Roles a moderator gave in the app (Trusted Spotter, Moderator); built-in roles live in the code and environment. */
export const userRoles = sqliteTable(
  "user_roles",
  {
    userId: text("user_id").notNull(),
    role: text("role").notNull(),
    /** The moderator who gave it (no foreign key: the record stays if they delete their account). */
    grantedBy: text("granted_by"),
    grantedAt: integer("granted_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

/**
 * Phones that want to be woken for a warning (lib/server/push/registrations.ts): what it takes to reach one, and the
 * map squares its places are in. Not whose phone it is, nor where exactly, and never in the nightly backup.
 */
export const pushRegistrations = sqliteTable("push_registrations", {
  /** SHA-256 of a token only the phone has. */
  id: text("id").primaryKey(),
  /** The phone's address at its push service, and its keys for messages nobody else can read. */
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  /** JSON, `["135:-325"]`: a quarter of a degree each (lib/server/push/squares.ts). */
  squares: text("squares").notNull(),
  /** The kinds of warnings it wants, one bit each, and 1 for warnings only or 2 for watches and advisories too. */
  kinds: integer("kinds").notNull(),
  level: integer("level").notNull(),
  /** The day it last registered, in days since 1970: gone after sixty days without. */
  seenDay: integer("seen_day").notNull(),
});

/**
 * What people report about Storm Central itself (lib/issues): mistakes, ideas, wrong or missing warnings, security holes. Not the
 * spotters' weather reports, which are `posts`. Written without an account, so nothing of a stranger's is shown before a
 * moderator let it through (`shown`), and warnings and security holes never are.
 */
export const issues = sqliteTable(
  "issues",
  {
    id: text("id").primaryKey(),
    /** IssueKind. */
    kind: text("kind").notNull(),
    /** From the first sentence; a moderator may write a better one. */
    title: text("title").notNull(),
    body: text("body").notNull(),
    expected: text("expected"),
    /** Warnings only, as typed: where and when. */
    place: text("place"),
    happened: text("happened"),
    /** Only when the writer said so. */
    device: text("device"),
    /** IssueState. */
    state: text("state").notNull().default("open"),
    fixedIn: text("fixed_in"),
    shown: integer("shown").notNull().default(0),
    /** The SHA-256 of the writer's secret link. The link itself isn't kept. */
    keyHash: text("key_hash").notNull(),
    /** The SHA-256 of all that was sent with it, to know the same report sent once more from another one. */
    sentHash: text("sent_hash").notNull(),
    /** What the auto mod thinks of it, for the moderators. */
    auto: text("auto"),
    /** "Happens to me too": a hint for the moderators, never shown (one person can press it on several devices). */
    same: integer("same").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    changedAt: integer("changed_at").notNull(),
    /** The last change that everybody may see. */
    publicAt: integer("public_at").notNull(),
    /** A moderator has done something with it. Until then it waits for us, whatever else happens to it. */
    seen: integer("seen").notNull().default(0),
    /** Since when the moderators know of it by mail (warnings and security problems only). */
    toldAt: integer("told_at"),
    /** Fixed or closed since. */
    doneAt: integer("done_at"),
    /** Refused by a moderator: gone for everybody, and deleted for good after 30 days. */
    refusedAt: integer("refused_at"),
  },
  (t) => [uniqueIndex("issues_key_idx").on(t.keyHash), index("issues_shown_idx").on(t.shown, t.createdAt), index("issues_created_idx").on(t.createdAt)],
);

export const issueAnswers = sqliteTable(
  "issue_answers",
  {
    id: text("id").primaryKey(),
    issueId: text("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    /** Written by us, not by who reported it. */
    ours: integer("ours").notNull(),
    body: text("body").notNull(),
    shown: integer("shown").notNull().default(0),
    /** The writer's only: a moderator had it on the screen when they did something. Until then it waits for us. */
    seen: integer("seen").notNull().default(0),
    /** As for the report itself. */
    toldAt: integer("told_at"),
    auto: text("auto"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("issue_answers_issue_idx").on(t.issueId, t.createdAt)],
);

export const issuePictures = sqliteTable(
  "issue_pictures",
  {
    id: text("id").primaryKey(),
    issueId: text("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    mime: text("mime").notNull(),
    width: integer("width"),
    height: integer("height"),
    size: integer("size").notNull(),
    bytes: blob("bytes", { mode: "buffer" }).notNull(),
    /** Let through on its own: a harmless text can come with another kind of picture. */
    shown: integer("shown").notNull().default(0),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("issue_pictures_issue_idx").on(t.issueId)],
);

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_hue INTEGER NOT NULL,
  bio TEXT,
  created_at INTEGER NOT NULL,
  avatar_media_id TEXT,
  suspended_until INTEGER,
  email_confirmed_at INTEGER,
  paused_at INTEGER,
  passkey_offered_at INTEGER,
  device_key TEXT,
  older INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets(user_id);
CREATE TABLE IF NOT EXISTS sign_in_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  tries INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sign_in_codes_user_idx ON sign_in_codes(user_id);
CREATE INDEX IF NOT EXISTS sign_in_codes_expires_idx ON sign_in_codes(expires_at);
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS passkeys_user_idx ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge TEXT PRIMARY KEY,
  why TEXT NOT NULL,
  user_id TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS passkey_challenges_expires_idx ON passkey_challenges(expires_at);
CREATE TABLE IF NOT EXISTS sent_mails (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT NOT NULL,
  unsure INTEGER NOT NULL,
  device TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sent_mails_at_idx ON sent_mails(at);
CREATE TABLE IF NOT EXISTS kept_notes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  device TEXT,
  lang TEXT,
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE UNIQUE INDEX IF NOT EXISTS identities_user_idx ON identities(user_id, provider);
CREATE TABLE IF NOT EXISTS pending_sign_ins (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  next TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pending_sign_ins_expires_idx ON pending_sign_ins(expires_at);
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  size INTEGER NOT NULL,
  bytes BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  severity INTEGER NOT NULL DEFAULT 0,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  place TEXT,
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  conditions TEXT,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  nws_report TEXT,
  nws_confirmed_at INTEGER,
  mping_id TEXT
);
CREATE INDEX IF NOT EXISTS posts_created_idx ON posts(created_at);
CREATE INDEX IF NOT EXISTS posts_geo_idx ON posts(lat, lon);
CREATE INDEX IF NOT EXISTS posts_user_idx ON posts(user_id);
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  expected TEXT,
  place TEXT,
  happened TEXT,
  device TEXT,
  state TEXT NOT NULL DEFAULT 'open',
  fixed_in TEXT,
  shown INTEGER NOT NULL DEFAULT 0,
  key_hash TEXT NOT NULL,
  sent_hash TEXT NOT NULL,
  auto TEXT,
  same INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  changed_at INTEGER NOT NULL,
  public_at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  told_at INTEGER,
  done_at INTEGER,
  refused_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS issues_key_idx ON issues(key_hash);
CREATE INDEX IF NOT EXISTS issues_shown_idx ON issues(shown, created_at);
CREATE INDEX IF NOT EXISTS issues_created_idx ON issues(created_at);
CREATE TABLE IF NOT EXISTS issue_answers (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  ours INTEGER NOT NULL,
  body TEXT NOT NULL,
  shown INTEGER NOT NULL DEFAULT 0,
  seen INTEGER NOT NULL DEFAULT 0,
  told_at INTEGER,
  auto TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS issue_answers_issue_idx ON issue_answers(issue_id, created_at);
CREATE TABLE IF NOT EXISTS issue_pictures (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  size INTEGER NOT NULL,
  bytes BLOB NOT NULL,
  shown INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS issue_pictures_issue_idx ON issue_pictures(issue_id);
CREATE TABLE IF NOT EXISTS verifications (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS comments_post_idx ON comments(post_id, created_at);
CREATE INDEX IF NOT EXISTS comments_user_idx ON comments(user_id, created_at);
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS blocks_blocked_idx ON blocks(blocked_id);
CREATE TABLE IF NOT EXISTS flags (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS flags_once_idx ON flags(reporter_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS flags_target_idx ON flags(target_type, target_id, status);
CREATE INDEX IF NOT EXISTS flags_status_idx ON flags(status, created_at);
CREATE TABLE IF NOT EXISTS automod_holds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  found TEXT,
  print TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS automod_holds_once_idx ON automod_holds(target_type, target_id, reason);
CREATE INDEX IF NOT EXISTS automod_holds_status_idx ON automod_holds(status, created_at);
CREATE INDEX IF NOT EXISTS automod_holds_print_idx ON automod_holds(print, status);
CREATE INDEX IF NOT EXISTS automod_holds_user_idx ON automod_holds(user_id);
CREATE TABLE IF NOT EXISTS report_checks (
  post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  level TEXT NOT NULL,
  reasons TEXT NOT NULL,
  checked_at INTEGER NOT NULL,
  mping TEXT
);
CREATE TABLE IF NOT EXISTS spotter_warnings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  number INTEGER NOT NULL,
  kind TEXT NOT NULL,
  polygon TEXT NOT NULL,
  west REAL NOT NULL,
  south REAL NOT NULL,
  east REAL NOT NULL,
  north REAL NOT NULL,
  issued_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  cancelled_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 0,
  storm TEXT,
  motion TEXT,
  basis TEXT NOT NULL,
  hail REAL NOT NULL DEFAULT 0,
  wind INTEGER NOT NULL DEFAULT 0,
  tornado_possible INTEGER NOT NULL DEFAULT 0,
  threat TEXT NOT NULL DEFAULT 'base',
  notes TEXT,
  place TEXT,
  locations TEXT
);
CREATE INDEX IF NOT EXISTS spotter_warnings_expires_idx ON spotter_warnings(expires_at);
CREATE INDEX IF NOT EXISTS spotter_warnings_user_idx ON spotter_warnings(user_id, issued_at);
CREATE UNIQUE INDEX IF NOT EXISTS spotter_warnings_number_idx ON spotter_warnings(year, number);
CREATE TABLE IF NOT EXISTS chaser_positions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  heading REAL,
  speed_kmh REAL,
  accuracy_m REAL,
  updated_at INTEGER NOT NULL,
  stream TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chaser_positions_updated_idx ON chaser_positions(updated_at);
CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  granted_by TEXT,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, role)
);
CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS push_registrations (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  squares TEXT NOT NULL,
  kinds INTEGER NOT NULL,
  level INTEGER NOT NULL,
  seen_day INTEGER NOT NULL
);
`;

export const schema = { users, sessions, passwordResets, signInCodes, sentMails, keptNotes, passkeys, passkeyChallenges, identities, pendingSignIns, media, posts, verifications, comments, blocks, flags, automodHolds, reportChecks, spotterWarnings, chaserPositions, userSettings, userRoles, pushRegistrations, issues, issueAnswers, issuePictures };

/**
 * Columns added after a table first shipped. CREATE TABLE IF NOT EXISTS
 * won't touch an existing table, so these are added when missing.
 */
export const COLUMN_MIGRATIONS: readonly { table: string; column: string; sql: string }[] = [
  { table: "users", column: "avatar_media_id", sql: "ALTER TABLE users ADD COLUMN avatar_media_id TEXT" },
  { table: "users", column: "suspended_until", sql: "ALTER TABLE users ADD COLUMN suspended_until INTEGER" },
  { table: "users", column: "email_confirmed_at", sql: "ALTER TABLE users ADD COLUMN email_confirmed_at INTEGER" },
  { table: "users", column: "paused_at", sql: "ALTER TABLE users ADD COLUMN paused_at INTEGER" },
  { table: "users", column: "passkey_offered_at", sql: "ALTER TABLE users ADD COLUMN passkey_offered_at INTEGER" },
  { table: "users", column: "device_key", sql: "ALTER TABLE users ADD COLUMN device_key TEXT" },
  // Only accounts that are there when the column comes get the 1.
  { table: "users", column: "older", sql: "ALTER TABLE users ADD COLUMN older INTEGER NOT NULL DEFAULT 1" },
  { table: "kept_notes", column: "device", sql: "ALTER TABLE kept_notes ADD COLUMN device TEXT" },
  { table: "kept_notes", column: "lang", sql: "ALTER TABLE kept_notes ADD COLUMN lang TEXT" },
  { table: "posts", column: "hidden", sql: "ALTER TABLE posts ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0" },
  { table: "comments", column: "hidden", sql: "ALTER TABLE comments ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0" },
  { table: "posts", column: "nws_report", sql: "ALTER TABLE posts ADD COLUMN nws_report TEXT" },
  { table: "posts", column: "nws_confirmed_at", sql: "ALTER TABLE posts ADD COLUMN nws_confirmed_at INTEGER" },
  { table: "posts", column: "mping_id", sql: "ALTER TABLE posts ADD COLUMN mping_id TEXT" },
  { table: "chaser_positions", column: "stream", sql: "ALTER TABLE chaser_positions ADD COLUMN stream TEXT" },
];
