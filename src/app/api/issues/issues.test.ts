import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth/session";
import type { IssueDto, IssuesDto, MyIssueDto, QueuedIssueDto } from "@/lib/issues";

const dir = mkdtempSync(path.join(tmpdir(), "sc-issues-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
const later = vi.hoisted(() => ({ work: [] as Promise<unknown>[] }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string; html: string }[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (w: () => Promise<unknown>) => void later.work.push(w()) }));
vi.mock("@/lib/auth/session", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/session")>()), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/mailer", async (orig) => ({ ...(await orig<typeof import("@/lib/server/mailer")>()), mailConfigured: () => true, sendMail: async (m: (typeof mails.sent)[number]) => void mails.sent.push(m) }));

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
    { id: "n", username: "unsure", email: "unsure@example.com", passwordHash: "h", displayName: "N", avatarHue: 1, createdAt: 1 },
  ]);
});
beforeEach(() => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "0xpublic");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "0xsecret");
  vi.stubEnv("MODERATORS", "mo,unsure");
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
function send(fields: Record<string, string>, { pictures = [] as Uint8Array[], origin = SITE, from = `10.0.${++ip >> 8}.${ip & 255}` } = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ kind: "bug", body: "The radar goes black when I turn my phone.", key: newKey(), turnstile: "t", ...fields })) f.set(k, v);
  for (const p of pictures) f.append("picture", new File([p as BlobPart], "a.jpg"));
  return list.POST(new Request("https://app.example.com/api/issues", { method: "POST", body: f, headers: { origin, "x-forwarded-for": from } }));
}
const asMine = async (body: unknown, origin = SITE) => mine.POST(new Request("https://app.example.com/api/issues/mine", { method: "POST", body: JSON.stringify(body), headers: { origin, "x-forwarded-for": `10.9.0.${++ip & 255}` } }));
const act = (body: unknown, origin = "https://app.example.com") => mod.POST(new Request("https://app.example.com/api/moderation/issues", { method: "POST", body: JSON.stringify(body), headers: { origin, host: "app.example.com" } }));
const moderate = async (body: unknown) => {
  session.user = MODERATOR;
  const r = await act(body);
  session.user = null;
  return r.status;
};
const queue = async () => {
  session.user = MODERATOR;
  const r = ((await (await mod.GET()).json()) as { issues: QueuedIssueDto[] }).issues;
  session.user = null;
  return r;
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
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    expect(reportsState()).toBe("no-keys");
  });

  it("is off without both keys, and the list is empty", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect((await send({})).status).toBe(503);
    expect(await (await list.GET()).json()).toEqual({ open: false, siteKey: null, issues: [] });
  });

  it("makes one report of the same one sent twice, also at the same moment", async () => {
    const key = newKey();
    const all = await Promise.all([send({ key }), send({ key }), send({ key })]);
    const ids = new Set(await Promise.all(all.map(async (r) => ((await r.json()) as { id: string }).id)));
    expect(ids.size).toBe(1);
    expect((await queue()).filter((i) => ids.has(i.id))).toHaveLength(1);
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
  it("opens nothing with another key, from another site, or after a refusal", async () => {
    const [a, b] = [await make(), await make()];
    for (const action of ["read", "delete"]) expect((await asMine({ action, id: a.id, key: b.key })).status).toBe(404);
    expect((await asMine({ action: "answer", id: a.id, key: b.key, body: "hello" })).status).toBe(404);
    expect((await asMine({ action: "read", ...a }, "https://evil.example")).status).toBe(403);
    await moderate({ action: "refuse", id: a.id });
    expect((await asMine({ action: "read", ...a })).status).toBe(404);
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
  it("aren't taken any more when all together are too many", async () => {
    const { getDb } = await import("@/lib/db/client");
    const { issuePictures } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const { id } = await make();
    await (await getDb()).insert(issuePictures).values({ id: "big", issueId: id, mime: "image/webp", size: repo.MOST_PICTURE_BYTES, bytes: Buffer.from([1]), createdAt: 1 });
    expect((await send({}, { pictures: [JPEG] })).status).toBe(503);
    expect((await send({})).status).toBe(201);
    await (await getDb()).delete(issuePictures).where(eq(issuePictures.id, "big"));
  });
});

describe("telling the moderators by mail", () => {
  const mailed = async () => (await Promise.all(later.work.splice(0)), mails.sent);
  it("of a warning, at confirmed addresses, with no link of the stranger's in it", async () => {
    await mailed();
    mails.sent.length = 0;
    await make({ kind: "warning", place: "Moore <b>OK</b>", body: "No alarm. See https://evil.example/login or mail me@evil.example" });
    const [m, ...more] = await mailed();
    expect(more).toEqual([]);
    expect(m!.to).toBe("mo@example.com");
    expect(m!.text).toContain("Moore");
    expect(`${m!.text}${m!.html}`).not.toMatch(/evil\.example|https:\/\/evil/);
    expect(m!.html).not.toContain("<b>");
    expect(m!.text.match(/https?:\/\/\S+/g)).toEqual(["https://app.example.com/moderation"]);
  });
  it("of a hole only that there is one, and of the rest nothing", async () => {
    await make({ kind: "security", body: "The reset page has a hole in it" });
    await make({ kind: "idea", body: "Read the forecast to me" });
    const sent = await mailed();
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toContain("reset page");
  });
  it("only a few a day", async () => {
    for (let n = 0; n < 8; n++) await make({ kind: "warning", body: `A warning was missing here, number ${n}` });
    expect((await mailed()).length).toBeLessThanOrEqual(5);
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
