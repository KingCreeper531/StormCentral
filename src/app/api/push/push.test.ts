import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db/client";
import { pushRegistrations } from "@/lib/db/schema";
import type { NwsMessage } from "@/lib/server/push/news";
import { dayOf, Registrations } from "@/lib/server/push/registrations";
import { PushSender } from "@/lib/server/push/send";
import { phoneKeys, pushService } from "@/lib/server/push/testing/phone";
import { pushWatcher, startPush, Watcher } from "@/lib/server/push/watch";
import { GET as getKey } from "./key/route";
import { DELETE, PUT } from "./registration/route";
import { POST } from "./test/route";

const database = vi.hoisted(() => ({ dead: false }));
vi.mock("@/lib/db/client", async (original) => {
  const real = await original<typeof import("@/lib/db/client")>();
  return { ...real, getDb: () => (database.dead ? Promise.reject(new Error("no database")) : real.getDb()) };
});

const KEYS = { PUSH_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", PUSH_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" };
const held = globalThis as { __stormcentralPush?: Watcher; __stormcentralDb?: unknown };

let folder: string;
let service: Awaited<ReturnType<typeof pushService>>;
let ip = 0;

/** `retryMs`: the pauses before the push service is asked again. */
function watchWith(retryMs?: number[]) {
  const nothing = async (): Promise<NwsMessage[]> => [];
  const keys = { publicKey: Buffer.from(KEYS.PUSH_PUBLIC_KEY, "base64url"), privateKey: Buffer.from(KEYS.PUSH_PRIVATE_KEY, "base64url"), contact: "https://example.com" };
  held.__stormcentralPush = new Watcher({ sender: new PushSender(keys, Date.now, retryMs), registrations: new Registrations(folder), weather: { since: nothing, active: nothing, squaresIn: async () => [], others: async () => [] }, folder });
}

