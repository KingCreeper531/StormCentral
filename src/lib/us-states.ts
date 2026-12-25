/** The names of the US states and territories the NWS warns for, by the two letters it writes ("Kanawha, WV"). */
export const US_STATES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  PR: "Puerto Rico", VI: "U.S. Virgin Islands", GU: "Guam", MP: "Northern Mariana Islands", AS: "American Samoa",
};

/** Canada's provinces and territories, by the letters Environment Canada writes. */
export const PROVINCES: Readonly<Record<string, string>> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia",
  NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};

/** Longest first, so "West Virginia" is found before "Virginia". */
const BY_LENGTH = Object.values(US_STATES).sort((a, b) => b.length - a.length);

/** The state a phrase ends with: "in southwestern Nebraska" → "Nebraska". */
export const stateAtEnd = (text: string): string | null => BY_LENGTH.find((name) => text.endsWith(name) && !/\w/.test(text.at(-name.length - 1) ?? "")) ?? null;

/** "Culbertson, NE" → "Culbertson, Nebraska": a place as a viewer from anywhere reads it. */
export function fullPlaceName(name: string): string {
  const m = /^(.*\S),\s*([A-Z]{2})$/.exec(name.trim());
  const state = m && US_STATES[m[2]!];
  return state ? `${m[1]}, ${state}` : name.trim();
}
