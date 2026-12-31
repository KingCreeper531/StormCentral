import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";
import type { IssueDto, IssueQueueDto, IssuesDto, MyIssueDto } from "@/lib/issues";

const dir = mkdtempSync(path.join(tmpdir(), "sc-issues-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
const later = vi.hoisted(() => ({ work: [] as Promise<unknown>[] }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string; html: string }[], broken: false }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (w: () => Promise<unknown>) => void later.work.push(w()) }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/server/mailer")>()), mailConfigured: () => true, sendMail: async (m: (typeof mails.sent)[number]) => {
  if (mails.broken) throw new Error("no mailbox");
  mails.sent.push(m);
} }));

type Ctx = { params: Promise<{ id: string }> };
let list: typeof import("./route");
let one: { GET: (r: Request, c: Ctx) => Promise<Response> };
let same: { POST: (r: Request, c: Ctx) => Promise<Response> };
let picture: { GET: (r: Request, c: Ctx) => Promise<Response> };
let mine: typeof import("./mine/route");
let mod: typeof import("../moderation/issues/route");
let repo: typeof import("@/lib/server/issues-repo");

const SITE = "https://www.stormcentralwx.com";
const MODERATOR = { id: "m", username: "mo", moderator: true, suspendedUntil: null } as unknown as SessionUser;
const person = vi.fn();
let keys = 0;
let ip = 0;
const newKey = () => `${String(++keys).padStart(8, "0")}${"k".repeat(35)}`;

beforeAll(async () => {
  list = await import("./route");
  one = await import("./[id]/route");
  same = await import("./[id]/same/route");
  picture = await import("./pictures/[id]/route");
  mine = await import("./mine/route");
  mod = await import("../moderation/issues/route");
  repo = await import("@/lib/server/issues-repo");
  const { getDb } = await import("@/lib/db/client");
  const { users } = await import("@/lib/db/schema");
  await (await getDb()).insert(users).values([
    { id: "m", username: "Mo", email: "mo@example.com", passwordHash: "h", displayName: "Mo", avatarHue: 1, createdAt: 1, emailConfirmedAt: 1 },
    { id: "s", username: "stopped", email: "stopped@example.com", passwordHash: "h", displayName: "S", avatarHue: 1, createdAt: 1, emailConfirmedAt: 1, suspendedUntil: 9e15 },
    { id: "p", username: "paused", email: "paused@example.com", passwordHash: "h", displayName: "P", avatarHue: 1, createdAt: 1, emailConfirmedAt: 1, pausedAt: 1 },
    { id: "n", username: "unsure", email: "unsure@example.com", passwordHash: "h", displayName: "N", avatarHue: 1, createdAt: 1 },
  ]);
});
beforeEach(() => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "0xpublic");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "0xsecret");
  vi.stubEnv("MODERATORS", "mo,unsure,stopped,paused");
  vi.stubEnv("PUBLIC_SITE_URL", "https://app.example.com");
  person.mockReset().mockImplementation(async () => Response.json({ success: true, hostname: "www.stormcentralwx.com", action: "report" }));
  vi.stubGlobal("fetch", person);
  session.user = null;
  mails.sent.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const ctx = (id: string): Ctx => ({ params: Promise.resolve({ id }) });
function send(fields: Record<string, string>, { pictures = [] as Uint8Array[], origin = SITE, from = `10.0.${++ip >> 8}.${ip & 255}`, token = "t" } = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ kind: "bug", body: "The radar goes black when I turn my phone.", key: newKey(), ...fields })) f.set(k, v);
  for (const p of pictures) f.append("picture", new File([p as BlobPart], "a.jpg"));
  return list.POST(new Request("https://app.example.com/api/issues", { method: "POST", body: f, headers: { origin, "x-forwarded-for": from, "x-person": token } }));
}
const asMine = async (body: unknown, origin = SITE) => mine.POST(new Request("https://app.example.com/api/issues/mine", { method: "POST", body: JSON.stringify(body), headers: { origin, "x-forwarded-for": `10.9.0.${++ip & 255}` } }));
const act = (body: unknown, origin = "https://app.example.com") => mod.POST(new Request("https://app.example.com/api/moderation/issues", { method: "POST", body: JSON.stringify(body), headers: { origin, host: "app.example.com" } }));
const moderate = async (body: unknown) => {
  session.user = MODERATOR;
  const r = await act(body);
  session.user = null;
  return r.status;
};
const wholeQueue = async () => {
  session.user = MODERATOR;
  const r = (await (await mod.GET()).json()) as IssueQueueDto;
  session.user = null;
  return r;
};
/** The new answers a moderator has before them. */
const onScreen = (q: IssueQueueDto, id: string) => q.issues.find((i) => i.id === id)!.replies.filter((r) => r.unseen).map((r) => r.id);
const queue = async () => (await wholeQueue()).issues;
/** Many reports, straight into the database. */
const flood = async (n: number, kind: string, more: object = {}) => {
  const { getDb } = await import("@/lib/db/client");
  const { issues } = await import("@/lib/db/schema");
  const ids = Array.from({ length: n }, (_, i) => `f${kind[0]}${String(++keys + i).padStart(10, "a")}`.slice(0, 12));
  keys += n;
  const at = Date.now();
  for (let i = 0; i < n; i += 500) await (await getDb()).insert(issues).values(ids.slice(i, i + 500).map((id) => ({ id, kind, title: "Flood", body: "Flood", keyHash: id, sentHash: id, createdAt: at, changedAt: at, publicAt: at, ...more })));
  return async () => {
    const { like } = await import("drizzle-orm");
    await (await getDb()).delete(issues).where(like(issues.title, "Flood"));
  };
};
const publicList = async () => ((await (await list.GET()).json()) as IssuesDto).issues;
const make = async (fields: Record<string, string> = {}, o = {}) => {
  const key = fields.key ?? newKey();
  const r = await send({ ...fields, key }, o);
  expect(r.status).toBe(201);
  return { id: ((await r.json()) as { id: string }).id, key };
};
/** A small JPEG with a place in its EXIF data. */
let JPEG: Uint8Array;
beforeAll(async () => {
  const { default: sharp } = await import("sharp");
  const base = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#08f" } }).jpeg().toBuffer();
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 24]), Buffer.from("Exif\0\0GPS:35.2,-97.4xx")]);
  JPEG = new Uint8Array(Buffer.concat([base.subarray(0, 2), exif, base.subarray(2)]));
});

