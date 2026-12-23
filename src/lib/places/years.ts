/** Written by scripts/build-places.py: don't change it by hand. */
import type { PlaceKind } from "./places";

/** The first and the last year of what is on each list. */
export const LIST_YEARS: Record<PlaceKind, string> = {
  school: "2019–2025",
  care: "2020–2022",
  mobileHomes: "2009–2024",
  airport: "2026",
  hospital: "",
};
