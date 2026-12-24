/** What is only for browsers: small squares, corrections, cut areas, and where their push services are. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { pushWeb } from "./keys";
import { cutNews, inForce, noteChanges, noteNews, packNews, readMessage, type NwsMessage, type StillOn, type ToldAreas } from "./news";
import { readRegistration } from "./request";
import { bigOf, cornerOf, cutTo, smallGrownIn, smallSquareAt, smallSquaresOf, squareAt, squaresOf, validSquare, within, type Rings } from "./squares";
import { phoneKeys } from "./testing/phone";

const NOW = Date.parse("2026-05-20T21:00:00Z");
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
/** An outline around a point, dented here and there. */
const blob = (lat: number, lon: number, size: number, corners = 9): Rings => {
  const ring = Array.from({ length: corners }, (_, i) => {
    const r = size * (0.4 + 0.6 * random());
    return [lon + r * Math.cos((i / corners) * 2 * Math.PI), lat + r * Math.sin((i / corners) * 2 * Math.PI)];
  });
  return [[...ring, ring[0]!]];
};

describe("small squares", () => {
  it("lie in the big ones, on both sides of the equator, Greenwich and the date line", () => {
    for (const [lat, lon] of [[33.98, -81.03], [-14.3, -170.7], [13.45, 144.75], [51.9, 179.99], [51.9, -179.99], [0, 0], [-0.01, -0.01], [33.75, -81.25]] as const) {
      const small = smallSquareAt(lat, lon);
      expect(bigOf(small)).toBe(squareAt(lat, lon));
      expect(validSquare(small)).toBe(small);
      const { south, west, size } = cornerOf(small);
      expect(lat).toBeGreaterThanOrEqual(south - 1e-9);
      expect(lat).toBeLessThan(south + size + 1e-9);
      expect(lon).toBeGreaterThanOrEqual(west - 1e-9);
      expect(lon).toBeLessThan(west + size + 1e-9);
    }
    expect(validSquare("135:-325:25")).toBeNull();
    expect(validSquare("135:-325:-1")).toBeNull();
    expect(validSquare("135:-325:1:1")).toBeNull();
  });

  it("are all there that a warning touches, and none in a big one that it doesn't", () => {
    for (let n = 0; n < 40; n++) {
      const rings = blob(30 + 15 * random(), n % 8 ? -120 + 40 * random() : 180, 0.1 + 0.6 * random());
      const [small, big] = [smallSquaresOf(rings), squaresOf(rings)];
      expect(new Set([...small].map(bigOf))).toEqual(big);
      const [lon0, lat0] = rings[0]![0]!;
      for (let i = 0; i < 200; i++) {
        const [lat, lon] = [lat0! + random() - 0.5, lon0! + random() - 0.5];
        if (within(rings, lat, lon)) expect(small.has(smallSquareAt(lat, lon))).toBe(true);
      }
    }
  });

  it("grow only where something is new", () => {
    const box = (w: number, e: number): Rings => [[[w, 33.61], [e, 33.61], [e, 33.64], [w, 33.64], [w, 33.61]]];
    expect(smallGrownIn(box(-84.39, -84.21), [box(-84.39, -84.31)])).toEqual(new Set([smallSquareAt(33.62, -84.32), smallSquareAt(33.62, -84.27), smallSquareAt(33.62, -84.22)]));
  });
});

describe("cutTo", () => {
  it("leaves every place in the square as it was: in or out", () => {
    let checked = 0;
    for (let n = 0; n < 60; n++) {
      const rings = [...blob(35, -97, 0.8, 40), ...blob(35, -97, 0.2)];
      const square = squareAt(35 + (random() - 0.5) * 1.4, -97 + (random() - 0.5) * 1.4);
      const { south, west, size } = cornerOf(square);
      const cut = cutTo(rings, square);
      for (let i = 0; i < 100; i++, checked++) {
        const [lat, lon] = [south + size * random(), west + size * random()];
        expect(within(cut, lat, lon)).toBe(within(rings, lat, lon));
      }
    }
    expect(checked).toBe(6000);
  });
});