describe("sending a report", () => {
  it("is hidden from everybody until a moderator let it through", async () => {
    const { id, key } = await make({ expected: "It should stay" });
    expect((await publicList()).some((i) => i.id === id)).toBe(false);
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(404);
    const own = (await (await asMine({ action: "read", id, key })).json()) as MyIssueDto;
    expect(own).toMatchObject({ body: "The radar goes black when I turn my phone.", expected: "It should stay", shown: false, private: false });
    expect(await moderate({ action: "show", id, title: "Radar goes black when the phone is turned" })).toBe(200);
    expect(await publicList()).toContainEqual(expect.objectContaining({ id, title: "Radar goes black when the phone is turned", state: "open" }));
    expect(await moderate({ action: "hide", id })).toBe(200);
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(404);
  });

  it("gives nothing away of the secret, the auto mod or who else has it", async () => {
    const { id, key } = await make();
    await moderate({ action: "show", id, title: "Shown" });
    const said = JSON.stringify([await (await one.GET(new Request("https://x"), ctx(id))).json(), await publicList()]);
    expect(said).not.toContain(key);
    expect(said).not.toMatch(/keyHash|key_hash|auto|same|refused/);
  });

  it("takes only our own website's page, a person, and what fits", async () => {
    for (const origin of ["https://evil.example", "https://www.stormcentralwx.com.evil.example", "http://www.stormcentralwx.com", "null", "https://app.example.com"]) expect((await send({}, { origin })).status).toBe(403);
    expect(person).not.toHaveBeenCalled();
    expect((await send({ body: "short" })).status).toBe(400);
    expect((await send({ kind: "other" })).status).toBe(400);
    expect((await send({ body: "x".repeat(4001) })).status).toBe(400);
    expect((await send({ key: "short" })).status).toBe(400);
    person.mockImplementation(async () => Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }));
    expect((await send({})).status).toBe(400);
    // Solved elsewhere with our public key.
    person.mockImplementation(async () => Response.json({ success: true, hostname: "evil.example", action: "report" }));
    expect((await send({})).status).toBe(400);
    person.mockImplementation(async () => Response.json({ success: true, hostname: "www.stormcentralwx.com", action: "login" }));
    expect((await send({})).status).toBe(400);
    person.mockImplementation(async () => Promise.reject(new Error("away")));
    expect((await send({})).status).toBe(503);
  });

  it("is off while nobody is named who could read it, and the health address says why", async () => {
    const { reportsState } = await import("@/lib/server/turnstile");
    expect(reportsState()).toBe("open");
    vi.stubEnv("MODERATORS", " , ");
    expect(reportsState()).toBe("nobody");
    expect((await send({})).status).toBe(503);
    expect(await (await list.GET()).json()).toMatchObject({ open: false, siteKey: null });
  });

  it("is off, and what is public stays readable", async () => {
    const { id } = await make();
    await moderate({ action: "show", id, title: "Shown" });
    vi.stubEnv("MODERATORS", "");
    expect((await send({})).status).toBe(503);
    expect(await (await list.GET()).json()).toMatchObject({ open: false, siteKey: null });
    expect((await publicList()).some((i) => i.id === id)).toBe(true);
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(200);
  });

  it("has a check of its own without Turnstile's keys: puzzles for this one report", async () => {
    const { printOf } = await import("@/lib/server/own-check");
    const solve = (key: string) => {
      const print = printOf(key);
      const found = Array.from({ length: 8 }, (_, p) => {
        for (let n = 0; ; n++) if (createHash("sha256").update(`${print}:${p}:${n}`).digest().readUInt16BE(0) === 0) return n;
      });
      return [print, ...found].join(".");
    };
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await (await list.GET()).json()).toMatchObject({ open: true, siteKey: null });
    const [key, other] = [newKey(), newKey()];
    const token = solve(key);
    for (const bad of ["", "t", token.slice(0, -2), `${token}.1`, token.replace(/\.\d+$/, ".1"), printOf(other) + token.slice(32), token.toUpperCase().replace(/\./, "..")]) expect((await send({ key }, { token: bad })).status).toBe(400);
    // Somebody else's work, or the same for a second report, isn't worth anything.
    expect((await send({ key: other }, { token })).status).toBe(400);
    const first = await send({ key }, { token });
    expect(first.status).toBe(201);
    // The answer got lost: the same report again is the same one, without new work.
    const again = await send({ key }, { token });
    expect([again.status, (await again.json()).id]).toEqual([200, (await first.json()).id]);
    expect(person).not.toHaveBeenCalled();
  });

  it("takes three links, and any number about a warning", async () => {
    const links = (n: number) => `Look here: ${Array.from({ length: n }, (_, i) => `https://example.com/${i}`).join(" ")}`;
    expect((await send({ body: links(3) })).status).toBe(201);
    expect((await send({ body: links(4) })).status).toBe(400);
    expect((await send({ body: links(2), expected: "www.example.com and HTTP://example.org" })).status).toBe(400);
    expect((await send({ kind: "warning", body: links(4) })).status).toBe(201);
  });

  it("asks who sends before it reads anything, and lets the website send the answer to that", async () => {
    const read = vi.fn();
    const unread = (token?: string) => {
      const req = new Request("https://app.example.com/api/issues", { method: "POST", body: "x", headers: { origin: SITE, "x-forwarded-for": `10.7.0.${++ip & 255}`, ...(token && { "x-person": token }) } });
      Object.defineProperty(req, "body", { get: read });
      return list.POST(req);
    };
    expect((await unread()).status).toBe(400);
    expect((await unread("t".repeat(3000))).status).toBe(400);
    expect(person).not.toHaveBeenCalled();
    person.mockImplementation(async () => Response.json({ success: false, "error-codes": ["invalid-input-response"] }));
    expect((await unread("made-up")).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
    expect(list.OPTIONS().headers.get("access-control-allow-headers")!.toLowerCase()).toContain("x-person");
  });

  it("reads four at a time, one of a connection, and tells the rest to come back", async () => {
    /** One that begins to arrive and stops. */
    const stuck = (from: string) => {
      let end!: () => void;
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (end = () => c.close()) });
      const res = list.POST(new Request("https://app.example.com/api/issues", { method: "POST", body, duplex: "half", headers: { origin: SITE, "x-forwarded-for": from, "x-person": "t", "content-type": "multipart/form-data; boundary=x" } } as RequestInit));
      return { res, end: () => end() };
    };
    const slow = [stuck("10.8.0.1")];
    await vi.waitFor(() => expect(person).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 20));
    expect((await send({}, { from: "10.8.0.1" })).status).toBe(503);
    expect((await send({}, { from: "10.8.0.9" })).status).toBe(201);
    for (let n = 2; n <= 4; n++) slow.push(stuck(`10.8.0.${n}`));
    await new Promise((r) => setTimeout(r, 50));
    const asked = person.mock.calls.length;
    const busy = await send({}, { from: "10.8.0.5" });
    expect([busy.status, busy.headers.get("retry-after"), busy.headers.get("access-control-allow-origin")]).toEqual([503, "10", SITE]);
    expect(person).toHaveBeenCalledTimes(asked); // Turnstile's answer is good once: it isn't used up
    for (const s of slow) s.end();
    for (const s of slow) expect((await s.res).status).toBe(400);
    expect((await send({}, { from: "10.8.0.5" })).status).toBe(201);
  });

  it("makes one report of the same one sent twice, also at the same moment", async () => {
    const key = newKey();
    const all = await Promise.all([send({ key }), send({ key }), send({ key })]);
    const ids = new Set(await Promise.all(all.map(async (r) => ((await r.json()) as { id: string }).id)));
    expect(ids.size).toBe(1);
    expect((await queue()).filter((i) => ids.has(i.id))).toHaveLength(1);
  });

  it("doesn't take another report for the one sent before with its key", async () => {
    const key = newKey();
    const { id } = await make({ key, kind: "warning", body: "We are trapped in the attic and no warning came" });
    const same = await send({ key, kind: "warning", body: "We are trapped in the attic and no warning came" });
    expect(same.status).toBe(200);
    const said = (await same.json()) as { id: string; danger?: boolean };
    const first = await send({ kind: "warning", body: "We are trapped in the attic and no warning came" });
    // Whoever didn't get the first answer hears the same.
    expect(said).toEqual({ id, danger: ((await first.json()) as { danger?: boolean }).danger });
    expect(said.danger).toBe(true);
    for (const [fields, o] of [[{ expected: "A siren" }, {}], [{ place: "Moore" }, {}], [{ device: "Android 16" }, {}], [{}, { pictures: [JPEG] }]] as const) {
      const r = await send({ key, kind: "warning", body: "We are trapped in the attic and no warning came", ...fields }, o as { pictures?: Uint8Array[] });
      expect([r.status, ((await r.json()) as { other?: string }).other]).toEqual([409, id]);
    }
    expect((await queue()).find((i) => i.id === id)).toMatchObject({ body: "We are trapped in the attic and no warning came", place: null, pictures: [] });
  });

  it("stops one connection after a few in a day, whatever half of its IPv6 address it takes", async () => {
    const from = (n: number) => `2001:db8:1:200:${n}::1`;
    for (let n = 0; n < 5; n++) expect((await send({}, { from: from(n) })).status).toBe(201);
    expect((await send({}, { from: from(9) })).status).toBe(429);
  });

  it("keeps place and time only of a warning, and the device only when it was sent", async () => {
    const bug = await make({ place: "Home", happened: "Now" });
    expect(await (await asMine({ action: "read", ...bug })).json()).toMatchObject({ place: null, happened: null, device: null });
    const w = await make({ kind: "warning", place: "Moore, Oklahoma", happened: "5:40 PM", device: "Android 16" });
    expect(await (await asMine({ action: "read", ...w })).json()).toMatchObject({ place: "Moore, Oklahoma", happened: "5:40 PM", device: "Android 16", private: true });
  });

  it("takes out characters that turn the reading direction around", async () => {
    const { id } = await make({ body: "Look at \u202Egnp.exe\u202C here \u0000now, please" });
    expect((await queue()).find((i) => i.id === id)!.body).toBe("Look at gnp.exe here now, please");
  });
});

