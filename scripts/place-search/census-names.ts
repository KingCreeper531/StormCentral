/** The Census Bureau's names as people say them. */

/** "Louisville/Jefferson County metro government (balance)" → "Louisville". */
const SUFFIX = / (?:CDP|city and borough|city|town|village|borough|municipality|corporation|comunidad|zona urbana|urban county|metro government|metropolitan government|consolidated government|unified government|government)$/;

export function censusName(raw: string): { name: string; also: string[] } {
  const balance = / \(balance\)$/.test(raw);
  let name = raw.replace(/ \(balance\)$/, "").replace(SUFFIX, "");
  const also: string[] = [];
  const m = /^(.*\S) \((.+)\)$/.exec(name);
  if (m) {
    name = m[1]!;
    also.push(m[2]!);
  }
  if ((balance && !/ County$/.test(name.replace(/-.*/, ""))) || /-Fayette$/.test(name)) {
    also.push(name);
    name = name.replace(/^(.+?)[-/].*$/, "$1");
  }
  if (name === "Urban Honolulu") name = "Honolulu";
  if (name === "Boise City" && raw === "Boise City city") also.push("Boise");
  return { name, also };
}

/** TIGER shortens the words: "Lk Thunderbird", "Clear Crk Rsvr". */
const LONG: Record<string, string> = {
  Lk: "Lake", Lks: "Lakes", Rsvr: "Reservoir", Res: "Reservoir", Pnd: "Pond", Crk: "Creek", Riv: "River", Mt: "Mount", Is: "Island", Hbr: "Harbor", Cv: "Cove", Sd: "Sound", Snd: "Sound", Inlt: "Inlet", Pt: "Point",
  Frk: "Fork", Br: "Branch", Byu: "Bayou", Chnnl: "Channel", Lgn: "Lagoon", Slu: "Slough", Slgh: "Slough", Bnd: "Bend", N: "North", S: "South", E: "East", W: "West", Lwr: "Lower", Upr: "Upper", Lit: "Little", Mem: "Memorial", Natl: "National", St: "St.", Ft: "Fort", Flt: "Flat", Bsn: "Basin", Spg: "Spring", Spgs: "Springs", Cyn: "Canyon", Str: "Strait", Gulf: "Gulf", Ocn: "Ocean", Pudl: "Puddle",
};
export const waterName = (raw: string) => raw.split(" ").map((w) => (Object.hasOwn(LONG, w) ? LONG[w]! : w)).join(" ");