let made = 0;
const EVENT = "KOUN.TO.W.0051";
/** A message about a storm: from 21:00, `sent` minutes later, to `ends` minutes after 21:00. */
function storm(action: string, sent: number, ends: number, box: [w: number, s: number, e: number, n: number] | null, more: Partial<NwsMessage["properties"]> = {}) {
  const [w, s, e, n] = box ?? [0, 0, 0, 0];
  const iso = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
  return readMessage(
    {
      geometry: box && { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      properties: { id: `m${++made}`, event: "Tornado Warning", sent: iso(sent), effective: iso(sent), expires: iso(ends), ends: iso(ends), messageType: action === "CAN" ? "Cancel" : "Alert", headline: "Tornado Warning", parameters: { VTEC: [`/O.${action}.${EVENT}.260520T2100Z-260520T2200Z/`] }, ...more } as NwsMessage["properties"],
    },
    NOW + sent * 60_000,
  );
}

describe("noteChanges", () => {
  const HERE: [number, number, number, number] = [-97.6, 35.1, -97.2, 35.4];
  const west = smallSquareAt(35.25, -97.58);
  const east = smallSquareAt(35.25, -97.22);

  /** Looks at one batch after another, as the watcher does, each at the time of its first message. */
  function watch() {
    const told: ToldAreas = {};
    const on: StillOn = {};
    const look = (...batch: ReturnType<typeof storm>[]) => {
      const now = Date.parse(batch[0]!.a.sent);
      const news = inForce(batch).flatMap((m) => noteNews(told, m, now, true) ?? []);
      return { news, changes: noteChanges(on, batch, news, told, now) };
    };
    return { on, look };
  }

  it("says nothing about a warning that is only repeated, or that nobody was told about", () => {
    const { look } = watch();
    expect(look(storm("CAN", 0, 60, HERE)).changes).toEqual([]);
    expect(look(storm("NEW", 0, 60, HERE))).toMatchObject({ news: [{ why: "new" }], changes: [] });
    expect(look(storm("CON", 5, 60, HERE))).toEqual({ news: [], changes: [] });
  });

  it("corrects another end everywhere, and says nothing of a smaller area", () => {
    const { look } = watch();
    look(storm("NEW", 0, 60, HERE));
    expect(look(storm("CON", 10, 60, [-97.45, 35.1, -97.2, 35.4]))).toEqual({ news: [], changes: [] });
    const longer = look(storm("EXT", 15, 90, [-97.45, 35.1, -97.2, 35.4])).changes;
    expect(longer[0]!.small).toContain(east);
    // An end that comes earlier too, but not in the last ten minutes.
    expect(look(storm("CON", 20, 50, [-97.45, 35.1, -97.2, 35.4])).changes).toHaveLength(1);
    expect(look(storm("CON", 42, 46, [-97.45, 35.1, -97.2, 35.4])).changes).toEqual([]);
    expect(JSON.parse(packNews(longer[0]!, NOW, true))).toMatchObject({ t: "warn", c: 1, k: `2026.${EVENT}`, x: (NOW + 90 * 60_000) / 1000 });
  });

  it("never says that it's over, and goes on with what comes after a cancellation", () => {
    const { look } = watch();
    look(storm("NEW", 0, 60, HERE));
    expect(look(storm("CAN", 30, 60, HERE)).changes).toEqual([]);
    expect(look(storm("EXT", 30, 90, [-97.45, 35.1, -97.2, 35.4])).changes[0]!.small).toContain(east);
  });

  it("leaves the squares to the news where there is some", () => {
    const { look } = watch();
    look(storm("NEW", 0, 60, HERE));
    const worse = look(storm("CON", 10, 60, [-97.45, 35.1, -97.2, 35.4], { description: "THIS IS A TORNADO EMERGENCY FOR NORMAN." }));
    expect(worse.news).toMatchObject([{ why: "worse" }]);
    expect(worse.news[0]!.small).toContain(east);
    expect(worse.changes).toEqual([]);
    const both = look(storm("EXT", 20, 90, HERE, { description: "THIS IS A TORNADO EMERGENCY FOR NORMAN." }));
    expect(both.news[0]!.small).toContain(west);
    expect(both.changes[0]!.small).toContain(east);
    expect(both.changes[0]!.small.filter((x) => both.news[0]!.small!.includes(x))).toEqual([]);
  });

  it("goes by each zone where there's no shape", () => {
    const { look } = watch();
    const zones = (...codes: string[]) => ({ event: "Winter Storm Warning", affectedZones: codes.map((c) => `https://api.weather.gov/zones/forecast/${c}`), parameters: { VTEC: ["/O.CON.KOUN.WS.W.0003.260520T2100Z-260521T2100Z/"] } }) as Partial<NwsMessage["properties"]>;
    // Two messages of one warning, with two ends.
    look(storm("NEW", 0, 600, null, zones("OKZ001")), storm("NEW", 0, 900, null, zones("OKZ002")));
    expect(look(storm("CON", 20, 600, null, zones("OKZ001")), storm("CON", 20, 900, null, zones("OKZ002")))).toEqual({ news: [], changes: [] });
    expect(look(storm("CAN", 30, 600, null, { ...zones("OKZ001"), messageType: "Cancel" })).changes).toEqual([]);
    expect(look(storm("EXT", 30, 990, null, zones("OKZ002"))).changes).toMatchObject([{ why: "changed", codes: ["forecast/OKZ002"] }]);
  });
});

describe("cutNews", () => {
  it("keeps what is there of an area too long for one message", () => {
    const codes = Array.from({ length: 700 }, (_, i) => `forecast/OKZ${String(i).padStart(3, "0")}`);
    const m = storm("NEW", 0, 600, null, { event: "Winter Storm Warning", affectedZones: codes.map((c) => `https://api.weather.gov/zones/${c}`) });
    const n = { m, event: "e", level: 0, ends: NOW + 1 };
    expect(JSON.parse(packNews(n, NOW))).toMatchObject({ p: 1 });
    expect(JSON.parse(cutNews(n, NOW, ["1:1"], (c) => c.endsWith("007")))).toMatchObject({ z: ["OKZ007"] });
  });
});

describe("a browser's registration", () => {
  const { p256dh, auth } = phoneKeys();
  const read = (endpoint: string, squares = ["135:-325:7"]) => readRegistration({ endpoint, p256dh, auth, squares, kinds: 511, level: 1 });
  const token = "QGuQyavXutnMH-_x9RBAOJCUbJQbHqwPFkZs";

  it.each([
    `https://web.push.apple.com/${token}`,
    `https://fcm.googleapis.com/fcm/send/${token}:APA91b`,
    `https://fcm.googleapis.com/wp/${token}:APA91b`,
    `https://updates.push.services.mozilla.com/wpush/v2/${token}==`,
    `https://wns2-by3p.notify.windows.com/w/?token=BQYAAAB%2f${token}`,
  ])("takes %s", (endpoint) => expect(read(endpoint)).toMatchObject({ endpoint, squares: ["135:-325:7"] }));

  it.each([
    `http://web.push.apple.com/${token}`,
    `https://web.push.apple.com:8443/${token}`,
    `https://web.push.apple.com.example.com/${token}`,
    `https://evilpush.apple.com/${token}`,
    `https://user@web.push.apple.com/${token}`,
    `https://web.push.apple.com/${token}?to=1`,
    `https://web.push.apple.com/../${token}`,
    `https://example.notify.windows.com.evil.com/w/?token=${token}`,
    `https://127.0.0.1/${token}`,
    "https://localhost/wpush/v2/aaaaaaaaaaaaaaa",
  ])("refuses %s", (endpoint) => expect(read(endpoint)).toBeNull());

  it("isn't mixed up with the Android app's", () => {
    expect(read(`https://web.push.apple.com/${token}`, ["135:-325"])).toBeNull();
    expect(read(`https://fcm.googleapis.com/fcm/send/${token}`, ["135:-325", "135:-325:7"])).toBeNull();
    expect(read(`https://fcm.googleapis.com/wp/${token}`, ["135:-325"])).toBeNull();
  });
});

describe("pushWeb", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is off until everything is switched on", () => {
    const keys = { PUSH_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", PUSH_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" };
    expect(pushWeb({})).toBe(false);
    expect(pushWeb({ PUSH_WEB: "on", PUSH_WATCH: "send" })).toBe(false);
    expect(pushWeb({ ...keys, PUSH_WATCH: "send" })).toBe(false);
    expect(pushWeb({ ...keys, PUSH_WEB: "on", PUSH_WATCH: "record" })).toBe(false);
    expect(pushWeb({ ...keys, PUSH_WEB: "on", PUSH_WATCH: "send", VERCEL: "1" })).toBe(false);
    expect(pushWeb({ ...keys, PUSH_WEB: "on", PUSH_WATCH: "send" })).toBe(true);
  });
});