describe("what is never public", () => {
  it.each(["warning", "security"])("a %s report, whatever a moderator presses", async (kind) => {
    const { id } = await make({ kind, body: "Something only you should read about." }, { pictures: [JPEG] });
    const q = (await queue()).find((i) => i.id === id)!;
    expect(q.private).toBe(true);
    expect(await moderate({ action: "show", id, title: "Shown to all" })).toBe(404);
    await moderate({ action: "part", what: "picture", part: q.pictures[0]!.id, do: "show" });
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(404);
    expect((await picture.GET(new Request("https://x"), ctx(q.pictures[0]!.id))).status).toBe(404);
    expect((await publicList()).some((i) => i.id === id)).toBe(false);
  });
  it("one that turns out to be about a hole, from then on", async () => {
    const { id } = await make();
    await moderate({ action: "show", id, title: "Shown" });
    expect(await moderate({ action: "private", id, kind: "security" })).toBe(200);
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(404);
    expect(await moderate({ action: "show", id, title: "Again" })).toBe(404);
    expect(await moderate({ action: "private", id, kind: "bug" })).toBe(400);
  });
});

describe("the secret link", () => {
  it("answers, hidden until let through, and deletes everything", async () => {
    const { id, key } = await make({}, { pictures: [JPEG] });
    await moderate({ action: "show", id, title: "Shown" });
    expect((await asMine({ action: "answer", id, key, body: "Only with the satellite map" })).status).toBe(200);
    const get = async () => (await (await one.GET(new Request("https://x"), ctx(id))).json()) as IssueDto;
    expect((await get()).replies).toEqual([]);
    const part = (await queue()).find((i) => i.id === id)!.replies[0]!.id;
    await moderate({ action: "part", what: "answer", part, do: "show" });
    await moderate({ action: "answer", id, body: "Found it." });
    expect((await get()).replies.map((r) => [r.ours, r.body])).toEqual([[false, "Only with the satellite map"], [true, "Found it."]]);
    expect((await asMine({ action: "delete", id, key })).status).toBe(200);
    expect((await asMine({ action: "read", id, key })).status).toBe(404);
    expect((await one.GET(new Request("https://x"), ctx(id))).status).toBe(404);
  });
  it("opens nothing with another key, or from another site", async () => {
    const [a, b] = [await make(), await make()];
    for (const action of ["read", "delete"]) expect((await asMine({ action, id: a.id, key: b.key })).status).toBe(404);
    expect((await asMine({ action: "answer", id: a.id, key: b.key, body: "hello" })).status).toBe(404);
    expect((await asMine({ action: "read", ...a }, "https://evil.example")).status).toBe(403);
  });
  it("says that a report was refused, and still deletes it", async () => {
    const a = await make({}, { pictures: [JPEG] });
    await moderate({ action: "refuse", id: a.id });
    expect(await (await asMine({ action: "read", ...a })).json()).toMatchObject({ refused: true, shown: false });
    expect((await asMine({ action: "answer", ...a, body: "But why?" })).status).toBe(409);
    expect((await asMine({ action: "delete", ...a })).status).toBe(200);
    expect((await queue()).some((i) => i.id === a.id)).toBe(false);
    expect((await asMine({ action: "delete", ...a })).status).toBe(404);
  });
});

