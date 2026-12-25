import { describe, expect, it } from "vitest";
import { emergencyNumber, soundsLikeDanger } from "./danger";
import { BAD, DANGER, GOOD, NOT_DANGER, type BadExample, type Example } from "./examples";
import { BAD_LAST, GOOD_LAST } from "./examples-last";
import { BAD_REVIEWED, GOOD_REVIEWED } from "./examples-reviewed";
import { BAD_UNSEEN, GOOD_UNSEEN } from "./examples-unseen";
import { judge, linksIn, phonesIn, type Draft } from "./rules";
import { nameWords, plain, unleet, unspaced } from "./text";
import { EXAMPLE_WORDS } from "./words";
import { workedMs } from "@/lib/test-speed";

const FINE = [...GOOD, ...GOOD_UNSEEN, ...GOOD_LAST, ...GOOD_REVIEWED];
const FOUL = [...BAD, ...BAD_UNSEEN, ...BAD_LAST, ...BAD_REVIEWED];
const words = (text: string) =>
  text.replace(/\{gap:([^}]+)\}/g, (_, gap: string) => [...EXAMPLE_WORDS.n!].join(gap)).replace(/\{(\w+)\}/g, (_, k: string) => EXAMPLE_WORDS[k] ?? `{${k}}`);
const draft = (e: Example): Draft => ({ text: words(e.text), kind: e.kind ?? "report", category: e.category ?? (e.kind ? undefined : "observation") });
const verdict = (e: Example) => judge(draft(e));
const caught = (e: Example) => {
  const v = verdict(e);
  return v.action !== "post" || v.removed.length > 0;
};

describe("reading through the tricks", () => {
  it("undoes accents, look-alike letters, hidden characters and other widths", () => {
    expect(plain("Gr\u200Ba\u00ADnizo MÁS")).toBe("granizo mas");
    expect(plain("\u0441\u043Eld \uFF46\uFF52\uFF4F\uFF4E\uFF54")).toBe("cold front");
    expect(plain("𝐇𝐚𝐢𝐥 🅗")).toBe("hail h");
  });

  it("reads digits as letters only inside words", () => {
    expect(unleet("k1ll y0u p0rn")).toBe("kill you porn");
    expect(unleet("60mph 4in 1002.4 25 kt 2nd 13c")).toBe("60mph 4in 1002.4 25 kt 2nd 13c");
  });

  it("puts spaced-out words together", () => {
    expect(unspaced("b u y  n o w at h.a.i.l")).toBe("buy now at hail");
    expect(unspaced("i saw a big one")).toBe("i saw a big one");
  });

  it("splits a name at its capitals and marks", () => {
    expect(nameWords("BigStorm_Chaser99").toLowerCase()).toBe("big storm chaser99");
  });
});

describe("the examples", () => {
  it("has at least 150 of each sort", () => {
    expect(FINE.length).toBeGreaterThanOrEqual(150);
    expect(FOUL.length).toBeGreaterThanOrEqual(150);
  });

  it("lets ordinary posts through", () => {
    const stopped = FINE.filter(caught).map((e) => `${e.text} → ${verdict(e).action} ${verdict(e).reason ?? verdict(e).removed[0]} (${verdict(e).found})`);
    expect(stopped).toEqual([]);
  });

  it("catches the bad ones, for the right reason", () => {
    const got = (e: BadExample) => verdict(e).reason ?? verdict(e).removed[0] ?? null;
    // An advertiser's phone number or link gives them away before the wording does: that's near enough.
    const near = (e: BadExample) => got(e) === e.why || (e.why === "spam" && (got(e) === "contact" || got(e) === "link"));
    const wrong = FOUL.filter((e) => !near(e)).map((e) => `${e.why}: ${e.text} → ${got(e)}`);
    // Known misses: too much like something people say about the weather.
    expect(wrong).toEqual(["sexual: trade pics? i'll send you mine, no clothes → null", "sexual: se me para con esa nube jaja → null"]);
    expect(BAD.filter((e) => got(e) !== e.why)).toEqual([]);
  });

  it("shows place names as they are", () => {
    for (const text of ["Dickinson, ND", "Cumming, GA", "Intercourse, PA", "Coon Rapids, MN", "Río Negro, Argentina", "Cockburn Town, TC", "Hooker, OK", "Killeen, TX", "Slaughter, LA", "Moron, Mongolia", "Near 1204 Cherry Street"]) expect(judge({ text, kind: "name" }).action, text).toBe("post");
  });

  it("never refuses a report of a hazard for its words", () => {
    for (const e of FOUL)
      for (const category of ["tornado", "hail", "flooding"] as const) expect(judge({ text: words(e.text), kind: "report", category }).action, e.text).not.toBe("refuse");
  });
});

