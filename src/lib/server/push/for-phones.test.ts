import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALERT_CATEGORIES } from "../../alerting/types";
import { PUBLIC_APP_URL } from "../../platform";
import { ALL_KINDS, noteNews, packNews, readMessage, type NwsMessage } from "./news";
import { squareAt, within } from "./squares";
import list from "./testing/for-phones.json";
import { phoneKeys } from "./testing/phone";

const phone = phoneKeys(list.phone.private, list.phone.secret);
const java = (name: string) => readFileSync(path.resolve(import.meta.dirname, `../../../../android/app/src/main/java/io/github/kingcreeper531/stormcentral/${name}.java`), "utf8");

/** A made-up outline is kept as its circle. */
function whole(from: unknown): NwsMessage {
  const f = from as NwsMessage & { geometry: { circle?: [number, number, number, number] } | null };
  if (!f.geometry?.circle) return f;
  const [lat, lon, size, corners] = f.geometry.circle;
  const ring = Array.from({ length: corners }, (_, i) => [lon + size * Math.cos((i / corners) * 2 * Math.PI), lat + size * Math.sin((i / corners) * 2 * Math.PI)]);
  return { ...f, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]!]] } as NwsMessage["geometry"] };
}

// The app is held to the same list in PushMessageTest.java, so that neither side can change what's agreed alone.
describe("messages for phones", () => {
  it.each(list.warnings)("says $name in the form the app reads", ({ from, at, text, covers, not }) => {
    const m = readMessage(whole(from), at);
    expect(m.over).toBe(false);
    expect(JSON.parse(packNews(noteNews({}, m, at)!, at))).toEqual(JSON.parse(text));
    const inside = (p: unknown) => (m.rings ? within(m.rings, ...(p as [number, number])) : m.codes.some((c) => p === (c.startsWith("fire/") ? c : c.split("/")[1])));
    expect(covers.map(inside)).toEqual(covers.map(() => true));
    expect(not.map(inside)).toEqual(not.map(() => false));
  });

  it("encrypts them for the app's keys", () => {
    for (const { sealed, text } of [...list.warnings, list.test]) expect(phone.read(Buffer.from(sealed, "base64url"))).toBe(text);
  });

  it("knows the app's groups by the same bits", () => {
    const kinds = /KINDS = \{([^}]+)\}/.exec(java("PushMessage"))![1]!.split(",").map((s) => JSON.parse(s) as string);
    expect(kinds).toEqual(ALERT_CATEGORIES.map((c) => c.id));
    expect(ALL_KINDS).toBe(2 ** kinds.length - 1);
  });

  it("cuts the map into the squares of the list", () => {
    for (const [lat, lon, square] of list.squares) expect(squareAt(lat as number, lon as number)).toBe(square);
  });

  it("is asked at the main address", () => {
    expect(java("PushRegistration")).toContain(`"${PUBLIC_APP_URL}/api/push/"`);
  });
});