describe("pictures", () => {
  it("lose their place data, and are shown one by one", async () => {
    expect(Buffer.from(JPEG).toString("latin1")).toContain("GPS");
    const { id } = await make({}, { pictures: [JPEG] });
    const pic = (await queue()).find((i) => i.id === id)!.pictures[0]!;
    await moderate({ action: "show", id, title: "Shown" });
    const get = () => picture.GET(new Request("https://x"), ctx(pic.id));
    expect((await get()).status).toBe(404);
    session.user = MODERATOR;
    const seen = await get();
    expect(seen.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await seen.arrayBuffer()).toString("latin1")).not.toContain("GPS");
    session.user = null;
    await moderate({ action: "part", what: "picture", part: pic.id, do: "show" });
    const open = await get();
    expect([open.status, open.headers.get("content-type"), open.headers.get("x-content-type-options")]).toEqual([200, "image/webp", "nosniff"]);
    await moderate({ action: "hide", id });
    expect((await get()).status).toBe(404);
  });
  it("have to be pictures, and at most three", async () => {
    expect((await send({}, { pictures: [new TextEncoder().encode("<svg onload=alert(1)>")] })).status).toBe(400);
    expect((await send({}, { pictures: [JPEG, JPEG, JPEG, JPEG] })).status).toBe(400);
    // Starts like a picture and isn't one.
    expect((await send({}, { pictures: [new Uint8Array([...JPEG.slice(0, 40), ...new TextEncoder().encode("<script>")])] })).status).toBe(400);
  });
  it("aren't opened when a small file says it holds a huge one", async () => {
    const { default: sharp } = await import("sharp");
    const huge = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#000" } }).png().toBuffer();
    expect(huge.byteLength).toBeLessThan(2_400_000);
    expect((await send({}, { pictures: [new Uint8Array(huge)] })).status).toBe(400);
  });
  it("are drawn smaller when there's too much in them", async () => {
    const { default: sharp } = await import("sharp");
    const { randomBytes } = await import("node:crypto");
    const { redraw } = await import("@/lib/server/issue-picture");
    const noise = await sharp(randomBytes(1600 * 1600 * 3), { raw: { width: 1600, height: 1600, channels: 3 } }).jpeg({ quality: 60 }).toBuffer();
    const p = (await redraw(new Uint8Array(noise)))!;
    expect(p.bytes.byteLength).toBeLessThanOrEqual(1024 * 1024);
    expect(p.width).toBeLessThan(1600);
  });
  it("are kept with their report or not at all, and it can be sent again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { getDb } = await import("@/lib/db/client");
    const { sql } = await import("drizzle-orm");
    const db = await getDb();
    await db.run(sql`CREATE TRIGGER no_room BEFORE INSERT ON issue_pictures BEGIN SELECT RAISE(ABORT, 'no room'); END`);
    const key = newKey();
    const r = await send({ key }, { pictures: [JPEG] });
    expect([r.status, r.headers.get("access-control-allow-origin")]).toEqual([503, SITE]);
    await db.run(sql`DROP TRIGGER no_room`);
    const { id } = await make({ key }, { pictures: [JPEG] });
    expect((await queue()).find((i) => i.id === id)!.pictures).toHaveLength(1);
    vi.restoreAllMocks();
  });
  it("aren't taken any more when all together are too many", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { issuePictures } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const { id } = await make();
    await (await getDb()).insert(issuePictures).values({ id: "big", issueId: id, mime: "image/webp", size: repo.MOST_PICTURE_BYTES, bytes: Buffer.from([1]), createdAt: 1 });
    expect((await send({}, { pictures: [JPEG] })).status).toBe(503);
    expect((await send({})).status).toBe(201);
    // A warning is heard all the same, without them.
    const w = await send({ kind: "warning", body: "No siren and no alarm here" }, { pictures: [JPEG] });
    expect([w.status, await w.json()]).toEqual([201, expect.objectContaining({ without: true })]);
    await (await getDb()).delete(issuePictures).where(eq(issuePictures.id, "big"));
  });
});