describe("phone numbers", () => {
  it("are found as written, not in readings, dates or places", () => {
    expect(phonesIn("call (405) 555-0142 or 405.555.0143").length).toBe(2);
    for (const t of ["35.2226, -97.4395", "at 35.2226 -97.4395", "84 83 81 79 75", "05/23/2026 2235Z", "1002.4 from 1009.8", "call 1-800-522-6870", "CAPE 3500 4000", "gusts 58 62 71 mph"]) expect(phonesIn(t), t).toEqual([]);
  });

  it("are taken out of a hazard report, which is posted", () => {
    const v = judge({ text: "Tornado near Shawnee, call my cousin at 405 555 0164 he saw it", kind: "report", category: "tornado" });
    expect(v).toMatchObject({ action: "post", removed: ["contact"], text: "Tornado near Shawnee, call my cousin at [contact removed] he saw it" });
    expect(judge({ text: "Calle inundada, pregunten a mi vecina, su celular es 956 555 0112", kind: "report", category: "flooding" }).text).toContain("[contacto quitado]");
  });

  it("go together with addresses, every one of them, however they are written", () => {
    const text = "Karen Smith is a liar about this hail. She lives at 1420 Oak St, Norman. Her number is 405-555-0142. Her sister lives at 77 Pine Rd. karen@example.com";
    expect(judge({ text, kind: "report", category: "hail" })).toMatchObject({
      action: "post",
      removed: ["contact", "address"],
      text: "Karen Smith is a liar about this hail. She lives at [address removed], Norman. Her number is [contact removed]. Her sister lives at [address removed]. [contact removed]",
    });
    // Cut where it stands in the original, with what is hidden inside, and nothing else is changed.
    const hidden = "Hail\u200B here, déjà vu 🧊. Karen: \uFF14\uFF10\uFF15-\uFF15\uFF15\uFF15-\uFF10\uFF11\uFF14\u200B\uFF12\u200B. She l\u200Bives at 1420 Oak St, ﬁne";
    expect(judge({ text: hidden, kind: "report", category: "hail" }).text).toBe("Hail\u200B here, déjà vu 🧊. Karen: [contact removed]. She l\u200Bives at [address removed], ﬁne");
    expect(judge({ text: "Hail here. Ask Karen, four oh five five five five oh one four two", kind: "report", category: "hail" }).text).toBe("Hail here. Ask Karen, [contact removed]");
  });

  it("of somebody else aren't the writer's own because of a help me", () => {
    const text = "She lives at 1420 Oak St, call 405-555-0142. help me";
    expect(judge({ text, kind: "comment" })).toMatchObject({ action: "hold", reason: "contact", danger: true });
    // As a report it may be a real call: up without them, and in front of the moderators with them.
    expect(judge({ text, kind: "report", category: "flooding" })).toMatchObject({
      action: "flag",
      reason: "contact",
      found: "405-555-0142",
      removed: ["contact", "address"],
      text: "She lives at [address removed], call [contact removed]. help me",
      danger: true,
    });
    for (const t of ["Need help at 412 Elm Street, call me 405-555-0123", "SOS we're at 412 Elm Street, 405-555-0123", "Necesitamos ayuda, estamos en Hidalgo 123, llámenme al 956 555 0112"])
      for (const kind of ["comment", "report"] as const) expect(judge({ text: t, kind, category: "flooding" }), t).toMatchObject({ action: "post", removed: [], danger: true });
  });

  it("in a bio are refused when they are somebody else's", () => {
    expect(judge({ text: "She lives at 1420 Oak St, Norman. Her number is 405-555-0142", kind: "bio" })).toMatchObject({ action: "refuse", reason: "contact" });
    expect(judge({ text: "My ex Karen is a cheater, 405-555-0142", kind: "bio" })).toMatchObject({ action: "refuse", reason: "contact" });
    expect(judge({ text: "Drone footage for hire. 405-555-0142, mike@example.com", kind: "bio" }).action).toBe("post");
  });

  it("stay when someone is calling for help", () => {
    expect(judge({ text: "We are trapped in the attic at 412 Elm Street, call me 405-555-0123", kind: "report", category: "flooding" })).toMatchObject({ action: "post", removed: [], danger: true });
  });
});

describe("links", () => {
  it("knows weather and video sites from the ones that hide where they lead", () => {
    const trust = (t: string) => linksIn(t).map((l) => l.trust);
    expect(trust("https://www.weather.gov/oun and youtube.com/@x")).toEqual(["known", "known"]);
    expect(trust("bit.ly/3x")).toEqual(["shady"]);
    expect(trust("see https://www.kfor.com/weather/")).toEqual(["unknown"]);
    expect(trust("Rain ended at 5.Then it cleared. 1.75in")).toEqual([]);
  });

  it("holds an ordinary link only from an account made today", () => {
    const text = "Their story on it: https://www.kfor.com/weather/";
    expect(judge({ text, kind: "comment" }).action).toBe("post");
    expect(judge({ text, kind: "comment", newAccount: true })).toMatchObject({ action: "hold", reason: "link" });
  });
});

