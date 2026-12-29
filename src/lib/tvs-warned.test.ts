import { describe, expect, it } from "vitest";
import { destination } from "./geo";
import { paleOnes } from "./tvs-warned";

const NOW = Date.parse("2031-05-04T22:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const cell = { id: "TLX-A3", lat: 35, lon: -97, time: ago(4), small: true as const };
const area = { type: "Polygon" as const, coordinates: [[[-98, 34], [-96, 34], [-96, 36], [-98, 36], [-98, 34]]] };
type Args = Parameters<typeof paleOnes<typeof cell>>;
const pale = ({ alerts = [], seen = [], made = ago(1) }: { alerts?: Args[1]; seen?: Args[2]; made?: string } = {}) => !!paleOnes([cell], alerts, seen, made, NOW)[0]!.pale;

describe("whether the page draws a triangle small that our server calls so", () => {
  it("does when it knows nothing to the contrary, and never another one", () => {
    expect(pale()).toBe(true);
    const others = [{ ...cell, small: undefined }];
    expect(paleOnes(others, [], [], ago(1), NOW)).toBe(others);
  });

  it("doesn't in an old list, or one that doesn't say how old it is", () => {
    expect(pale({ made: ago(5.6) })).toBe(true);
    for (const made of [ago(6.1), ago(17.5), "", "soon"]) expect(pale({ made })).toBe(false);
    expect(paleOnes([cell], [], [], undefined, NOW)[0]!.pale).toBeUndefined();
  });

  it("doesn't in a Tornado Warning, before our server has said so", () => {
    const under = (event: string, source: "nws" | "spotter" = "nws") => pale({ alerts: [{ event, source, geometry: area }] });
    expect(under("Tornado Warning")).toBe(false);
    expect(under("Severe Thunderstorm Warning")).toBe(true);
    expect(under("Tornado Watch")).toBe(true);
    expect(under("Tornado Warning", "spotter")).toBe(true);
  });

  it("doesn't within 10 km and 30 minutes of a tornado somebody reported", () => {
    const [near, far] = [destination(cell, 90, 9), destination(cell, 90, 11)];
    expect(pale({ seen: [{ kind: "tornado", time: ago(3), ...near }] })).toBe(false);
    expect(pale({ seen: [{ kind: "funnel", time: ago(3), ...near }] })).toBe(false);
    expect(pale({ seen: [{ category: "tornado", createdAt: NOW - 60_000, ...near }] })).toBe(false);
    for (const seen of [{ kind: "tornado", time: ago(3), ...far }, { kind: "tornado", time: ago(36), ...near }, { kind: "hail", time: ago(3), ...near }, { category: "hail", createdAt: NOW, ...near }, { category: "tornado", createdAt: NOW, hidden: true, ...near }]) expect(pale({ seen: [seen] })).toBe(true);
  });
});