describe("telling the moderators by mail", () => {
  const mailed = async () => (await Promise.all(later.work.splice(0)), mails.sent);
  /** As if nobody had been told anything yet today, and nothing were waiting. */
  beforeEach(async () => {
    await mailed();
    mails.sent.length = 0;
    const { getDb } = await import("@/lib/db/client");
    const { issueAnswers, issues, sentMails } = await import("@/lib/db/schema");
    await (await getDb()).delete(sentMails);
    await (await getDb()).update(issues).set({ seen: 1, state: "closed" });
    await (await getDb()).update(issueAnswers).set({ seen: 1 });
  });
  afterEach(() => {
    mails.broken = false;
    vi.useRealTimers();
  });
  const anHourLater = () => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61 * 60_000 });

  it("says that a warning report is there, with nothing of the stranger's, to who can act on it", async () => {
    await make({ kind: "warning", place: "Moore <b>OK</b>", happened: "5:40 PM", body: "No alarm. See https://evil.example/login or mail me@evil.example" });
    const [m, ...more] = await mailed();
    expect(more).toEqual([]); // not to the one without a confirmed address, the suspended or the paused one
    expect(m!.to).toBe("mo@example.com");
    expect(`${m!.subject}${m!.text}${m!.html}`).not.toMatch(/evil|Moore|5:40|No alarm/);
    expect(m!.text.match(/https?:\/\/\S+/g)).toEqual(["https://app.example.com/moderation"]);
  });
  it("tells of a hole too, and of the rest nothing", async () => {
    await make({ kind: "idea", body: "Read the forecast to me" });
    expect(await mailed()).toHaveLength(0);
    await make({ kind: "security", body: "The reset page has a hole in it" });
    const sent = await mailed();
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toContain("reset page");
  });
  it("says once an hour how many are waiting, and leaves the accounts' own mails their share", async () => {
    const { mayMail } = await import("@/lib/server/mail-share");
    const { tellModerators } = await import("@/lib/server/issues-mail");
    for (let n = 0; n < 8; n++) await make({ kind: "warning", body: `A warning was missing here, number ${n}` });
    expect(await mailed()).toHaveLength(1);
    anHourLater();
    expect(await tellModerators()).toBe(1);
    expect(mails.sent[1]!.text).toContain("8 reports about a wrong or missing warning are waiting.");
    // Nothing new: no mail, however long they wait.
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(await tellModerators()).toBe(0);
    expect(await mayMail("password", { id: "m", emailConfirmedAt: 1, older: 0 })).toBe(true);
  });
  it("tells of a writer's new answer to a warning report, which waits for us again", async () => {
    const w = await make({ kind: "warning", body: "No warning came to my phone" });
    expect(await mailed()).toHaveLength(1);
    await moderate({ action: "answer", id: w.id, body: "Which phone is it?" });
    await moderate({ action: "state", id: w.id, state: "closed" });
    expect((await wholeQueue()).counts.warning.waiting).toBe(0);
    anHourLater();
    const r = (await (await asMine({ action: "answer", ...w, body: "It's happening again right now, we are trapped in the attic" })).json()) as MyIssueDto;
    expect(r.danger).toBe(true);
    expect(await mailed()).toHaveLength(2);
    expect(JSON.stringify(mails.sent[1])).not.toContain("attic");
    const q = await wholeQueue();
    expect(q.counts.warning.waiting).toBe(1);
    expect(q.issues[0]).toMatchObject({ id: w.id, waits: true, untouched: false });
    // Not among those that can be refused together.
    expect(await moderate({ action: "refuse-all", ids: [w.id] })).toBe(404);
    expect(await moderate({ action: "seen", id: w.id, read: onScreen(q, w.id) })).toBe(200);
    expect((await wholeQueue()).counts.warning.waiting).toBe(0);
    // One about something else waits as well, without a mail, and no danger is no danger.
    const b = await make();
    await moderate({ action: "show", id: b.id, title: "Shown" });
    const calm = (await (await asMine({ action: "answer", ...b, body: "Only with the satellite map" })).json()) as MyIssueDto;
    expect(calm.danger).toBeUndefined();
    expect((await queue()).find((i) => i.id === b.id)!.waits).toBe(true);
    expect(await mailed()).toHaveLength(2);
  });
  it("catches up when the mailbox didn't answer, without anybody writing again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { issueChores } = await import("@/lib/server/issues-mail");
    mails.broken = true;
    await make({ kind: "warning", body: "The warning came too late" });
    expect(await mailed()).toHaveLength(0);
    mails.broken = false;
    anHourLater();
    await issueChores();
    expect(mails.sent).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe("whose turn it is", () => {
  const waits = async (id: string) => (await queue()).find((i) => i.id === id)?.waits;
  const says = async (r: { id: string; key: string }, body: string) => expect((await asMine({ action: "answer", ...r, body })).status).toBe(200);
  const mailed = async () => (await Promise.all(later.work.splice(0)), mails.sent.length);
  /** A warning report with an answer on the moderator's screen, and one that came after the screen was drawn. */
  const late = async () => {
    const w = await make({ kind: "warning", body: "No warning came to my phone" });
    await moderate({ action: "answer", id: w.id, body: "Which phone?" });
    expect(await waits(w.id)).toBe(false);
    await says(w, "A Pixel");
    const read = onScreen(await wholeQueue(), w.id);
    expect(read).toHaveLength(1);
    await says(w, "It's happening again");
    return { ...w, read };
  };

  it.each([
    ["I've read it", { action: "seen" }],
    ["an answer", { action: "answer", body: "Thank you" }],
    ["the state", { action: "state", state: "closed" }],
    ["hiding", { action: "hide" }],
  ])("an answer that came after the screen was drawn still waits after %s", async (_what, action) => {
    const w = await late();
    expect(await moderate({ ...action, id: w.id, read: w.read })).toBe(200);
    const q = await wholeQueue();
    expect(q.issues.find((i) => i.id === w.id)!.replies.filter((r) => r.unseen).map((r) => r.body)).toEqual(["It's happening again"]);
    expect(await waits(w.id)).toBe(true);
    expect(await moderate({ action: "seen", id: w.id, read: onScreen(q, w.id) })).toBe(200);
    expect(await waits(w.id)).toBe(false);
  });
  it("one answer let through or deleted says nothing about the others, nor about the report", async () => {
    const w = await late();
    await moderate({ action: "part", what: "answer", part: w.read[0], do: "show" });
    expect(onScreen(await wholeQueue(), w.id)).toHaveLength(1);
    const b = await make();
    await says(b, "Only with the satellite map");
    await moderate({ action: "part", what: "answer", part: onScreen(await wholeQueue(), b.id)[0], do: "delete" });
    expect((await queue()).find((i) => i.id === b.id)).toMatchObject({ waits: true, replies: [] });
  });
  it.each(["refuse", "delete"])("a moderator who wants to %s it is told of the answer they haven't seen", async (action) => {
    const w = await late();
    expect(await moderate({ action, id: w.id, read: w.read })).toBe(409);
    const q = await wholeQueue();
    expect(q.issues.find((i) => i.id === w.id)).toMatchObject({ waits: true, refused: false });
    expect(await moderate({ action, id: w.id, read: onScreen(q, w.id) })).toBe(200);
    expect(await moderate({ action, id: "abcdefghjkmn" })).toBe(404);
  });
  it("two moderators with screens of different times: what neither had before them waits", async () => {
    const w = await late();
    const newer = onScreen(await wholeQueue(), w.id);
    await says(w, "And once more");
    expect(await Promise.all([moderate({ action: "seen", id: w.id, read: w.read }), moderate({ action: "answer", id: w.id, read: newer, body: "We look at it" })])).toEqual([200, 200]);
    const left = (await queue()).find((i) => i.id === w.id)!;
    expect(left.waits).toBe(true);
    expect(left.replies.filter((r) => r.unseen).map((r) => r.body)).toEqual(["And once more"]);
  });
  it("nothing sent means no answer was seen", async () => {
    const w = await late();
    await moderate({ action: "seen", id: w.id });
    expect(onScreen(await wholeQueue(), w.id)).toHaveLength(2);
  });

  it("an action is done whole or not at all", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { sql } = await import("drizzle-orm");
    const db = await getDb();
    const w = await late();
    await db.run(sql`CREATE TRIGGER broken BEFORE UPDATE ON issues BEGIN SELECT RAISE(ABORT, 'broken'); END`);
    try {
      await expect(asMine({ action: "answer", id: w.id, key: w.key, body: "This one can't be kept" })).rejects.toThrow();
      session.user = MODERATOR;
      await expect(act({ action: "answer", id: w.id, read: w.read, body: "Ours can't either" })).rejects.toThrow();
    } finally {
      session.user = null;
      await db.run(sql`DROP TRIGGER broken`);
    }
    const i = (await queue()).find((x) => x.id === w.id)!;
    expect(i.replies.map((r) => r.body)).toEqual(["Which phone?", "A Pixel", "It's happening again"]);
    expect(i.replies.filter((r) => r.unseen)).toHaveLength(2);
    await db.run(sql`CREATE TRIGGER broken BEFORE INSERT ON issue_answers BEGIN SELECT RAISE(ABORT, 'broken'); END`);
    try {
      session.user = MODERATOR;
      await expect(act({ action: "answer", id: w.id, read: onScreen({ issues: [i] } as IssueQueueDto, w.id), body: "Nor this" })).rejects.toThrow();
    } finally {
      session.user = null;
      await db.run(sql`DROP TRIGGER broken`);
    }
    expect(onScreen(await wholeQueue(), w.id)).toHaveLength(2);
  });

  it("one brought back, or found to be about a hole, waits anew, and somebody is told", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { issueAnswers, issues, sentMails } = await import("@/lib/db/schema");
    const db = await getDb();
    const quiet = async () => {
      await mailed();
      await db.update(issues).set({ seen: 1 });
      await db.update(issueAnswers).set({ seen: 1 });
      await db.delete(sentMails);
      mails.sent.length = 0;
    };
    const w = await make({ kind: "warning", body: "Refused by mistake" });
    const b = await make({ body: "I can read other people's settings" });
    await moderate({ action: "refuse", id: w.id });
    await quiet();
    await moderate({ action: "restore", id: w.id });
    expect([await waits(w.id), await mailed()]).toEqual([true, 1]);
    await quiet();
    await moderate({ action: "show", id: b.id, title: "Shown" });
    await moderate({ action: "private", id: b.id, kind: "security" });
    expect([await waits(b.id), await mailed()]).toEqual([true, 1]);
  });

  it("answering again doesn't cost the place in the line", async () => {
    const [a, b] = [await make({ kind: "warning", body: "The first one of the two" }), await make({ kind: "warning", body: "The second one of the two" })];
    for (const r of [a, b]) await moderate({ action: "seen", id: r.id });
    const wait = () => new Promise((r) => setTimeout(r, 4));
    await says(a, "Mine came first");
    await wait();
    await says(b, "And mine second");
    await wait();
    await says(a, "One more thing");
    const order = (await queue()).map((i) => i.id).filter((i) => i === a.id || i === b.id);
    expect(order).toEqual([a.id, b.id]);
  });
});

