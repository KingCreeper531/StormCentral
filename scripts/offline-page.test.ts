import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, expect, it } from "vitest";

const HTML = readFileSync("public/offline.html", "utf8");
const [, SCRIPT] = /<script>([\s\S]*)<\/script>/.exec(HTML)!;
const [APP, BACKUP] = ["https://app.stormcentralwx.com", "https://storm-central-pi.vercel.app"];

/** What each address answers its health check with; nothing at all when it isn't here. */
let up: Record<string, { status?: number; body: string }>;
let place: string | null;

/** Runs the page's script with a small stand-in for the browser. `web`: as the service worker shows it, else as the Android app does. */
async function open({ web }: { web: boolean }) {
  const element = () => ({ hidden: false, href: "", textContent: "", dataset: {}, addEventListener: () => {} });
  const parts: Record<string, ReturnType<typeof element>> = { status: element(), backup: element(), nws: element(), retry: element() };
  const went: string[] = [];
  const document = {
    querySelector: (q: string) => (q.includes("sc-web") ? (web ? {} : null) : { content: q.includes("sc-app") ? APP : BACKUP }),
    querySelectorAll: () => [],
    getElementById: (id: string) => parts[id],
    body: { classList: { add: () => {}, remove: () => {} } },
    documentElement: {},
  };
  const store = new Map<string, string>();
  runInNewContext(SCRIPT!, {
    document,
    location: { origin: APP, pathname: "/", search: "", hash: "", replace: (to: string) => went.push(to), reload: () => went.push("reload") },
    navigator: { language: "en" },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
    localStorage: { getItem: () => place },
    window: { addEventListener: () => {} },
    setInterval: () => {},
    performance: { now: () => 30_000 },
    AbortSignal: {},
    fetch: async (url: string) => {
      const answer = up[url.replace(/\/api\/health.*/, "")];
      if (!answer) throw new TypeError("Failed to fetch");
      return new Response(answer.body, { status: answer.status ?? 200 });
    },
    Date, Number, Math, JSON, String, Promise,
  });
  await new Promise((r) => setTimeout(r, 20));
  return { backup: !parts.backup!.hidden, status: parts.status!.textContent, nws: parts.nws!.href, went };
}
const OK = { body: '{"ok":true,"host":"vercel"}' };
/** What Vercel says for an app that's switched off, and Cloudflare for a server that's down. */
const SWITCHED_OFF = { status: 402, body: "Payment required" };
const A_PAGE = { body: "<html>This deployment is paused</html>" };
beforeEach(() => {
  up = {};
  place = null;
});

it("leads to the weather service's warnings, ahead of every button, and for the place where that's known", async () => {
  expect(HTML.indexOf('id="nws"')).toBeGreaterThan(0);
  expect(HTML.indexOf('id="nws"')).toBeLessThan(HTML.indexOf("<button"));
  expect(HTML).toMatch(/<a id="nws"[^>]*href="https:\/\/www\.weather\.gov\/alerts"/);
  place = JSON.stringify({ state: { location: { lat: 35.2226, lon: -97.4395 } } });
  expect((await open({ web: true })).nws).toBe("https://forecast.weather.gov/MapClick.php?lat=35.223&lon=-97.439");
  for (place of [null, "{", '{"state":{}}']) expect((await open({ web: true })).nws).toBe(""); // stays as it's written in the page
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