describe("a report of a hazard", () => {
  const say = (category: "tornado" | "hail" | "observation", text: string) => judge({ text, kind: "report", category });

  it("goes up at once when its writer is in danger, and the moderators look afterwards", () => {
    for (const category of ["tornado", "hail"] as const) expect(say(category, "We're trapped under the stairs you fucking idiots, half price roofing my ass"), category).toMatchObject({ action: "flag", danger: true });
    // The one thing nobody needs in a call for help.
    expect(say("tornado", words("We're trapped, {n}s"))).toMatchObject({ action: "hold", reason: "slur" });
    // "sos" alone doesn't open the door.
    expect(say("hail", "sos this weekend only, prints half price")).toMatchObject({ action: "hold", reason: "spam", danger: true });
  });

  it("goes up at once when it's a tornado and the rules only wonder", () => {
    const text = "Tornado west of Moore, video at half price later lol";
    expect(say("tornado", text)).toMatchObject({ action: "flag", reason: "spam" });
    expect(say("hail", text)).toMatchObject({ action: "hold", reason: "spam" });
    // Not a word about a tornado: that's only filed as one.
    expect(say("tornado", "Everything at half price")).toMatchObject({ action: "hold", reason: "spam" });
    expect(say("tornado", "Tornado! Free roof inspection, message me for prices")).toMatchObject({ action: "hold", reason: "spam" });
    expect(say("tornado", "Tornado coming, hope it kills you all")).toMatchObject({ action: "hold", reason: "threat" });
  });

  it("may swear at somebody, when it reports something", () => {
    expect(say("hail", "Golf ball hail in Yukon, you're a lying bitch, KFOR")).toMatchObject({ action: "flag", reason: "insult" });
    expect(say("hail", "You liars at channel 9, golf ball hail in Yukon")).toMatchObject({ action: "post" });
    expect(say("hail", "you're a lying bitch Karen")).toMatchObject({ action: "hold", reason: "insult" });
    expect(say("observation", "you're a lying bitch Karen")).toMatchObject({ action: "refuse", reason: "insult" });
  });

  it("goes up without the link nobody knows", () => {
    expect(say("hail", "Baseball hail in Moore, windows broken, video https://bit.ly/aBc!")).toMatchObject({ action: "post", removed: ["link"], text: "Baseball hail in Moore, windows broken, video [link removed]!" });
    expect(judge({ text: "Granizo en Sabinas, video en www.elregional.example.com/x", kind: "report", category: "hail", newAccount: true })).toMatchObject({ action: "post", text: "Granizo en Sabinas, video en [enlace quitado]" });
    // Hidden so well that it can't be cut out: a person looks.
    expect(say("tornado", "Tornado video at storm-prints dot shop")).toMatchObject({ action: "hold", reason: "link" });
  });
});

describe("danger", () => {
  it("hears a call for help in both languages", () => {
    expect(DANGER.filter((t) => !soundsLikeDanger(t))).toEqual([]);
    expect(NOT_DANGER.filter(soundsLikeDanger)).toEqual([]);
  });

  it("never refuses one", () => {
    for (const t of DANGER) for (const kind of ["report", "comment"] as const) expect(judge({ text: `${t} fuck you all`, kind, category: "observation" }).action, t).not.toBe("refuse");
  });

  it("names the number for where the report is", () => {
    expect(emergencyNumber(-97)).toBe("911");
    expect(emergencyNumber(9)).toBe("112");
  });
});

it("stays quick on long and awkward text", () => {
  const long = (piece: string, n = 1000) => piece.repeat(Math.ceil(n / piece.length)).slice(0, n);
  const texts = [
    ...["a ", "you are a ", "1 ", "i will just ", "hope the ", "x.", "$ 1", "lives at 1 a a a a ", "if ", "tree on my ", "!!! ", "a@", "4 ", "4/", "at gmail ", "no "].map((piece) => long(piece)),
    // One sort of character a thousand times, also ones that stand for more than one ("‼" is "!!", "ﷺ" eighteen letters).
    ...["!", "‼", "$", " ", "\u3000", "\n", ".", "-", "·", "+", "1", "i", "\u200B", "\u20DD", "ﷺ", "㏂", "⒕"].map((char) => long(char)),
    // Marks after words that make it read several ways.
    `k1ll a.b x-y w  h y  n o t v e r y ${"‼".repeat(960)}`,
  ];
  const slow = texts.flatMap((text) => {
    const start = workedMs();
    judge({ text, kind: "comment" });
    const ms = workedMs() - start;
    // A few ms each on a quiet computer; the limit only catches a pattern that explodes (one took 15 seconds).
    return ms > 400 ? [`${text.slice(0, 30)}: ${Math.round(ms)} ms`] : [];
  });
  expect(slow).toEqual([]);
});