describe("a flood", () => {
  beforeEach(async () => {
    const { getDb } = await import("@/lib/db/client");
    const { issueAnswers, issues } = await import("@/lib/db/schema");
    await (await getDb()).update(issues).set({ seen: 1, state: "closed" });
    await (await getDb()).update(issueAnswers).set({ seen: 1 });
  });
  it("of warnings nobody has answered shuts out no other, only pictures", async () => {
    const clear = await flood(repo.MOST_WAITING.warningPictures + 20, "warning");
    const r = await send({ kind: "warning", body: "This one is a real one, please read" }, { pictures: [JPEG] });
    expect([r.status, await r.json()]).toEqual([201, expect.objectContaining({ without: true })]);
    expect((await send({}, { pictures: [JPEG] })).status).toBe(201);
    await clear();
  });
  it("doesn't count what we've answered", async () => {
    const clear = await flood(repo.MOST_WAITING.other, "idea");
    expect((await send({})).status).toBe(503);
    const some = (await queue()).find((i) => i.kind === "idea" && i.title === "Flood")!;
    await moderate({ action: "answer", id: some.id, body: "Thank you" });
    expect((await send({})).status).toBe(201);
    await clear();
  });
  it("of answered ones doesn't push out the one nobody has read, and who waited longest comes first", async () => {
    const clear = await flood(60, "warning", { seen: 1, changedAt: Date.now() + 60_000 });
    const [first, second] = [await make({ kind: "warning", body: "Nobody has read this one yet" }), await make({ kind: "warning", body: "Nor this one, which came later" })];
    const q = await wholeQueue();
    expect(q.issues.slice(0, 2).map((i) => [i.id, i.waits])).toEqual([[first.id, true], [second.id, true]]);
    expect(q.counts.warning.waiting).toBe(2);
    await clear();
  });
  it("of one kind hides no other from the moderators, who see how many there are and can refuse many at once", async () => {
    const clear = await flood(400, "warning");
    const { id } = await make({ body: "A mistake among all those warnings" });
    const q = await wholeQueue();
    expect(q.issues.filter((i) => i.kind === "warning")).toHaveLength(50);
    expect(q.issues.some((i) => i.id === id)).toBe(true);
    expect(q.counts.warning.waiting).toBeGreaterThanOrEqual(400);
    const ids = q.issues.filter((i) => i.title === "Flood").map((i) => i.id);
    // Answered by somebody else in the meantime: that one stays.
    await moderate({ action: "answer", id: ids[0], body: "We look at it" });
    expect(await moderate({ action: "refuse-all", ids })).toBe(200);
    const after = await wholeQueue();
    expect(after.counts.warning.waiting).toBe(q.counts.warning.waiting - ids.length);
    const { getDb } = await import("@/lib/db/client");
    const { issues } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    expect((await (await getDb()).select().from(issues).where(eq(issues.id, ids[0]!)))[0]!.refusedAt).toBeNull();
    expect(await moderate({ action: "refuse-all", ids: Array(51).fill(id) })).toBe(400);
    await clear();
  });
});