beforeEach(async () => {
  folder = mkdtempSync(path.join(tmpdir(), "sc-push-routes-"));
  service = await pushService();
  database.dead = false;
  held.__stormcentralDb = undefined;
  for (const [name, value] of Object.entries({ ...KEYS, PUSH_WATCH: "send", STATE_DIRECTORY: folder, PUSH_TEST_SERVICE: service.origin, DATABASE_URL: `file:${path.join(folder, "test.db")}`, VERCEL: "" })) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  watchWith([1]);
  ip++;
});
afterEach(async () => {
  delete held.__stormcentralPush;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await service.close();
  await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

const newToken = () => randomBytes(32).toString("base64url");
const idOf = (token: string) => createHash("sha256").update(token).digest("base64url");
const phone = phoneKeys();
const good = () => ({ endpoint: `${service.origin}/fcm/send/${"a1-_:".repeat(20)}`, p256dh: phone.p256dh, auth: phone.auth, squares: ["135:-325", "135:-324"], kinds: 511, level: 1 });

function ask(route: (req: Request) => Promise<Response>, method: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) {
  return route(
    new Request("https://app.example.com/api/push", {
      method,
      headers: { host: "app.example.com", "x-forwarded-for": `192.0.2.${ip}`, ...(token != null && { authorization: `Bearer ${token}` }), ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}
const put = (token: string | null, body: unknown = good(), headers?: Record<string, string>) => ask(PUT, "PUT", token, body, headers);
const remove = (token: string | null) => ask(DELETE, "DELETE", token);
const test = (token: string | null, body: unknown = { delay: 0 }) => ask(POST, "POST", token, body);

async function inDatabase() {
  const all = new Registrations(path.join(folder, "other"));
  await all.refresh(Date.now());
  return all;
}

describe("PUT /api/push/registration", () => {
  it("keeps what it takes to wake this phone, under the hash of its token, and takes the newest", async () => {
    const token = newToken();
    const res = await put(token);
    expect([res.status, res.headers.get("cache-control"), await res.text()]).toEqual([204, "no-store", ""]);
    await put(token, { ...good(), squares: ["-58:-683", "-58:-683"], kinds: 1, level: 2 });
    const { id, seenDay, ...kept } = (await inDatabase()).get(idOf(token))!;
    expect(kept).toEqual({ ...good(), squares: ["-58:-683"], kinds: 1, level: 2 });
    expect([id, seenDay]).toEqual([idOf(token), Math.floor(Date.now() / 86_400_000)]);
    expect(pushWatcher()!.registrations.size).toBe(1);
    expect(JSON.stringify([...pushWatcher()!.registrations.in(["-58:-683"])])).not.toContain(token);
  });

  it("refuses every address but the push service's", async () => {
    vi.stubEnv("PUSH_TEST_SERVICE", "");
    const token = "/fcm/send/abcdefghijklmnopqrstuvwxyz";
    const wrong = [
      `http://fcm.googleapis.com${token}`,
      `https://fcm.googleapis.com.example.com${token}`,
      `https://fcm.googleapis.com@example.com${token}`,
      `https://me:secret@fcm.googleapis.com${token}`,
      `https://fcm.googleapis.com:8443${token}`,
      `https://fcm.googleapis.com:443${token}`,
      `https://xfcm.googleapis.com${token}`,
      `https://FCM.googleapis.com${token}`,
      `https://fcm.googleapis.com${token}?x=1`,
      `https://fcm.googleapis.com${token}#x`,
      `https://fcm.googleapis.com/fcm/../..${token}`,
      `https://fcm.googleapis.com\\@example.com${token}`,
      "https://fcm.googleapis.com/",
      "https://fcm.googleapis.com/v1/projects/somebody-elses/messages:send",
      "https://fcm.googleapis.com/fcm/send/",
      `https://fcm.googleapis.com${token}/more`,
      `https://fcm.googleapis.com${token}%2F`,
      `https://fcm.googleapis.com/fcm/connect/subscribe${token}`,
      `https://fcm.googleapis.com/fcm/send/${"x".repeat(1000)}`,
      `https://127.0.0.1${token}`,
      `https://169.254.169.254/latest/meta-data/`,
      service.origin + token,
      "file:///etc/passwd",
      "nonsense",
      "",
      null,
      { href: "https://fcm.googleapis.com" },
    ];
    for (const endpoint of wrong) expect((await put(newToken(), { ...good(), endpoint })).status, JSON.stringify(endpoint)).toBe(400);
    expect((await put(newToken(), { ...good(), endpoint: `https://fcm.googleapis.com${token}` })).status).toBe(204);
    // The stand-in for tests isn't one in the real app.
    vi.stubEnv("PUSH_TEST_SERVICE", service.origin);
    vi.stubEnv("NODE_ENV", "production");
    expect((await put(newToken())).status).toBe(400);
  });

  it("refuses keys, squares and choices that can't be", async () => {
    const wrong = [
      { p256dh: "x".repeat(87) },
      { auth: "AAAA" },
      { p256dh: 5 },
      { squares: [] },
      { squares: "135:-325" },
      { squares: ["33.98:-81.03"] },
      { squares: ["135:-325", null] },
      { squares: Array.from({ length: 21 }, (_, i) => `100:${i}`) },
      { kinds: 0 },
      { kinds: 512 },
      { kinds: 1.5 },
      { kinds: "1" },
      { level: 0 },
      { level: 3 },
      { level: undefined },
    ];
    for (const change of wrong) expect((await put(newToken(), { ...good(), ...change })).status, JSON.stringify(change)).toBe(400);
    for (const body of ["", "nonsense", "null", "[]", "5"]) expect((await put(newToken(), body)).status, body).toBe(400);
    expect((await put(newToken(), { ...good(), more: "x".repeat(20_000) })).status).toBe(413);
    expect(pushWatcher()!.registrations.size).toBe(0);
  });

  it("refuses who has no token of its own, who comes from another site, and who comes too often", async () => {
    for (const token of [null, "", "short", `${newToken()}x`, `${newToken().slice(0, 42)}!`]) expect((await put(token)).status).toBe(401);
    expect((await put(newToken(), good(), { origin: "https://example.com" })).status).toBe(403);
    expect((await put(newToken(), good(), { origin: "https://app.example.com" })).status).toBe(204);
    let last = 0;
    for (let i = 0; i < 130; i++) last = (await put(null)).status;
    expect(last).toBe(429);
  });

  it("takes twenty new ones a day from one address, and those it knows as often as they come", async () => {
    const another = (i: number) => ({ ...good(), endpoint: `${service.origin}/fcm/send/another-phone-${i}` });
    const known = newToken();
    expect((await put(known, another(0))).status).toBe(204);
    const answers: number[] = [];
    for (let i = 1; i < 24; i++) answers.push((await put(newToken(), another(i))).status);
    expect(answers.filter((a) => a === 204)).toHaveLength(19);
    expect(answers.slice(19)).toEqual([429, 429, 429, 429]);
    expect((await put(known, { ...another(0), kinds: 1 })).status).toBe(204);
    expect((await put(newToken(), another(99), { "x-forwarded-for": "198.51.100.77" })).status).toBe(204);
  });

  it("counts a home with an IPv6 address once, whichever of its addresses it uses", async () => {
    const from = (address: string) => put(null, good(), { "x-forwarded-for": address });
    const answers = new Set<number>();
    for (let i = 0; i < 125; i++) answers.add((await from(`2001:db8:${ip}:7:${i.toString(16)}::1`)).status);
    expect([...answers]).toEqual([401, 429]);
    expect((await from(`2001:DB8:${ip}:7::`)).status).toBe(429);
    expect((await from(`2001:db8:${ip}:8::1`)).status).toBe(401);
  });

  it("has room for as many phones as the settings say, and always for those it knows", async () => {
    vi.stubEnv("PUSH_MAX_PHONES", "5");
    watchWith([1]);
    const another = (i: number) => ({ ...good(), endpoint: `${service.origin}/fcm/send/another-phone-${i}` });
    const tokens = Array.from({ length: 5 }, newToken);
    for (const [i, token] of tokens.entries()) expect((await put(token, another(i))).status).toBe(204);
    const [late, res] = [newToken(), await put(newToken(), another(5))];
    expect([res.status, res.headers.get("retry-after")]).toEqual([503, "600"]);
    expect((await put(tokens[2]!, { ...another(2), squares: ["1:1"] })).status).toBe(204);
    // All at once don't get past it either.
    await remove(tokens[0]!);
    expect((await Promise.all([6, 7, 8].map((i) => put(newToken(), another(i))))).map((r) => r.status).sort()).toEqual([204, 503, 503]);
    expect(pushWatcher()!.state().phones).toEqual({ now: 5, most: 5 });
    vi.stubEnv("PUSH_MAX_PHONES", "6");
    watchWith();
    await pushWatcher()!.registrations.refresh(Date.now());
    expect([(await put(late, another(9))).status, (await put(newToken(), another(10))).status]).toEqual([204, 503]);
  });

  it("asks to come back later without a database, and keeps nothing", async () => {
    database.dead = true;
    const res = await put(newToken());
    expect([res.status, res.headers.get("retry-after")]).toEqual([503, "600"]);
    expect(pushWatcher()!.registrations.size).toBe(0);
  });
});

describe("DELETE /api/push/registration", () => {
  it("says 204 only once nothing is left, and again when there was nothing", async () => {
    const [mine, other] = [newToken(), newToken()];
    await put(mine);
    await put(other, { ...good(), endpoint: `${service.origin}/fcm/send/another-phone-altogether` });
    database.dead = true;
    expect((await remove(mine)).status).toBe(503);
    // From here on it isn't woken, whatever the database says.
    expect(pushWatcher()!.registrations.get(idOf(mine))).toBeUndefined();
    database.dead = false;
    expect((await remove(mine)).status).toBe(204);
    expect((await remove(mine)).status).toBe(204);
    const left = await inDatabase();
    expect([!!left.get(idOf(mine)), !!left.get(idOf(other))]).toEqual([false, true]);
    expect((await remove(null)).status).toBe(401);
  });

  const list = () => path.join(folder, "registrations.json");

  it.each(["", "off", "record"])("leaves nothing where warnings aren't sent any more, either (PUSH_WATCH=%s)", async (mode) => {
    const token = newToken();
    await put(token);
    await pushWatcher()!.registrations.tidy();
    expect(existsSync(list())).toBe(true);
    vi.stubEnv("PUSH_WATCH", mode);
    if (mode !== "record") delete held.__stormcentralPush;
    expect((await remove(token)).status).toBe(204);
    expect([(await inDatabase()).size, existsSync(list())]).toEqual([0, false]);
    database.dead = true;
    expect((await remove(token)).status).toBe(503);
  });

  it("isn't confirmed by the backup copy: our own server still has to forget it", async () => {
    const token = newToken();
    await put(token);
    const { __stormcentralPush: ours } = held;
    vi.stubEnv("VERCEL", "1");
    delete held.__stormcentralPush;
    expect((await remove(token)).status).toBe(503);
    expect((await inDatabase()).size).toBe(0);
    vi.stubEnv("VERCEL", "");
    held.__stormcentralPush = ours;
    expect((await remove(token)).status).toBe(204);
    expect(ours!.registrations.size).toBe(0);
  });
});

describe("POST /api/push/test", () => {
  it("sends that phone, and no other, a message that says it is a test", async () => {
    const [mine, other] = [newToken(), newToken()];
    await put(mine);
    await put(other, { ...good(), endpoint: `${service.origin}/fcm/send/another-phone-altogether` });
    const res = await test(mine);
    const { sentAt } = (await res.json()) as { sentAt: number };
    expect(res.status).toBe(200);
    expect(service.all).toHaveLength(1);
    expect(service.all[0]!.path).toBe(new URL(good().endpoint).pathname);
    expect(JSON.parse(phone.read(service.all[0]!.body))).toEqual({ v: 1, t: "test", at: sentAt });
  });

  it("does it in a minute when asked to", async () => {
    const token = newToken();
    await put(token);
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    try {
      const res = await test(token, { delay: 60 });
      expect(((await res.json()) as { sentAt: number }).sentAt - Date.now()).toBeGreaterThan(55_000);
      expect(service.all).toHaveLength(0);
      vi.advanceTimersByTime(60_000);
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(() => expect(service.all).toHaveLength(1));
  });

  it("doesn't send it to a phone that has signed off by then", async () => {
    const token = newToken();
    await put(token);
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    try {
      await test(token, { delay: 60 });
      expect((await remove(token)).status).toBe(204);
      vi.advanceTimersByTime(60_000);
    } finally {
      vi.useRealTimers();
    }
    await new Promise((r) => setTimeout(r, 50));
    expect(service.all).toHaveLength(0);
  });

  it("isn't for phones that aren't registered, and five an hour at most", async () => {
    const token = newToken();
    const none = await test(token);
    expect([none.status, await none.json()]).toEqual([404, { error: "This phone isn't registered" }]);
    await put(token);
    const answers: number[] = [];
    for (let i = 0; i < 6; i++) answers.push((await test(token)).status);
    expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("says when the push service doesn't take it", async () => {
    const token = newToken();
    await put(token);
    service.answer = () => 500;
    expect((await test(token)).status).toBe(503);
  });

  it("doesn't keep the phone waiting while the push service is asked again and again", async () => {
    watchWith();
    const token = newToken();
    await put(token);
    let asked = 0;
    service.answer = () => (asked++, 500);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const answer = test(token);
      await vi.waitFor(() => expect(asked).toBeGreaterThan(0));
      vi.advanceTimersByTime(10_000);
      const res = await answer;
      expect([res.status, Object.keys((await res.json()) as object)]).toEqual([200, ["sentAt"]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("where nothing is sent", () => {
  it.each([
    ["only noting delays", { PUSH_WATCH: "record" }],
    ["without keys", { PUSH_PRIVATE_KEY: "" }],
    ["the backup copy", { VERCEL: "1" }],
  ])("%s says so, and never that a phone is unknown", async (_, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const token = newToken();
    for (const res of [getKey(new Request("https://app.example.com/api/push/key")), await put(token), await test(token)]) expect([res.status, await res.json()]).toEqual([404, { off: true }]);
  });

  it("isn't here: the public key is given", async () => {
    const res = getKey(new Request("https://app.example.com/api/push/key"));
    expect([res.status, res.headers.get("cache-control"), await res.json()]).toEqual([200, "no-store", { key: KEYS.PUSH_PUBLIC_KEY }]);
  });
});

describe("a server that starts and sends nothing", () => {
  const start = () => (delete held.__stormcentralPush, startPush());

  it("deletes its list of phones, and from the database those not heard from in sixty days", async () => {
    const [old, known] = [newToken(), newToken()];
    await put(known);
    await pushWatcher()!.registrations.put({ id: idOf(old), ...good(), endpoint: `${service.origin}/fcm/send/an-old-phone`, seenDay: dayOf(Date.now()) - 61 });
    await pushWatcher()!.registrations.tidy();
    vi.stubEnv("PUSH_WATCH", "off");
    start();
    await vi.waitFor(async () => {
      const left = (await getDb()).select({ id: pushRegistrations.id }).from(pushRegistrations);
      expect([existsSync(path.join(folder, "registrations.json")), await left]).toEqual([false, [{ id: idOf(known) }]]);
    });
    expect(pushWatcher()).toBeNull();
  });

  it("forgets them after sixty days also when the keys are gone, and leaves everything alone where it's the backup copy", async () => {
    const old = { id: "old", ...good(), seenDay: dayOf(Date.now()) - 61 };
    await pushWatcher()!.registrations.put(old);
    await pushWatcher()!.registrations.tidy();
    vi.stubEnv("VERCEL", "1");
    start();
    await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(path.join(folder, "registrations.json"))).toBe(true);
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("PUSH_PRIVATE_KEY", "");
    start();
    await vi.waitFor(() => expect(existsSync(path.join(folder, "registrations.json"))).toBe(false));
    await vi.waitFor(async () => expect(await (await getDb()).select().from(pushRegistrations)).toHaveLength(0));
  });
});

it("never writes addresses, tokens or squares to the log", async () => {
  const token = newToken();
  await put(token);
  database.dead = true;
  await put(token);
  await remove(token);
  await pushWatcher()!.registrations.refresh(Date.now()).catch(() => {});
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/fcm|135|a1-_/);
});
