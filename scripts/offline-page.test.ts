import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LOCATION } from "../src/store/app-store";

const HTML = readFileSync("public/offline.html", "utf8");
const [, SCRIPT] = /<script>([\s\S]*)<\/script>/.exec(HTML)!;
const [APP, BACKUP] = ["https://app.stormcentralwx.com", "https://storm-central-pi.vercel.app"];

/** What each address answers its health check with; nothing at all when it isn't here. */
let up: Record<string, { status?: number; body: string }>;
let place: string | null;

/** Runs the page's script with a small stand-in for the browser. `web`: as the service worker shows it, else as the Android app does. */
async function open({ web, search = "", byHand = false, slowly = false, then = [] }: { /** What happens afterwards: a tap, or that many seconds go by. */ then?: ("tap" | number)[]; /** The answers take a while: the tap comes while they're on their way. */ slowly?: boolean; web: boolean; /** The address the page stands at. */ search?: string; /** "Try again" is tapped then. */ byHand?: boolean }) {
  const taps: Record<string, () => void> = {};
  const element = (name = "") => ({ hidden: false, href: "", textContent: "", dataset: {}, addEventListener: (_: string, f: () => void) => void (taps[name] = f) });
  const parts: Record<string, ReturnType<typeof element>> = { status: element(), backup: element(), nws: element(), lifeboat: element(), retry: element("retry") };
  const went: string[] = [];
  const document = {
    visibilityState: "visible",
    querySelector: (q: string) => (q.includes("sc-web") ? (web ? {} : null) : { content: q.includes("sc-app") ? APP : BACKUP }),
    querySelectorAll: () => [],
    getElementById: (id: string) => parts[id],
    body: { classList: { add: () => {}, remove: () => {} } },
    documentElement: {},
  };
  const store = new Map<string, string>();
  let now = Date.now();
  let timers: { id: number; at: number; run: () => void; every?: number }[] = [];
  const timer = (every: boolean) => (run: () => void, ms: number) => {
    const id = timers.reduce((most, t) => Math.max(most, t.id), 0) + 1;
    timers.push({ id, at: now + ms, run, ...(every && { every: ms }) });
    return id;
  };
  runInNewContext(SCRIPT!, {
    document,
    location: { origin: APP, pathname: "/", search, hash: "", replace: (to: string) => went.push(to), reload: () => went.push("reload") },
    navigator: { language: "en" },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    localStorage: { getItem: () => place },
    window: { addEventListener: () => {} },
    setInterval: timer(true),
    clearTimeout: (id: number) => (timers = timers.filter((t) => t.id !== id)),
    performance: { now: () => 30_000 },
    AbortSignal: {},
    fetch: async (url: string) => {
      if (slowly) await new Promise((r) => setTimeout(r, 60));
      const answer = up[url.replace(/\/api\/health.*/, "")];
      if (!answer) throw new TypeError("Failed to fetch");
      return new Response(answer.body, { status: answer.status ?? 200 });
    },
    Date: { now: () => now }, Number, Math, JSON, String, Promise, URLSearchParams,
    setTimeout: timer(false),
  });
  await new Promise((r) => setTimeout(r, 20));
  if (byHand) {
    taps.retry!();
    await new Promise((r) => setTimeout(r, slowly ? 120 : 20));
  }
  for (const step of then) {
    if (step === "tap") taps.retry!();
    else
      for (const end = now + step * 1000; now < end; now += 1000) {
        for (const t of timers.filter((t) => t.at <= now)) {
          if (t.every) t.at += t.every;
          else timers = timers.filter((other) => other !== t);
          t.run();
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    await new Promise((r) => setTimeout(r, 5));
  }
  return { backup: !parts.backup!.hidden, status: parts.status!.textContent, nws: parts.nws!.href, lifeboat: parts.lifeboat!.href, went };
}
const OK = { body: '{"ok":true,"host":"vercel"}' };
/** What Vercel says for an app that's switched off, and Cloudflare for a server that's down. */
const SWITCHED_OFF = { status: 402, body: "Payment required" };
const A_PAGE = { body: "<html>This deployment is paused</html>" };
beforeEach(() => {
  up = {};
  place = null;
});

it("leads to the weather service's warnings, ahead of every button", async () => {
  expect(HTML.indexOf('id="nws"')).toBeGreaterThan(0);
  expect(HTML.indexOf('id="nws"')).toBeLessThan(HTML.indexOf("<button"));
  expect(HTML).toMatch(/<a id="nws"[^>]*href="https:\/\/www\.weather\.gov\/alerts"/);
});

describe("the weather service's page", () => {
  const save = (p: object) => (place = JSON.stringify({ state: { location: p } }));
  const at = (lat: string, lon: string) => `https://forecast.weather.gov/MapClick.php?lat=${lat}&lon=${lon}`;
  const TAMPA = "?mode=daily&lat=27.9500&lon=-82.4600&name=Tampa";
  const START = `?mode=daily&lat=${DEFAULT_LOCATION.lat.toFixed(4)}&lon=${DEFAULT_LOCATION.lon.toFixed(4)}&name=Norman`;
  const nws = async (search = "") => (await open({ web: true, search })).nws;

  it("is the one for the place in the address, before the one that's saved", async () => {
    save({ lat: 41.6, lon: -93.6, source: "search" });
    expect([await nws(TAMPA), await nws()]).toEqual([at("27.950", "-82.460"), at("41.600", "-93.600")]);
    for (const wrong of ["?lat=&lon=", "?lat=95&lon=-82", "?lat=x&lon=1", "?lat=27.95"]) expect(await nws(wrong), wrong).toBe(at("41.600", "-93.600"));
  });

  it("and the website's page for when our server is down get the place too", async () => {
    expect((await open({ web: true, search: TAMPA })).lifeboat).toBe("https://www.stormcentralwx.com/lifeboat#27.950,-82.460");
    expect(HTML).toMatch(/<a id="lifeboat" class="primary" href="https:\/\/www\.stormcentralwx\.com\/lifeboat"/);
  });

  it("is never the one for the town that the app starts with and nobody chose, saved or in the address", async () => {
    save(DEFAULT_LOCATION);
    // Left as it's written in the page: the country's.
    expect([await nws(), await nws(START), await nws(TAMPA)]).toEqual(["", "", at("27.950", "-82.460")]);
    // Somebody who does live there.
    save({ ...DEFAULT_LOCATION, source: "search" });
    expect(await nws(START)).toBe(at("35.223", "-97.439"));
  });

  it("is the country's when nothing can be read", async () => {
    for (place of [null, "{", '{"state":{}}', '{"state":{"location":{"lat":"35","lon":null}}}']) expect(await nws()).toBe("");
  });
});

it.each([
  ["switched off", SWITCHED_OFF],
  ["replaced by somebody else's page", A_PAGE],
  ["not well", { body: '{"ok":false}' }],
])("doesn't offer or open a backup that is %s", async (_, answer) => {
  up[BACKUP] = answer;
  for (const web of [true, false]) expect(await open({ web })).toMatchObject({ backup: false, status: "", went: [] });
});

it("offers a backup that works on the website, and opens it in the Android app", async () => {
  up[BACKUP] = OK;
  expect(await open({ web: true })).toMatchObject({ backup: true, status: expect.stringContaining("The backup server is answering"), went: [] });
  expect((await open({ web: false })).went).toEqual([BACKUP]);
});

it("goes back to the app once that is well, and not for Cloudflare's page in its place", async () => {
  up = { "": { status: 521, body: "Web server is down" }, [APP]: { status: 521, body: "Web server is down" } };
  for (const web of [true, false]) expect((await open({ web })).went).toEqual([]);
  up = { "": OK, [APP]: OK };
  expect([(await open({ web: true })).went, (await open({ web: false })).went]).toEqual([["reload"], [APP]]);
});

it("opens the app from the Android app when somebody asks for that, though the check can't be read", async () => {
  // A server from before its answer could be read from here: to this page as if it weren't there.
  up = {};
  expect((await open({ web: false })).went).toEqual([]);
  expect((await open({ web: false, byHand: true })).went).toEqual([APP]);
  up[BACKUP] = OK;
  expect((await open({ web: false, byHand: true })).went.at(-1)).toBe(APP);
  // Tapped while a check is under way: that one doesn't open anything over it, whatever it finds.
  for (up of [{ [APP]: OK, [BACKUP]: OK }, { [BACKUP]: OK }]) expect((await open({ web: false, byHand: true, slowly: true })).went).toEqual([APP]);
  // On the website only the check tells: Cloudflare answers for a server that's down.
  expect((await open({ web: true, byHand: true })).went).toEqual([]);
});

it("leaves the app 20 seconds to come after the last tap in the Android app, not after the first", async () => {
  // The main server is up but slow, so its check fails; the backup's doesn't.
  const taps = async (...then: ("tap" | number)[]) => {
    up = {};
    const page = open({ web: false, then: [2, "tap", ...then] });
    await new Promise((r) => setTimeout(r, 20));
    up[BACKUP] = OK;
    return (await page).went;
  };
  expect(await taps(12, "tap", 18)).toEqual([APP, APP]);
  // It didn't come: the checks go on.
  expect(await taps(12, "tap", 40)).toEqual([APP, APP, BACKUP]);
  expect(await taps(40)).toEqual([APP, BACKUP]);
});