describe("moderators only", () => {
  it("read and press", async () => {
    expect((await mod.GET()).status).toBe(401);
    session.user = { ...MODERATOR, moderator: false } as SessionUser;
    expect((await mod.GET()).status).toBe(403);
    expect((await act({ action: "delete", id: "abcdefghjkmn" })).status).toBe(403);
    session.user = MODERATOR;
    expect((await act({ action: "delete", id: "abcdefghjkmn" }, SITE)).status).toBe(403);
  });
  it("say how far it is, and warnings nobody has read come first", async () => {
    const { id } = await make();
    await make({ kind: "warning", body: "A warning that never came to my phone" });
    expect((await queue())[0]!.kind).toBe("warning");
    await moderate({ action: "show", id, title: "Shown" });
    await moderate({ action: "state", id, state: "fixed", fixedIn: "0.12.0" });
    expect((await publicList()).find((i) => i.id === id)).toMatchObject({ state: "fixed", fixedIn: "0.12.0" });
  });
});

describe("the public list", () => {
  it("goes by what everybody could see change, and says nothing of the rest", async () => {
    const [a, b] = [await make(), await make()];
    await moderate({ action: "show", id: a.id, title: "First" });
    await new Promise((r) => setTimeout(r, 5));
    await moderate({ action: "show", id: b.id, title: "Second" });
    await new Promise((r) => setTimeout(r, 5));
    await asMine({ action: "answer", ...a, body: "Hidden for now" });
    const order = (await publicList()).map((i) => i.id).filter((i) => i === a.id || i === b.id);
    expect(order).toEqual([b.id, a.id]);
    expect(JSON.stringify([await publicList(), await (await one.GET(new Request("https://x"), ctx(a.id))).json(), await (await asMine({ action: "read", ...a })).json()])).not.toMatch(/changedAt|publicAt|toldAt/);
  });
  it("never has a refused one, also when somebody presses Show on it later", async () => {
    const { id } = await make();
    await moderate({ action: "refuse", id });
    expect(await moderate({ action: "show", id, title: "Shown" })).toBe(404);
    expect(await moderate({ action: "restore", id })).toBe(200);
    expect((await publicList()).some((i) => i.id === id)).toBe(false);
  });
  it("is read from the database once for many visitors, and made-up addresses never ask it", async () => {
    await publicList();
    const { getDb } = await import("@/lib/db/client");
    const db = await getDb();
    const reads = vi.spyOn(db, "select");
    for (let n = 0; n < 50; n++) await publicList();
    for (let n = 0; n < 50; n++) expect((await one.GET(new Request("https://x"), ctx(`made${String(n).padStart(8, "2")}`))).status).toBe(404);
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
  });
});

