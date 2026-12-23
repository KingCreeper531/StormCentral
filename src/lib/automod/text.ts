/**
 * A text as the auto mod reads it. People hide words from filters with look-alike letters, digits for letters,
 * characters nobody sees and spaces between letters; each view here undoes some of that. Only ever compared with,
 * never shown or stored.
 */

/** Characters nobody sees: soft hyphens, joiners, direction marks, tag characters, the empty Braille cell. */
const INVISIBLE = /[\u2800\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\u{E0000}-\u{E0FFF}]/gu;

/** Letters of other alphabets that look like Latin ones (what NFKC doesn't already undo). */
const TWINS = new Map<string, string>(
  Object.entries({
    a: "аɑαᴀ",
    b: "ьвβʙ",
    c: "сϲᴄ",
    d: "ԁđɗᴅ",
    e: "еєεɛᴇə",
    f: "ғꜰ",
    g: "ɡɢց",
    h: "һнʜ",
    i: "іıιӏɪ",
    j: "јᴊ",
    k: "кκᴋ",
    l: "łʟ",
    m: "мᴍ",
    n: "пηɴ",
    o: "оοøσᴏ",
    p: "рρᴘ",
    q: "ԛ",
    r: "гʀ",
    s: "ѕꜱ",
    t: "тτᴛ",
    u: "υцᴜ",
    v: "νѵᴠ",
    w: "ԝωшᴡ",
    x: "хχ",
    y: "уүʏ",
    z: "ᴢ",
  }).flatMap(([latin, twins]) => [...twins].map((c): [string, string] => [c, latin])),
);

/** Boxed and flag letters ("🅱", "🇧") by their code point. */
const BOXED: [number, number][] = [
  [0x1f130, 0x1f149],
  [0x1f150, 0x1f169],
  [0x1f170, 0x1f189],
  [0x1f1e6, 0x1f1ff],
];

function twin(char: string): string {
  const known = TWINS.get(char);
  if (known) return known;
  const code = char.codePointAt(0)!;
  if (code < 0x1f130) return char;
  const box = BOXED.find(([from, to]) => code >= from && code <= to);
  return box ? String.fromCharCode(97 + code - box[0]) : char;
}

