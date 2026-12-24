import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encrypt, validPhoneKeys, vapid } from "./crypto";
import { pushKeys, pushMode, pushTest } from "./keys";
import { phoneKeys } from "./testing/phone";

const bytes = (s: string) => Buffer.from(s, "base64url");

describe("encrypt", () => {
  it("makes the message of the example in RFC 8291", () => {
    const phone = phoneKeys("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94", "BTBZMqHH6r4Tts7J_aSIgg");
    expect(phone.p256dh).toBe("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4");
    const text = "When I grow up, I want to be a watermelon";
    const sealed = encrypt(text, bytes(phone.p256dh), bytes(phone.auth), bytes("DGv6ra1nlYgDCS1FRnbzlw"), bytes("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
    expect(sealed.toString("base64url")).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
    expect(phone.read(sealed)).toBe(text);
  });

  it("makes one only that phone can read, different every time, and that can't be changed on the way", () => {
    const [phone, other] = [phoneKeys(), phoneKeys()];
    const seal = () => encrypt('{"v":1,"h":"Tornado Warning…"}', bytes(phone.p256dh), bytes(phone.auth));
    expect(phone.read(seal())).toBe('{"v":1,"h":"Tornado Warning…"}');
    expect(seal().equals(seal())).toBe(false);
    expect(() => other.read(seal())).toThrow();
    for (const at of [0, 30, 90, -1]) {
      const changed = seal();
      changed[changed.length + (at < 0 ? at : at - changed.length)]! ^= 1;
      expect(() => phone.read(changed)).toThrow();
    }
  });
});

const pair = () => {
  const { x, y, d } = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  return { PUSH_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), bytes(x!), bytes(y!)]).toString("base64url"), PUSH_PRIVATE_KEY: d! };
};

describe("vapid", () => {
  it("signs who we are for each push service, for less than a day, and not again for each message", () => {
    const env = pair();
    const header = vapid(pushKeys(env)!);
    const now = Date.parse("2026-12-23T12:00:00Z");
    const first = header("https://fcm.googleapis.com", now);
    const [, head, claims, signature, k] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(first)!;
    expect(JSON.parse(bytes(head!).toString())).toEqual({ typ: "JWT", alg: "ES256" });
    expect(JSON.parse(bytes(claims!).toString())).toEqual({ aud: "https://fcm.googleapis.com", exp: now / 1000 + 12 * 3600, sub: "https://www.stormcentralwx.com" });
    expect(k).toBe(env.PUSH_PUBLIC_KEY);
    const point = bytes(k!);
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, bytes(signature!))).toBe(true);
    expect(header("https://fcm.googleapis.com", now + 10 * 3_600_000)).toBe(first);
    expect(header("https://fcm.googleapis.com", now + 11.5 * 3_600_000)).not.toBe(first);
    expect(header("https://example.com", now)).not.toBe(first);
  });
});

describe("the settings", () => {
  const env = { ...pair(), PUSH_WATCH: "send" };

  it("are off without two keys that belong together and a word for what to do", () => {
    expect(pushMode(env)).toBe("send");
    expect(pushMode({ ...env, PUSH_WATCH: "record" })).toBe("record");
    for (const wrong of [{ PUSH_WATCH: undefined }, { PUSH_WATCH: "yes" }, { PUSH_PUBLIC_KEY: undefined }, { PUSH_PRIVATE_KEY: "" }, { PUSH_PRIVATE_KEY: pair().PUSH_PRIVATE_KEY }, { PUSH_PRIVATE_KEY: "x".repeat(43) }, { PUSH_PRIVATE_KEY: "A" }]) {
      expect(pushMode({ ...env, ...wrong })).toBe("off");
    }
  });

  it("are off in the backup copy and while the app is built", () => {
    expect(pushMode({ ...env, VERCEL: "1" })).toBe("off");
    expect(pushMode({ ...env, NEXT_PHASE: "phase-production-build" })).toBe("off");
  });

  it("have no stand-ins in the real one", () => {
    const stand = { PUSH_TEST_WEATHER: "http://127.0.0.1:1", PUSH_TEST_SERVICE: "http://127.0.0.1:2" };
    expect(pushTest({ ...stand, NODE_ENV: "development" })).toEqual({ weather: "http://127.0.0.1:1", service: "http://127.0.0.1:2" });
    expect(pushTest({ ...stand, NODE_ENV: "production" })).toEqual({});
  });
});

describe("validPhoneKeys", () => {
  it("wants a point on the curve and sixteen bytes", () => {
    const { p256dh, auth } = phoneKeys();
    expect(validPhoneKeys(p256dh, auth)).toBe(true);
    const off = bytes(p256dh);
    off[64]! ^= 1;
    for (const [key, secret] of [["", auth], [off.toString("base64url"), auth], [p256dh.slice(0, 40), auth], [p256dh, ""], [p256dh, `${auth}AAAA`]] as const) expect(validPhoneKeys(key, secret)).toBe(false);
  });
});
