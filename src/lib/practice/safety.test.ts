/**
 * The rules of the practice warning. Each is kept by how the code is built; these tests hold it to that. What only shows
 * on a screen (the real warning that takes its place, the way out, the restart) is tried in a browser too.
 *
 *  1. Nobody can take it for real: the word PRACTICE is on every screen, in a look of its own, and first in all that is said.
 *  2. Nothing of it leaves the device or gets among the real warnings; the alert engine doesn't know of it.
 *  3. It can't run beside a real warning, nor when it isn't known whether there is one (real-warnings.test.ts).
 *  4. It never starts by itself, and nothing of it stays.
 *  5. It says what it is: which storm, that it's moved, that real times differ; no deaths told as a thrill.
 *  6. There's a quiet version, a sentence before it starts, and a way out on every screen.
 *  7. A real warning that ends it says that it's real, without the practice's look.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import { PRACTICE } from "../i18n/es/practice";
import { ADVICE, BOTH_ADVICE } from "../warning-advice";
import { shortFor, staysIn, stepsFor } from "./homes";
import { sayAt, spoken } from "./timeline";

const src = path.resolve(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(path.join(src, f), "utf8");
const all = (readdirSync(src, { recursive: true }) as string[]).map((f) => f.split(path.sep).join("/")).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f));
const OWN = all.filter((f) => /^(lib|components)\/practice\//.test(f));
const HOST = "components/alerts/practice-host.tsx";
const NOTICE = "components/alerts/real-notice.tsx";
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
const code = (f: string) => withoutComments(read(f));

/** The files of ours a file imports, from the src folder on, and packages by their name. */
function imports(f: string): string[] {
  return [...code(f).matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map(([, to]) => {
    const own = to!.startsWith("@/") ? to!.slice(2) : to!.startsWith(".") ? path.posix.join(path.posix.dirname(f), to!) : null;
    return own ?? to!;
  });
}

/** Everything the practice's own code may use. Not a list of what's forbidden: whatever is new has to be looked at. */
const MAY_USE = new Set([
  "react", "geojson", "maplibre-gl",
  "lib/geo", "lib/utils", "lib/i18n/core", "lib/i18n/use-t",
  // The reviewed words on what to do. They're only text.
  "lib/warning-advice",
  // The map and what lies on it, which only draw.
  "components/map/map-view", "components/map/layers/use-geojson-source", "components/map/layers/user-marker",
]);

describe("2. nothing of the practice gets out", () => {
  it("has files to look at", () => expect(OWN.length).toBeGreaterThanOrEqual(7));

  it.each(OWN)("%s uses nothing that could tell anyone", (f) => {
    expect(imports(f).filter((i) => !MAY_USE.has(i) && !OWN.includes(`${i}.ts`) && !OWN.includes(`${i}.tsx`))).toEqual([]);
  });

  it.each(OWN)("%s has no way of its own to send, share, notify or keep anything", (f) => {
    const ways = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|Notification|showNotification|serviceWorker|localStorage|sessionStorage|indexedDB|caches|cookie|BroadcastChannel|postMessage|clipboard|toDataURL|toBlob|captureStream|useQuery|useQueryClient|useAppStore|useAlertsStore|navigator|history|location\.(href|assign|replace|hash|search)|process)\b|\bnew (Audio|AudioContext)\b|<(audio|video)\b/;
    expect(code(f).match(ways)?.[0]).toBeUndefined();
  });

  it("is known to the page that opens it and to nobody else", () => {
    const users = all.filter((f) => !OWN.includes(f) && imports(f).some((i) => /^(lib|components)\/practice\//.test(i)));
    expect(users).toEqual([HOST]);
    expect(all.filter((f) => imports(f).some((i) => i.endsWith("practice-host")))).toEqual(["components/alerts/alerts-settings.tsx"]);
  });

  it("gets one word about the real warnings, and gives them nothing", () => {
    const host = code(HOST);
    expect(host).toContain('clear={check.kind === "unknown" && online ? "unanswered" : check.kind}');
    // Long warnings by name: drawn by the real side, and said to be real. In two places only. Before the start; and on the
    // result page, because one that came during the practice didn't end it, and that's the first screen without the storm.
    expect(host).toContain("beside={<RealBeside");
    expect(code("components/practice/practice.tsx").match(/\{beside\}/g)).toHaveLength(3);
    expect(code(NOTICE)).toContain('t("This is real, and in effect now")');
    // And whether going to a basement or out of the house has to be left out of the exercise.
    expect(host).toContain("const { flood, outside } = cautions(more.beside);");
    // What goes the other way, to where the real warnings are read: how old an answer may be, and the place of a real
    // warning that's on the screen, which is asked for until it's over. Nothing that tells of the practice itself.
    const given = [...host.matchAll(/useRealWarnings\(([^)]*)\)/g)].map((m) => m[1]!);
    expect(given).toHaveLength(1);
    expect((given[0]!.match(/[A-Za-z_]+/g) ?? []).filter((w) => !["running", "GO_ON_MS", "START_MS", "real", "place"].includes(w))).toEqual([]);
    expect(host).not.toMatch(/setQueryData|setState|\.notify|useAlertsStore/);
  });

  it("isn't known to what reads the real warnings, to the engine or to the notifications", () => {
    for (const f of ["hooks/use-real-warnings.ts", "lib/real-warnings.ts", "hooks/queries.ts", "components/alerts/alert-watcher.tsx", ...all.filter((f) => f.startsWith("lib/alerting/"))]) expect(code(f), f).not.toMatch(/practice(?!\\\/demo)/i);
  });
});

describe("1. nobody can take it for real", () => {
  const frame = code("components/practice/frame.tsx");
  const practice = code("components/practice/practice.tsx");

  it("draws every screen inside the one frame, which has the word above, below, in its name and in the tab's title", () => {
    expect(practice.match(/<PracticeFrame\b/g)).toHaveLength(1);
    // The component has one way out, and that is the frame.
    const component = practice.slice(practice.indexOf("export function Practice("), practice.indexOf("function Warning("));
    expect(component.match(/^ {2}return \(/gm)).toHaveLength(1);
    expect(component).toMatch(/^ {2}return \(\s*<PracticeFrame/m);
    expect(component).not.toMatch(/createPortal|return null/);
    expect(frame).toMatch(/<h1[^>]*>\s*\{t\("PRACTICE"\)\}/);
    expect(frame).toMatch(/<footer[\s\S]*\{title\}[\s\S]*<\/footer>/);
    expect(frame).toMatch(/const title = `\$\{t\("PRACTICE"\)\}: \$\{t\("not a real warning"\)\}`/);
    expect(frame).toContain("document.title = title");
    expect(frame).toContain("aria-label={title}");
    expect(code("components/practice/practice-map.tsx")).toContain('{t("PRACTICE")}');
  });

  it("has a look of its own that isn't only a color, and nothing of a real warning's", () => {
    expect(frame.match(/practice-stripes/g)!.length).toBeGreaterThanOrEqual(2);
    for (const f of OWN) expect(code(f), f).not.toMatch(/on-warn|on-urgent|bg-warn|warn-ink|bg-urgent|nogo|Siren|WarningSlab|hazardColor|#c8102e|#ff0000/i);
  });

  it("says the word first, in English and Spanish, whatever there is to say", () => {
    for (const [lang, word] of [["en", /^Practice, not a real warning\. ./], ["es", /^Simulacro, no es un aviso real\. ./]] as const) {
      const t = translator(lang);
      for (let storm = 0; storm <= 15 * 60_000; storm += 5_000)
        for (const safe of [false, true]) for (const quiet of [false, true]) expect(spoken(t, sayAt(storm, { safe, quiet, t }).line)).toMatch(word);
    }
    // And there's no other way to a screen reader or the voice.
    expect(frame).toMatch(/aria-live="assertive"[^>]*>\s*\{say && spoken\(t, say\)\}/);
    const voice = code("components/practice/voice.ts");
    expect(voice.match(/new SpeechSynthesisUtterance\([^)]*\)/g)).toEqual(["new SpeechSynthesisUtterance(spoken(t, line)"]);
    expect(OWN.filter((f) => /SpeechSynthesis|speechSynthesis/.test(code(f)))).toEqual(["components/practice/voice.ts"]);
    expect(practice).not.toMatch(/role="alert"|aria-live/);
  });

  it("calls the warning on the screen a practice one", () => {
    expect(practice).toContain('t("Practice tornado warning for {place}"');
    expect(PRACTICE["Practice tornado warning"]).toMatch(/^Simulacro/);
    expect(PRACTICE.PRACTICE).toBe("SIMULACRO");
  });

  it("makes no sound but a voice that is on the device", () => {
    expect(code("components/practice/voice.ts")).toContain("v.localService");
    for (const f of OWN) expect(code(f), f).not.toMatch(/vibrate|oscillator|\.mp3|\.wav|\.ogg/i);
  });
});

describe("4. it starts by a tap and leaves nothing", () => {
  const settings = code("components/alerts/alerts-settings.tsx");
  it("opens by the button alone, closed at first", () => {
    const panel = settings.slice(settings.indexOf("function PracticePanel"), settings.indexOf("export function AlertsSettings"));
    expect(panel).toContain('("closed")');
    expect(panel.match(/setState\("open"\)/g)).toHaveLength(1);
    expect(panel).toContain('onClick={() => setState("open")}');
    expect(panel).not.toMatch(/useEffect|useSearchParams|location/);
  });
  it("starts by a second tap alone", () => {
    const practice = code("components/practice/practice.tsx");
    expect(practice.match(/\bstart\(\)/g)).toHaveLength(1);
    expect(practice).toContain("onClick={() => void start()}");
    expect(practice).toMatch(/const may = await ask\(\);[\s\S]*if \(!may\) return;[\s\S]*setRun\(/);
  });
  it("ends when the page is left, and is only loaded when it's opened", () => {
    expect(code(HOST)).toContain('addEventListener("pagehide", leave)');
    // Not next/dynamic: a file that doesn't come would take the page and its warnings down (ui/later.test.ts).
    expect(settings.match(/practice-host"/g)).toHaveLength(1);
    expect(settings).toContain('const practiceHost = () => import("./practice-host")');
    expect(settings).toContain('<LayerPart load={practiceHost} on={state !== "closed"}');
  });
});

describe("5 and 6. it says what it is, and lets people out", () => {
  const practice = code("components/practice/practice.tsx");
  it("names the storm and says that it's moved, before and during", () => {
    expect(practice).toContain("The tornado crossed Andover, Kansas, on April 29, 2022.");
    expect(practice).toContain("This is not a forecast, and none of it is happening now.");
    expect(practice).toContain("Practice: the radar of a storm in 2022, moved here from Andover, Kansas");
    expect(practice).toContain("A real warning can leave you a few minutes, or no time at all");
  });
  it("shows no clock time or date while the storm comes: they'd stand beside the word now", () => {
    const warning = practice.slice(practice.indexOf("function Warning("), practice.indexOf("export const LOOK_AROUND"));
    expect(warning).not.toMatch(/April|\d{1,2}:\d\d|toLocale|Intl|new Date|\.at\b/);
    expect(code("lib/practice/timeline.ts")).not.toMatch(/April|toLocale|Intl|new Date/);
  });
  it("neither praises nor blames, whatever the time", () => {
    for (const word of [/well done|great|good job|too slow|faster next|in time\b|should have|needed to/i]) expect(practice.slice(practice.indexOf("function Results("))).not.toMatch(word);
  });
  it("has the steps of a real warning, word for word, and the one for a mobile home first there", () => {
    expect(stepsFor("house")).toBe(ADVICE.tornado.steps);
    expect(stepsFor("mobile")[0]!.id).toBe("outside");
    expect(new Set(stepsFor("mobile"))).toEqual(new Set(ADVICE.tornado.steps));
    expect(shortFor("house")).toBe(ADVICE.tornado.short);
    expect(shortFor("mobile")).not.toMatch(/inside room|basement/);
    expect(practice).toContain("t(ADVICE.tornado.action)");
    expect(practice).toContain("stepsFor(run.home, flood).map(");
  });
  it("sends nobody to a basement while a real flood warning is in effect, in any home", () => {
    for (const home of ["house", "upstairs", "mobile"] as const) {
      expect(shortFor(home, true)).not.toMatch(/^Go to a basement|safe room/);
      expect(stepsFor(home, true)).toHaveLength(BOTH_ADVICE.steps.length);
      for (const s of stepsFor(home, true)) expect(s.text).not.toMatch(/Go to a basement/);
    }
    expect(shortFor("house", true)).toBe(BOTH_ADVICE.tornadoLeads);
    expect(stepsFor("mobile", true)[0]!.id).toBe("outside");
    // Before the start, while it runs and at the end.
    expect(practice.match(/<Careful /g)).toHaveLength(3);
  });
  it("sends nobody out of a mobile home into weather that isn't safe, in no word it says", () => {
    expect(staysIn("mobile", true)).toBe(true);
    expect([staysIn("mobile", false), staysIn("house", true), staysIn("upstairs", true)]).toEqual([false, false, false]);
    const t = translator("en");
    for (let storm = 0; storm <= 15 * 60_000; storm += 5_000)
      for (const safe of [false, true]) for (const quiet of [false, true]) expect(sayAt(storm, { safe, quiet, stay: true, t }).line).not.toMatch(/Go to|Take cover|in your safe place/);
    expect(practice).toContain("sayAt(storm, { safe: took != null, quiet: run.quiet, stay, t })");
  });
  it("tells no numbers of dead or hurt", () => {
    for (const text of Object.entries(PRACTICE).flat()) expect(text).not.toMatch(/\d+ (people|persons|dead|deaths|killed|injur|personas|muert|herid)/i);
  });
  it("has a sentence before it starts and a way out in the frame of every screen", () => {
    expect(practice).toContain("If you have lived through a tornado, this may bring it back.");
    const frame = code("components/practice/frame.tsx");
    expect(frame).toMatch(/<header[\s\S]*onClick=\{onStop\}[\s\S]*<\/header>/);
    expect(frame).toMatch(/onCancel=\{[\s\S]*onStop\(\)/);
  });
  it("counts nothing down and says nothing aloud in the quiet version", () => {
    const t = translator("en");
    const lines = new Set<string>();
    for (let storm = 0; storm <= 15 * 60_000; storm += 1_000) lines.add(sayAt(storm, { safe: false, quiet: true, t }).line);
    expect([...lines].join(" ")).not.toMatch(/\d|minute/);
    expect(practice).toContain('run.quiet ? t("The tornado is on its way.")');
    expect(practice).toMatch(/const aloud = run != null && !run\.quiet/);
  });
});

describe("7. a real warning is shown as real", () => {
  const notice = code(NOTICE);
  it("says so first, without the practice's look", () => {
    expect(notice).toMatch(/<h1[\s\S]*?\{over \? t\("This was real"\) : t\("This is real"\)\}/);
    expect(notice).not.toMatch(/on-practice|practice-stripes|PRACTICE|PracticeFrame/);
  });
  it("takes the practice's place, and nothing brings the practice back", () => {
    const host = code(HOST);
    expect(host.indexOf("if (real) {")).toBeGreaterThan(0);
    expect(host.indexOf("if (real) {")).toBeLessThan(host.indexOf("<Practice\n"));
    expect(host).not.toContain("setReal(null)");
  });
  it("says where to go in the sentences of the app's red bar", () => {
    expect(notice).toContain("bothAdvice(alert, others, t)?.text ?? creditLine(shortInstruction(alert, t, others), t)");
    expect(notice).toContain('kind === "other"');
  });
  it("takes no press and no Escape that was meant for the practice", () => {
    const screen = notice.slice(notice.indexOf("export function RealNotice"));
    expect(screen.match(/onClick=\{ifMeant\(/g)).toHaveLength(2);
    expect(screen.match(/onClick=/g)).toHaveLength(2);
    expect(screen).toMatch(/onCancel=[\s\S]*?ifMeant\(onClose\)\(\)/);
  });
});
