/**
 * A river gauge's name as people write it. NOAA's list of 13,000 has "NR", "blw" and "@", whole names in capitals, the
 * datum its heights are measured from, and rivers named twice: "Teton River above Teton River abv Hwy 221 bridge".
 * What can't be told for sure stays as it came: "Hood River near Hood River" is right, that town is called so. For the
 * eye only; a warning's gauge is still found by the name as it came (feeds/gauge-post).
 */
const SHORT: readonly (readonly [RegExp, string])[] = [
  [/ ?@ ?/g, " at "],
  [/\b(?:nr|NR|Nr)\b\.?/g, "near"],
  // "Milk River AB" is in Alberta.
  [/\b(?:abv|ABV|Abv|ab|Ab)\b\.?/g, "above"],
  [/\b(?:blw|BLW|Blw|blo|BLO|Blo|bl)\b\.?/g, "below"],
  [/\bRvr\b\.?/g, "River"],
  [/\b(?:Crk|Ck)\b\.?/g, "Creek"],
  [/\bRes(?:v|vr|vo|ervo)?\b\.?(?! Center)/g, "Reservoir"],
  [/ IN (?=[A-Z][a-z])/g, " in "],
  [/\bLk\b\.?/g, "Lake"],
  [/\bMid Fork\b/g, "Middle Fork"],
  [/\b(N|S|E|W|M)\.? F(?:or)?k\b\.?/g, "$1 Fork"],
  [/\bF[Kk]\b\.?/g, "Fork"],
  [/\bgage\b/g, "gauge"],
  // Gage is a town, and a street in Topeka.
  [/\b(Tide|Lower|Upper|Virtual|Stream) Gage\b/g, "$1 Gauge"],
];
const SIDES: Readonly<Record<string, string>> = { N: "North", S: "South", E: "East", W: "West", M: "Middle" };
const SMALL = new Set(["at", "near", "above", "below", "of", "the", "and", "in", "for"]);
/** Capitals that are no shouting. */
const LETTERS = new Set(["AMAFCA", "AMHS", "CSUCI", "EABPL", "EBCI", "GCSNA", "GNSS", "IFLOWS", "IHNC", "LTAA", "MRCA", "MRGO", "NCWRC", "NERR", "NERRS", "NOAA", "NSTL", "RLWD", "RVFD", "SFJPA", "SPRR", "USACE", "USCG", "USGS", "WWTP"]);
const WAY = "at|near|above|below";
const STATE = "A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]";
/** "(in NAVD88)", "(WY-UT-CO)", "(E TX)", "--IFC": for those who keep the list. */
const NOTES = new RegExp(` ?\\((?:(?:in )?(?:MHHW|MLLW|NAVD ?88|NGVD ?29)(?: datum)?|USGS|ALERT|IFC|[Cc]losed(?: Gauge)?|(?:[NSEWC]{1,2}[- ])?(?:${STATE})(?:[-/ ](?:${STATE}))*)\\)|--IFC\\b`, "gi");
const loud = (w: string) => /^([A-Z][A-Z']{3,}|RES|DAM|AVE|BAY|AT|AND|FOR|OF|THE|RUN|PAW)$/.test(w) && !LETTERS.has(w);
const calm = (w: string) => (SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.toLowerCase().replace(/(^|[-/])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/^Mc([a-z])/, (_, c: string) => `Mc${c.toUpperCase()}`));
/** "near Gaston 6WNW", of the last place alone; "near US 281S" is a road. */
const FAR = new RegExp(`\\b(?:at|near) ((?:(?!\\b(?:${WAY})\\b)[A-Za-z'. ])+?)(?<!\\b(?:US|FM|SR|CR|Hwy|HWY|Highway|Route|Road|Rd|No)) ([1-4]?\\d(?:\\.\\d+)?) ?([NESW]{1,3})$`);

export function gaugeName(raw: string): string {
  let s = raw.replace(NOTES, "").trim();
  // Two spaces are where the list has no word: "Guadalupe River  Lake Ranch".
  s = s.replace(/\s{2,}(?!(?:at|near|above|below|\()\b)/gi, ", ").replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/, - /g, " - ").replace(/[ ,]+$/, "");
  const shout = s === s.toUpperCase() && /[A-Z]{4}/.test(s);
  s = s.split(" ").map((w) => (shout ? (/^(?:N|S|E|W|[NS][EW]|US|I|II|III|[A-Z]*\d.*)$/.test(w) || new RegExp(`^(?:${STATE})$`).test(w) ? w : w === "NR" ? "near" : w === "R" ? "River" : calm(w)) : /[()[\]\d]/.test(w) ? w : w.replace(/(?<![A-Za-z'])[A-Z']{2,}(?![A-Za-z'])/g, (x) => (loud(x) ? calm(x) : x)))).join(" ");
  for (const [re, to] of SHORT) s = s.replace(re, to);
  s = s
    .replace(/\b([NSEWM])\.? Fork\b/g, (_, a: string) => `${SIDES[a]} Fork`)
    .replace(new RegExp(`\\b(At|Near|Above|Below)\\b(?=.)`, "g"), (w, _a, at: number) => (at ? w.toLowerCase() : w))
    // "near near", "at At", "near abv": the second says more.
    .replace(new RegExp(`\\b(?:(?:${WAY}) )+(${WAY})\\b`, "g"), "$1")
    .replace(/\b(Creek|River) \1\b/g, "$1")
    .replace(/\b([A-Z][a-z]{3,}) \1 (Rd|Road|St|Street|Ave)\b/g, "$1 $2")
    // "Teton River above Teton River near Choteau", "Stevens Creek, Stevens Creek Reservoir"
    .replace(new RegExp(`^(.+?) (?:${WAY}) \\1(?= (?:${WAY}) )`), "$1")
    .replace(/^(.+?), \1\b/, "$1")
    .replace(/^(.+?) (?:above|below) \1$/, "$1")
    .replace(/^((?:Lake .+?)|.+? (?:Reservoir|Slough|Bypass|Harbor|Bay|Run)) at \1$/, "$1")
    .replace(FAR, (_, place: string, n: string, way: string) => `${n} ${n === "1" ? "mile" : "miles"} ${way} of ${place}`)
    .trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : raw.trim();
}
