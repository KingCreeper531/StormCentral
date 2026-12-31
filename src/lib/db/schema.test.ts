import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterAll, describe, expect, it } from "vitest";
import { automodHolds, blocks, chaserPositions, comments, flags, identities, issueAnswers, issuePictures, issues, keptNotes, media, passkeyChallenges, passkeys, passwordResets, pendingSignIns, posts, pushRegistrations, reportChecks, SCHEMA_SQL, schema, sentMails, sessions, signInCodes, spotterWarnings, users, userSettings, verifications } from "./schema";

const dir = mkdtempSync(path.join(tmpdir(), "sc-db-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("schema drift", () => {
  it("lets Drizzle read/write every table created from SCHEMA_SQL", async () => {
    const client = createClient({ url: `file:${path.join(dir, "t.db")}` });
    await client.executeMultiple(SCHEMA_SQL);
    await client.executeMultiple(SCHEMA_SQL); // idempotent
    const db = drizzle(client, { schema });
    const now = Date.now();

    await db.insert(users).values({ id: "u1", username: "Alice", email: "a@x.io", passwordHash: "h", displayName: "Alice", avatarHue: 200, createdAt: now });
    await expect(
      db.insert(users).values({ id: "u2", username: "alice", email: "b@x.io", passwordHash: "h", displayName: "A2", avatarHue: 1, createdAt: now }),
    ).rejects.toThrow(); // usernames are case-insensitively unique

    await db.insert(sessions).values({ id: "s1", userId: "u1", expiresAt: now + 1000, createdAt: now });
    await db.insert(userSettings).values({ userId: "u1", data: "{}", changedAt: now, updatedAt: now });
    await db.insert(userSettings).values({ userId: "u1", data: '{"v":1}', changedAt: now + 1, updatedAt: now + 1 }).onConflictDoUpdate({ target: userSettings.userId, set: { data: '{"v":1}', changedAt: now + 1, updatedAt: now + 1 } });
    expect((await db.select().from(userSettings)).map((r) => r.data)).toEqual(['{"v":1}']);
    await db.insert(passwordResets).values({ id: "r1", userId: "u1", expiresAt: now + 1000, createdAt: now });
    const google = { provider: "google", subject: "117", email: "a@x.io", createdAt: now, usedAt: now };
    await db.insert(identities).values({ ...google, userId: "u1" });
    await expect(db.insert(identities).values({ ...google, userId: "u9" })).rejects.toThrow(); // one person opens one account
    await expect(db.insert(identities).values({ ...google, subject: "118", userId: "u1" })).rejects.toThrow(); // one of each provider's
    await db.insert(pendingSignIns).values({ id: "x", provider: "google", subject: "119", email: "b@x.io", next: "/", expiresAt: now });
    for (const [id, userId] of [["c1", "u1"], ["c2", "u1"], ["c3", null]] as const) await db.insert(signInCodes).values({ id, userId, codeHash: "", tries: 0, expiresAt: now });
    await db.insert(passkeys).values({ id: "k1", userId: "u1", publicKey: Buffer.from([9]), counter: 0, transports: "[]", name: "Safari, iPhone", createdAt: now, usedAt: now });
    expect(Buffer.from((await db.select().from(passkeys))[0]!.publicKey)).toEqual(Buffer.from([9]));
    await db.insert(passkeyChallenges).values({ challenge: "c", why: "in", expiresAt: now });
    await db.insert(sentMails).values({ id: "s1", kind: "reset", userId: "gone", unsure: 0, at: now });
    await db.insert(keptNotes).values({ userId: "u1", kind: "google", at: now });
    await db.insert(media).values({ id: "m1", userId: "u1", mime: "image/webp", width: 10, height: 10, size: 3, bytes: Buffer.from([1, 2, 3]), createdAt: now });
    await db.insert(posts).values({ id: "p1", userId: "u1", body: "Hail!", category: "hail", severity: 2, lat: 35.2, lon: -97.4, mediaId: "m1", createdAt: now });
    await db.insert(verifications).values({ postId: "p1", userId: "u1", createdAt: now });
    await db.insert(comments).values({ id: "c1", postId: "p1", userId: "u1", body: "Confirmed", createdAt: now });
    await db.insert(users).values({ id: "u3", username: "Bob", email: "c@x.io", passwordHash: "h", displayName: "Bob", avatarHue: 3, createdAt: now, suspendedUntil: now + 1000 });
    const issue = { kind: "bug", title: "T", body: "B", sentHash: "s", createdAt: now, changedAt: now, publicAt: now };
    await db.insert(issues).values({ ...issue, id: "i1", keyHash: "k" });
    await expect(db.insert(issues).values({ ...issue, id: "i2", keyHash: "k" })).rejects.toThrow(); // one report for each secret link
    await db.insert(issueAnswers).values({ id: "a1", issueId: "i1", ours: 1, body: "A", createdAt: now });
    await db.insert(issuePictures).values({ id: "ip1", issueId: "i1", mime: "image/webp", size: 3, bytes: Buffer.from([1, 2, 3]), createdAt: now });
    expect((await db.select().from(issues))[0]).toMatchObject({ state: "open", shown: 0, same: 0, refusedAt: null });
    await db.insert(blocks).values({ blockerId: "u1", blockedId: "u3", createdAt: now });
    await db.insert(flags).values({ id: "f1", reporterId: "u3", targetType: "post", targetId: "p1", reason: "spam", createdAt: now });
    await expect(db.insert(flags).values({ id: "f2", reporterId: "u3", targetType: "post", targetId: "p1", reason: "hate", createdAt: now })).rejects.toThrow(); // one flag per person per target
    await db.insert(automodHolds).values({ id: "h1", userId: "u1", targetType: "post", targetId: "p1", reason: "spam", found: "dm me", print: "dm me", createdAt: now });
    await expect(db.insert(automodHolds).values({ id: "h2", userId: "u1", targetType: "post", targetId: "p1", reason: "spam", print: "x", createdAt: now })).rejects.toThrow(); // one per thing and reason
    expect((await db.select().from(automodHolds))[0]).toMatchObject({ status: "open", resolvedAt: null });
    await db.insert(reportChecks).values({ postId: "p1", level: "fits", reasons: "[]", checkedAt: now });
    await expect(db.insert(reportChecks).values({ postId: "p1", level: "misfit", reasons: "[]", checkedAt: now })).rejects.toThrow(); // one result per report

    const ring = JSON.stringify([[-97.5, 35.1], [-97.2, 35.1], [-97.2, 35.4], [-97.5, 35.1]]);
    const warning = { userId: "u1", year: 2026, kind: "TOR", polygon: ring, west: -97.5, south: 35.1, east: -97.2, north: 35.4, issuedAt: now, updatedAt: now, expiresAt: now + 1_800_000, basis: "radar" };
    await db.insert(spotterWarnings).values({ id: "w1", number: 1, ...warning });
    await expect(db.insert(spotterWarnings).values({ id: "w2", number: 1, ...warning })).rejects.toThrow(); // numbers are unique per year
    const [w] = await db.select().from(spotterWarnings).where(eq(spotterWarnings.id, "w1"));
    expect(w?.revision).toBe(0);
    expect(w?.threat).toBe("base");
    expect(w?.cancelledAt).toBeNull();

    await db.insert(chaserPositions).values({ userId: "u1", lat: 35.2, lon: -97.4, heading: null, updatedAt: now, expiresAt: now + 3_600_000 });
    await expect(db.insert(chaserPositions).values({ userId: "u1", lat: 35, lon: -97, updatedAt: now, expiresAt: now })).rejects.toThrow(); // one position per person
    const registration = { endpoint: "https://fcm.googleapis.com/fcm/send/1", p256dh: "p", auth: "a", squares: '["135:-325"]', kinds: 511, level: 1, seenDay: 20_810 };
    await db.insert(pushRegistrations).values({ id: "r1", ...registration });
    await expect(db.insert(pushRegistrations).values({ id: "r2", ...registration })).rejects.toThrow(); // one per phone
    expect(await db.select().from(pushRegistrations)).toEqual([{ id: "r1", ...registration }]);

    const [c] = await db.select().from(chaserPositions).where(eq(chaserPositions.userId, "u1"));
    expect(c?.heading).toBeNull();
    expect(c?.speedKmh).toBeNull();

    const [m] = await db.select().from(media).where(eq(media.id, "m1"));
    expect(Buffer.from(m!.bytes)).toEqual(Buffer.from([1, 2, 3]));
    const [v] = await db.select().from(verifications).where(and(eq(verifications.postId, "p1"), eq(verifications.userId, "u1")));
    expect(v).toBeDefined();
    const [u] = await db.select().from(users).where(eq(users.username, "ALICE"));
    expect(u?.id).toBe("u1");
    expect(u?.suspendedUntil).toBeNull();
    const [p] = await db.select().from(posts).where(eq(posts.id, "p1"));
    expect(p?.hidden).toBe(0); // defaults to visible
    const [f] = await db.select().from(flags).where(eq(flags.id, "f1"));
    expect(f?.status).toBe("open");
    expect(await db.select().from(blocks)).toHaveLength(1);
    client.close();
  });

  it("finds one person's latest reports and comments without reading everybody's", async () => {
    const client = createClient({ url: `file:${path.join(dir, "plan.db")}` });
    await client.executeMultiple(SCHEMA_SQL);
    // What the auto mod asks before every report and comment.
    for (const table of ["posts", "comments"]) {
      const { rows } = await client.execute(`EXPLAIN QUERY PLAN SELECT body FROM ${table} WHERE user_id = 'u1' AND created_at > 1 ORDER BY created_at DESC LIMIT 60`);
      expect(rows.map((r) => String(r.detail)).join(" "), table).toContain(`USING INDEX ${table}_user_idx`);
    }
    client.close();
  });
});
