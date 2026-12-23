import type { Translator } from "./i18n/core";
import type { PlaceKind, StormPlace } from "./places/places";

/** What each kind of place is called. */
export const PLACE_KINDS: Record<Exclude<PlaceKind, "hospital">, { one: string; many: string }> = {
  airport: { one: "Public airport", many: "Public airports" },
  school: { one: "School", many: "Schools" },
  care: { one: "Nursing or assisted living home", many: "Nursing and assisted living homes" },
  mobileHomes: { one: "Mobile home park", many: "Mobile home parks" },
};

/** A place by its name, or by what it is where the list has none. */
export const placeTitle = (p: StormPlace, t: Translator) => p.name ?? t(PLACE_KINDS[p.kind as keyof typeof PLACE_KINDS].one);
