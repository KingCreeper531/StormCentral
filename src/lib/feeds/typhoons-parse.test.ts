import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { stormTitle } from "./tropical-parse";
import { advisoryStands, parseAdvisories, parseAdvisory } from "./typhoons-parse";

// Advisories as they went out, 2023 to 2026 (without the forecasters' names).
const file = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");
const TEXTS = JSON.parse(file("guam-advisories.json")) as Record<string, string>;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** When it was written, by the local date in the text (Guam is ten hours ahead of UTC). One was sent again three hours later. */
function sentAt(text: string): number {
  const [, clock, half, month, day, year] = /^(\d+) (AM|PM) ChST \w{3} (\w{3}) +(\d+) (\d{4})/im.exec(text)!;
  const hours = (Number(clock!.slice(0, -2)) % 12) + (half!.toUpperCase() === "PM" ? 12 : 0);
  return Date.UTC(Number(year), MONTHS.indexOf(month!), Number(day), hours - 10, Number(clock!.slice(-2)));
}
const read = (key: string) => parseAdvisory(TEXTS[key]!, sentAt(TEXTS[key]!) + 3 * 3_600_000)!;
const title = (key: string) => stormTitle(read(key).classification, read(key).name);

describe("an advisory from Guam", () => {
  it("says where the storm is, how strong and when, in every one of them", () => {
    expect(Object.keys(TEXTS).length).toBeGreaterThanOrEqual(20);
    for (const [key, text] of Object.entries(TEXTS)) {
      const s = read(key);
      expect(s, key).not.toBeNull();
      // In the text a second time, as a sentence.
      const again = /near\s+Latitude\s+([\d.]+)\s+degrees\s+North\s+and\s+Longitude\s+([\d.]+)\s+degrees\s+East/i.exec(text)!;
      expect([s.lat, s.lon], key).toEqual([Number(again[1]), Number(again[2])]);
      expect(s.windKt! * 1.15078, key).toBeGreaterThanOrEqual(20);
      expect(Math.abs(Date.parse(s.advisory!.issued!) - sentAt(text)), key).toBeLessThanOrEqual(key === "retransmitted" ? 3 * 3_600_000 : 75 * 60_000);
      expect(Math.abs(Date.parse(s.updated!) - Date.parse(s.advisory!.issued!)), key).toBeLessThanOrEqual(4 * 3_600_000);
      expect(s.cone ?? s.track ?? s.pastTrack, key).toBeNull();
    }
  });

  it("is read whatever its first line looks like", () => {
    expect(title("glued name")).toBe("Typhoon Bolaven");
    expect(title("retransmitted")).toBe("Tropical Storm Man-yi");
    expect(title("updated")).toBe("Tropical Storm Man-yi");
    expect(title("corrected")).toBe("Typhoon Saudel");
    expect(title("corrected small")).toBe("Tropical Depression Krosa");
    expect(title("special")).toBe("Typhoon Mawar");
    expect(title("letter C")).toBe("Super Typhoon Bavi");
    expect(title("no name")).toBe("Tropical Depression 17W");
    expect(title("no name storm")).toBe("Tropical Storm 11W");
    expect(title("disturbance")).toBe("Tropical Disturbance 28W");
    expect(title("hyphen")).toBe("Tropical Depression Yun-yeung");
    expect(read("special").advisory!.number).toBe("19A");
    // A way nobody has written yet: still a storm, by its number.
    const text = TEXTS["no name"]!.replace(/^Tropical Depression 17W Advisory.*$/m, "Something new");
    expect(stormTitle("", parseAdvisory(text, sentAt(text))!.name)).toBe("Tropical Cyclone 17W");
  });

  it("has storms from the other side of 180°, by the number they had there", () => {
    expect(title("east number typhoon")).toBe("Typhoon Dora");
    expect(read("east number typhoon").id).toBe(read("east number depression").id);
    // The line itself: east of it the longitude counts down again.
    const at = (where: string) => parseAdvisory(TEXTS["east number typhoon"]!.replace(/^Location\.\.\..*$/m, `Location...${where}`), sentAt(TEXTS["east number typhoon"]!))!.lon;
    expect(at("18.0N 179.8E")).toBe(179.8);
    expect(at("18.0N 179.8W")).toBe(-179.8);
  });

  it("follows one that weakens", () => {
    const [typhoon, storm, depression] = ["east number typhoon", "weakens", "east number depression"].map(read);
    expect([typhoon!.label, storm!.label, depression!.label]).toEqual(["TY", "TS", "TD"]);
    expect(typhoon!.windKt!).toBeGreaterThan(storm!.windKt!);
    expect(storm!.windKt!).toBeGreaterThan(depression!.windKt!);
  });

  it("knows Guam's last word on a storm", () => {
    for (const key of ["last", "likely last", "super", "disturbance", "east number depression"]) expect(read(key).guam!.last, key).toBe(true);
    for (const key of ["special", "no name storm", "warnings in effect1", "stationary"]) expect(read(key).guam!.last, key).toBe(false);
  });

  it("keeps the watches and warnings in Guam's own words, also when one is cancelled", () => {
    expect(read("warnings in effect1").guam!.watches).toBe("Typhoon Warning remains in effect for Guam and Rota.");
    expect(read("no name").guam!.watches === null || !/^none/i.test(read("no name").guam!.watches!)).toBe(true);
    expect(read("disturbance").guam!.watches).toBeNull();
    expect(read("stationary").guam!.watches).toBe("A Tropical Storm Warning remains in effect for Alamagan, Pagan and Agrihan.\n\nA Tropical Storm Warning means that tropical storm conditions, including winds of 39 to 73 mph, are occurring or imminent.");
    for (const key of Object.keys(TEXTS)) expect(read(key).guam!.watches ?? "", key).not.toMatch(/SUMMARY|---|Location/);
  });

  it("says that one stands still", () => {
    expect(read("stationary").movement).toEqual({ towardDeg: null, speedMph: 0 });
  });

  it("finds the month its heading doesn't have", () => {
    const text = TEXTS.disturbance!.replace(/PGUM \d{6}/, "PGUM 312330").replace(/^SUMMARY OF.*$/m, "SUMMARY OF 1000 AM CHST...0000 UTC...INFORMATION");
    const s = parseAdvisory(text, Date.parse("2027-01-01T01:00Z"))!;
    expect(s.advisory!.issued).toBe("2026-12-31T23:30:00.000Z");
    expect(s.updated).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("the storms Guam is writing about", () => {
  const two = file("guam-two-storms.txt");
  const now = Date.parse("2026-10-15T10:00Z");

  it("are the newest advisory of each, under the name it has got since", () => {
    const { storms, unread } = parseAdvisories(two, now)!;
    expect(unread).toBe(0);
    expect(storms.map((s) => [stormTitle(s.classification, s.name), s.advisory!.number, s.guam!.last]).sort()).toEqual([
      ["Tropical Depression Champi", "4", false],
      ["Tropical Disturbance 28W", "14", true],
    ]);
  });
  it("leave the list twelve hours after the last word on them", () => {
    const [s] = parseAdvisories(two, now)!.storms;
    expect(advisoryStands(s!, now + 11 * 3_600_000)).toBe(true);
    expect(advisoryStands(s!, now + 12 * 3_600_000)).toBe(false);
    expect(parseAdvisories(two, now + 12 * 3_600_000)).toEqual({ storms: [], unread: 0 });
  });
  it("count an advisory that can't be read, and only the newest under each number", () => {
    const texts = two.split(/(?=^WTPQ\d\d PGUM )/m).filter((x) => x.startsWith("WTPQ"));
    const spoil = (is: (x: string) => boolean) => texts.map((x) => (is(x) ? x.replace(/^Location\.\.\..*$/m, "Location: see the map") : x)).join("\n");
    // Champi's newest: the one before it stays, as of its own time, and the list says that something is amiss.
    const newest = parseAdvisories(spoil((x) => x.startsWith("WTPQ32 PGUM 150924")), now)!;
    expect(newest.unread).toBe(1);
    expect(newest.storms.map((x) => x.advisory!.number).sort()).toEqual(["14", "3A"]);
    // All of that storm's: it's missing, and that is said.
    const all = parseAdvisories(spoil((x) => x.startsWith("WTPQ32")), now)!;
    expect([all.storms.length, all.unread]).toEqual([1, 1]);
    // An older one that a newer has replaced is nobody's loss.
    expect(parseAdvisories(spoil((x) => x.startsWith("WTPQ32 PGUM 142225")), now)!.unread).toBe(0);
    // Without a readable time either.
    expect(parseAdvisories(`${two}\nWTPQ33 PGUM\nTCPPQ3\n\nWritten in a new way\n`, now)!.unread).toBe(1);
  });
  it("are none only when the archive says so: anything else is a fault", () => {
    expect(parseAdvisories("ERROR: Could not Find: TCPPQ1,TCPPQ2,TCPPQ3,TCPPQ4,TCPPQ5\n", now)).toEqual({ storms: [], unread: 0 });
    expect(parseAdvisories("", now)).toBeNull();
    expect(parseAdvisories("<html>Service unavailable</html>", now)).toBeNull();
    expect(parseAdvisories("WTPQ31 PGUM 150924\nTCPPQ1\n\nWritten in a new way\n", now)).toBeNull();
  });
});