/** Lower case, without accents, look-alikes or hidden characters: "Маricón" → "maricon". Curly quotes become straight. */
export function plain(text: string): string {
  return [...text.normalize("NFKC").replace(INVISIBLE, "").toLowerCase()]
    .map(twin)
    .join("")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2018\u2019\u02BC\u00B4`]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-");
}

export interface Readable {
  text: string;
  /** Where each character of `text` stands in the original, and at the end the original's length. */
  at: number[];
}

/** Digits of other alphabets by the code point of their zero, and circled ones NFKC leaves alone by their one. */
const OTHER_ZEROS = [0x660, 0x6f0, 0x966];
const OTHER_ONES = [0x2776, 0x2780, 0x278a, 0x24f5];
function digit(char: string): string {
  const code = char.codePointAt(0)!;
  if (code < 0x660) return char;
  const zero = OTHER_ZEROS.find((z) => code >= z && code <= z + 9);
  if (zero !== undefined) return String(code - zero);
  const one = OTHER_ONES.find((o) => code >= o && code <= o + 8);
  return one !== undefined ? String(code - one + 1) : code === 0x24ff ? "0" : char;
}

/**
 * The text as it reads on a screen, in plain characters but with its capitals and accents: "\uFF14\uFF10\uFF15" → "405",
 * hidden characters gone. For finding what has to be cut out of the original (`spanIn`).
 */
export function readable(text: string): Readable {
  let out = "";
  const at: number[] = [];
  let i = 0;
  for (const char of text) {
    const seen = [...char.normalize("NFKC").replace(INVISIBLE, "").replace(/\p{M}/gu, "").replace(/\s/g, " ")].map(digit).join("");
    out += seen;
    for (let k = 0; k < seen.length; k++) at.push(i);
    i += char.length;
  }
  at.push(text.length);
  return { text: out, at };
}

export interface Span {
  from: number;
  to: number;
}

/** The part of the original that a part of its readable text came from, with whatever is hidden inside it. */
export function spanIn(original: string, { at }: Readable, { from, to }: Span): Span {
  const last = at[to - 1]!;
  return { from: at[from]!, to: Math.max(at[to]!, last + (original.codePointAt(last)! > 0xffff ? 2 : 1)) };
}

const DIGIT_LETTERS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "6": "g", "7": "t", "8": "b", "9": "g", "@": "a", $: "s", "!": "i", "|": "i", "+": "t", "€": "e" };

/** Digits and signs standing in for letters, in words that also have letters: "k1ll y0u" → "kill you", but "25 mph" stays. */
export function unleet(text: string): string {
  return text.replace(/[a-z0-9@$!|+€]{2,}/g, (word) => {
    const core = word.replace(/[!+|]+$/, "");
    if (!/[a-z]/.test(core) || !/[0-9@$!|+€]/.test(core)) return word;
    // A number with its unit ("4in", "60mph", "33rd") is what it says.
    if (/^\d+[a-z]{1,4}$/.test(core)) return word;
    // "k1ll" but also "ki11": a 1 after an i is an l.
    return core.replace(/i[1|]+/g, (run) => `i${"l".repeat(run.length - 1)}`).replace(/[^a-z]/g, (c) => DIGIT_LETTERS[c] ?? c) + word.slice(core.length);
  });
}

/** Letters written one by one: "v i a g r a", "k.y.s", "B u y  n o w" (two spaces between words), "k  y  s" (two between letters). */
export function unspaced(text: string): string {
  return text.replace(/(?<![a-z0-9@$])(?:[a-z0-9@$][\s.\-_*,/|+\u00B7\u2022~:;=^]{1,3}){2,}[a-z0-9@$](?![a-z0-9@$])/g, (run) => {
    const words = run.split(/\s{2,}/).map((word) => word.replace(/[^a-z0-9@$]+/g, ""));
    return words.join(words.every((w) => w.length < 2) ? "" : " ");
  });
}

/** Marks between words as spaces: "kill, you", "kill_you". Full stops still end a sentence. */
export const loose = (text: string) => text.replace(/[,;:_*+~|\\/\u00B7\u2022\-]+/g, " ");

/** Marks inside a word taken out: "n.o.t", "wet-back" → "wetback". Addresses of sites are left alone, and so is "KY's". */
export function dense(text: string): string {
  return text
    .split(/(\s+)/)
    .map((word) => (/[/@]|\.[a-z]{2,}$/.test(word) ? word : word.replace(/(?<=[a-z])(?!'(?:s|t|d|m|ll|re|ve)(?![a-z]))[.\-_'~^]+(?=[a-z])/g, "")))
    .join("");
}

/** A name as words: "BigFanXx_99" → "big fan xx 99", as the capitals say. */
export const nameWords = (text: string) =>
  text
    .replace(INVISIBLE, "")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .replace(/[_.\-]+/g, " ");

/** For "is this the same text again": letters and digits only, links as one word. */
export const fingerprint = (text: string) =>
  unleet(plain(text))
    .replace(/https?:\/\/\S+/g, " url ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * For "a moderator let this very text through before": the same, but letters of every alphabet count and links are
 * kept whole, so nobody gets another link past them with the same words. Empty for a text of nothing but emoji, which
 * is then like no other.
 */
export function letThroughPrint(text: string): string {
  const links: string[] = [];
  const words = plain(text).replace(/https?:\/\/\S+/g, (link) => (links.push(link), " "));
  return [unleet(words).replace(/[^\p{L}\p{N}]+/gu, " ").trim(), ...links].filter(Boolean).join(" ");
}

/** Whether the text is Spanish, for the note left where something was taken out. */
export const looksSpanish = (text: string) =>
  /[¿¡ñ]/i.test(text) || (plain(text).match(/\b(?:el|la|los|las|de|en|que|con|por|su|es|esta|un|una|al|se|y|mi|lo|numero|calle)\b/g)?.length ?? 0) > (plain(text).match(/\b(?:the|of|in|on|is|at|and|to|a|it|my|his|her|with)\b/g)?.length ?? 0);
