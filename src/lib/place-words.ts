import type { Translator } from "./i18n/core";
import type { PlaceKind, StormPlace } from "./places/places";

/** What each kind of place is called. */
export const PLACE_KINDS: Record<PlaceKind, { one: string; many: string }> = {
  hospital: { one: "Hospital", many: "Hospitals" },
  emergencyHospital: { one: "Emergency hospital", many: "Emergency hospitals" },
  airport: { one: "Public airport", many: "Public airports" },
  school: { one: "School", many: "Schools" },
  care: { one: "Nursing or assisted living home", many: "Nursing and assisted living homes" },
  mobileHomes: { one: "Mobile home park", many: "Mobile home parks" },
};

/**
 * The kinds with a sign and a switch of their own. Medicare's rural emergency hospitals (an emergency room, no beds) go
 * with the hospitals: who looks for one looks for either.
 */
export type SignKind = Exclude<PlaceKind, "emergencyHospital">;
export const signOf = (kind: PlaceKind): SignKind => (kind === "emergencyHospital" ? "hospital" : kind);

/** Short forms that stay in capitals. */
const CAPITALS = new Set("HS ES MS JHS SHS PS JFK ISD RV MHP MHC LLC LP II III IV VI VII VIII USA US YMCA YWCA STEM NW NE SW SE".split(" "));
const SMALL = new Set("of the and at for in on de del la los las y".split(" "));

/** The lists shout: "MOORE HS" as "Moore HS". A name with any small letter is left as it is. */
export function tidyName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name.replace(/[\p{L}\p{N}.'’]+/gu, (word, at: number) => {
    const bare = word.replace(/\.$/, "");
    // "IS 5" and "P.S. 5" are schools by number.
    if (CAPITALS.has(bare) || /^(\p{L}\.)+\p{L}?$/u.test(word) || (word === "IS" && /^ \d/.test(name.slice(at + 2)))) return word;
    const low = word.toLowerCase();
    if (at > 0 && SMALL.has(low)) return low;
    if (/^\d/.test(low)) return low;
    return low
      .replace(/^\p{L}/u, (c) => c.toUpperCase())
      .replace(/^(Mc|O['’]|D['’])(\p{L})(?=\p{L}{2})/u, (_, start: string, c: string) => start + c.toUpperCase());
  });
}

/** A place by its name, or by what it is where the list has none. */
export const placeTitle = (p: StormPlace, t: Translator) => (p.name ? tidyName(p.name) : t(PLACE_KINDS[p.kind].one));