describe("happens to me too", () => {
  it("counts once a day for a connection, and is shown to nobody but moderators", async () => {
    const { id } = await make();
    const press = (from: string) => same.POST(new Request("https://x", { method: "POST", headers: { origin: SITE, "x-forwarded-for": from } }), ctx(id));
    expect((await press("9.9.9.9")).status).toBe(404); // not public yet
    await moderate({ action: "show", id, title: "Shown" });
    for (const from of ["9.9.9.1", "9.9.9.1", "9.9.9.2"]) expect((await press(from)).status).toBe(200);
    expect((await queue()).find((i) => i.id === id)!.same).toBe(2);
  });
});

describe("what isn't kept", () => {
  it("goes when its time is over", async () => {
    const DAY = 86_400_000;
    const [refused, fixed, hole, open] = [await make(), await make({}, { pictures: [JPEG] }), await make({ kind: "security" }), await make()];
    await moderate({ action: "refuse", id: refused.id });
    await moderate({ action: "state", id: fixed.id, state: "fixed" });
    await moderate({ action: "state", id: hole.id, state: "closed" });
    const now = Date.now();
    await repo.pruneIssues(now + 29 * DAY, true);
    expect((await queue()).map((i) => i.id)).toEqual(expect.arrayContaining([refused.id, fixed.id, hole.id]));
    await repo.pruneIssues(now + 91 * DAY, true);
    const left = await queue();
    expect(left.some((i) => i.id === refused.id)).toBe(false);
    expect(left.find((i) => i.id === fixed.id)!.pictures).toEqual([]);
    const shown = await make();
    await moderate({ action: "show", id: shown.id, title: "Shown" });
    await repo.pruneIssues(now + 181 * DAY, true);
    const half = (await queue()).map((i) => i.id);
    expect(half).not.toContain(open.id); // never let through
    expect(half).toEqual(expect.arrayContaining([hole.id, shown.id]));
    await repo.pruneIssues(now + 366 * DAY, true);
    const last = (await queue()).map((i) => i.id);
    expect(last).not.toContain(hole.id);
    expect(last).toContain(shown.id);
  });
});

describe("the name in the list", () => {
  it("is cut between whole characters", async () => {
    const { titleOf } = await import("@/lib/issues");
    const family = "👨‍👩‍👧‍👦";
    const t = titleOf(family.repeat(20));
    expect(t.replace(" …", "").replaceAll(family, "")).toBe("");
    expect(titleOf("x".repeat(84) + "😀".repeat(9)).isWellFormed()).toBe(true);
  });
});
