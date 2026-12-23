/**
 * Text that may come from anyone: a layer's code, its name and what its legend
 * says. It's only ever shown as text. What's checked here is that it can't
 * pretend to be something else: no invisible characters or ones that turn the
 * writing around, no letters that only look like ours, and no official words.
 */
import { LIMITS } from "./model";

/** Control characters, lone halves of a character, and those that are invisible or turn the direction of writing. */
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202f\u205f-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]|[\udb40\udb80-\udbff]/;

/** Code as it's kept: one kind of line break, composed letters, no spaces at the ends of lines. */
export const tidyCode = (code: string) =>
  code
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\u00a0]/g, " ")
    .normalize("NFC")
    .replace(/ +$/gm, "")
    .replace(/\n+$/, "\n");

/** The first character that has no place in a layer's code, or -1. */
export const hiddenAt = (code: string) => code.search(HIDDEN);

/** What a name or a legend's text can have: Latin letters (with Spanish accents and the like), digits and plain signs. */
const PLAIN = /^[A-Za-z0-9À-ÖØ-öø-ſ .,:;!?¡¿'’()/%+\-&°±<>=#*·–]*$/;

/**
 * Words that only the weather service (or whoever is in charge) gives out, in
 * English and Spanish. A layer called "Tornado Warning" would be taken for one.
 */
const OFFICIAL = /\b(warnings?|warned|watch(es)?|advisor(y|ies)|emergenc(y|ies)|evacuat\w*|official(ly)?|nws|noaa|national weather service|take (cover|shelter)|avisos?|advertencias?|alertas?|vigilancias?|emergencias?|evacu\w*|oficial(es)?|servicio (nacional|meteorologico)|refugi(o|ese))\b/;
/** The same without spaces between letters, for the words that never turn up inside others. */
const SPACED = /warning|emergenc|advertencia|evacua/;
const LOOKS = new Map([...Object.entries({ "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "5": "s", "7": "t" })]);

export function soundsOfficial(text: string): boolean {
  const bare = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const read = bare.replace(/[013457!]/g, (c) => LOOKS.get(c)!);
  return OFFICIAL.test(bare) || OFFICIAL.test(read) || SPACED.test(read.replace(/[^a-z]/g, ""));
}

export type TextProblem = "long" | "letters" | "official";

/** What's wrong with a layer's name, or a text in its legend. */
export function textProblem(text: string, most: number = LIMITS.name): TextProblem | null {
  return text.length > most ? "long" : !PLAIN.test(text) ? "letters" : soundsOfficial(text) ? "official" : null;
}

/** A layer's name as its code gives it, without reading the rest: for lists and saves. "" when it can't be told. */
export function nameIn(code: string): string {
  const m = /^(?:[ ]*(?:#[^\n]*)?\n)*[ ]*layer[ ]+"([^"\n]*)"/.exec(code.slice(0, LIMITS.code));
  const name = m?.[1]!.trim() ?? "";
  return textProblem(name) ? "" : name;
}
