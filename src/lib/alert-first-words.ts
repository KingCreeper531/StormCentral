import { HEADER, NAME, withoutCodes } from "./alert-text";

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
