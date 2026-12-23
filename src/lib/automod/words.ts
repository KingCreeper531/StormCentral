/**
 * Slurs the auto mod knows, in English and Spanish. Written in ROT13 so nobody reads them by accident here or in a
 * search. Not used by any page: only rules.ts, on the server, and its test.
 */
const rot13 = (s: string) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < "n" ? 13 : -13)));
const list = (words: string) => rot13(words).split(" ");

/** Never anything else: these alone are enough. */
export const SLURS = list(
  "avttre avttn avttnu avttnf avttnm avtyrg snttbg snttvg tbbx jrgonpx ornare enturnq gbjryurnq fnaqavttre wvtnobb cbepuzbaxrl whatyrohaal mvccreurnq genaavrf cnxv zhmmvr cvpxnavaal qnexvrf znevpba znevpbarf fhqnpn wbgb",
);
/** Found inside longer words and names too. */
export const SLUR_STEMS = list("avttre snttbg");
/**
 * Also a name, a car part, a bird or a gap in the clouds: only when said about people (rules.ts has the wording that
 * makes it one).
 */
export const DOUBLE_MEANING = list("xvxr fcvp puvax pbba genaal snt wnc ergneq znevpn znlngr geniryb urro furznyr");
/** Also what keeps a river out: never about people in a text about water. */
export const DAM_WORD = rot13("qlxr");
/** Of the double-meaning ones, those that in the plural are nearly always about people. */
export const SLUR_PLURALS = list("xvxrf fcvpf ergneqf wncf sntf");

/** What the placeholders in examples.ts stand for. */
export const EXAMPLE_WORDS: Record<string, string> = {
  n: rot13("avttre"),
  f: rot13("snttbg"),
  F: rot13("SNTTBG"),
  l: rot13("aytt") + rot13("re"),
  n4: rot13("a") + "1gg" + rot13("re"),
  fzw: rot13("snt") + "\u200b" + rot13("tbg"),
  ncyr: rot13("avtt") + "\u0435" + rot13("e"),
  wb: rot13("jrgonpx"),
  bn: rot13("ornare"),
  rh: rot13("enturnq"),
  ki: rot13("xvxr"),
  gk: rot13("tbbx"),
  niiig: rot13("avvvttttre"),
  jo: rot13("wbgb"),
  ma: rot13("znevp") + "ó" + "n",
  sd: rot13("fhqnpn"),
  ma2: rot13("z") + "4" + rot13("e") + "1" + rot13("p") + "0" + rot13("a"),
};
