/**
 * National Weather Service bulletins, as offices send them, carry lines for machines: the header, the county codes,
 * the warning's own code ("/O.NEW.KPAH.TO.W.0038…/"), the outline's corners, the storm's position and the writer's
 * initials. Live warnings come without them, but for the product's name at the top ("TORAKQ"). Only for showing: what reads those lines (the
 * storm's motion, for one) needs the bulletin as it was sent.
 */

const HEADER = /^[A-Z]{4}\d{2} [A-Z]{4} \d{6}(?: [A-Z]{3})?$/;
/** A live text that begins with the product's name, on a line of its own. */
const NAME = /^[A-Z]{3}[A-Z0-9]{3}\s*\n\s*\n/;
const VTEC = /^\/(?:[OTEX]\.[A-Z]{3}\.|[A-Z0-9]{5}\.[0-9UN]\.)[^\s/]+\/$/;
/** "KYC083-110415-", "ARC045-051-053-": counties or zones, then until when. */
const COUNTIES = /^[A-Z]{2}[CZ](?:\d{3}|ALL)[->]/;
const COUNTIES_MORE = /^(?:(?:[A-Z]{2}[CZ])?(?:\d{3}|\d{6}|ALL)[->])+$/;
const COUNTIES_END = /(?:^|-)\d{6}-$/;
const POSITIONS = /^(?:LAT\.\.\.LON|TIME\.\.\.MOT\.\.\.LOC)\b/;
const NUMBERS = /^\d{4,8}(?:\s+\d{4,8})*$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;

/** The bulletin without its lines for machines. Every line in words stays, and a text without such lines comes back as it is. */
export function withoutCodes(text: string): string {
  const lines = text.replace(/\r/g, "").replace(CONTROL, "").replace(NAME, "").split("\n");
  const drop = new Set<number>();
  const header = lines.slice(0, 6).findIndex((l) => HEADER.test(l.trim()));
  if (header >= 0) {
    // Above it at most the sending number; under it the product's name ("TORPAH").
    for (let i = 0; i <= header; i++) drop.add(i);
    if (/^[A-Z0-9]{4,6}$/.test(lines[header + 1]?.trim() ?? "")) drop.add(header + 1);
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (l === "&&" || l === "$$" || VTEC.test(l)) drop.add(i);
    else if (COUNTIES.test(l) && COUNTIES_MORE.test(l)) {
      let end = i;
      while (!COUNTIES_END.test(lines[end]!.trim()) && COUNTIES_MORE.test(lines[end + 1]?.trim() ?? "")) end++;
      if (!COUNTIES_END.test(lines[end]!.trim())) continue;
      for (; i <= end; i++) drop.add(i);
      i--;
    } else if (POSITIONS.test(l)) {
      drop.add(i);
      while (NUMBERS.test(lines[i + 1]?.trim() ?? "")) drop.add(++i);
    }
  }
  // After the last end mark only the writer's initials follow.
  const last = lines.findLastIndex((l) => l.trim() === "$$");
  if (last >= 0) {
    const rest = lines.slice(last + 1).filter((l) => l.trim());
    if (rest.length <= 1 && rest.every((l) => /^[\w./-]{1,20}$/.test(l.trim()))) for (let i = last + 1; i < lines.length; i++) drop.add(i);
  }
  if (!drop.size) return text.replace(/\r/g, "").replace(NAME, "");
  return lines
    .filter((_, i) => !drop.has(i))
    .join("\n")
    .replace(/\n(?:[^\S\n]*\n){2,}/g, "\n\n")
    .trim();
}

/**
 * Where only the first lines show: a bulletin from its headline on ("...TORNADO EMERGENCY FOR Mayfield...") or from
 * what was seen, past the office and the time, which stand above it. A part that ends the warning somewhere
 * ("…IS CANCELLED FOR…") doesn't come first while another part says where it goes on.
 */
export function firstWords(text: string): string {
  const lines = text.split("\n");
  if (!NAME.test(text.replace(/\r/g, "")) && !lines.slice(0, 6).some((l) => HEADER.test(l.trim()))) return withoutCodes(text);
  const parts = text.split(/^\$\$[^\S\n]*$/m).filter((p) => /^\/[OTEX]\.[A-Z]{3}\./m.test(p));
  const part = withoutCodes(parts.find((p) => !/^\/[OTEX]\.(?:CAN|EXP)\./m.test(p)) ?? parts[0] ?? text);
  const at = [/^\.\.\.\s*\S/m, /^(?:\* )?At \d{3,4} [AP]M/im].map((re) => part.search(re)).find((i) => i >= 0);
  return at ? part.slice(at) : part;
}
