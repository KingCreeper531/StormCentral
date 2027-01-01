/**
 * What each page loads before anything else can happen, in KB as it comes over the line (minified and compressed), with
 * a limit. Built here from the source with esbuild, in a few seconds and the same every time. Next and React aren't
 * counted: every page has them, about 125 KB.
 *
 * It counts as the build ships it: a page's own code (`start`) packs as one, and beside it come the files it asks for
 * with its first script (`beside`). What two of those both need and the start doesn't have, the build puts into each of
 * them, so it counts twice. A late part made of a page's own code can so make the page heavier; put it under `beside`
 * when the page asks for it at once.
 *
 * Over the limit? The message lists what's largest. What a tap opens belongs behind import() (hooks/use-dialog-part,
 * hooks/use-part), and what only such a later part needs of a shared file in a file of its own: a file goes along
 * whole. When the page really needs it, raise the limit in the same commit and say why. Well under it?
 * Lower it, so the gain stays.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompressSync } from "node:zlib";
import { build, type BuildOptions, type Metafile, type Plugin } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";

const EVERY_PAGE = ["src/app/providers.tsx"];
/** The home page asks for the open mode's code, and the warnings feed's, with its first script (shell/mode-parts). */
const HOME = [...EVERY_PAGE, "src/components/shell/app-shell.tsx"];
const FEED = "src/lib/feeds/browser.ts";
const SEVERE = "src/components/modes/severe-mode.tsx";
const PAGES = {
  // 0.7 KB on every page keep the last warnings of the places somebody opened, for when there's no connection (dead-zone),
  // and ask less while our server is away (lib/until-there). Neither can be loaded when it's needed: then there's no line.
  // 0.1 KB let the live sky's and the bars' files come late without taking the page down (ui/later, lib/until-there).
  news: { start: [...EVERY_PAGE, "src/app/news/page.tsx"], beside: [], limit: 44.7 },
  // 3 KB of it read and check the looks of themes (lib/addons/look), which the list of themes shows.
  settings: { start: [...EVERY_PAGE, "src/app/settings/page.tsx"], beside: [], limit: 51.9 },
  // 2 KB of it say what is overhead, or was when its radar went silent, and whether a storm's minutes hold (lib/opening, lib/only-rain): the first words, so not later.
  // 0.1 KB says the day of a danger past midnight: "heavy snow from 4 AM" was read as over at 6 AM.
  // Half a KB of it is room: two lines more anywhere in here move the whole by up to 0.25 KB either way, as it packs differently.
  // 0.7 KB add to the first sentence what begins in the night before 9 AM, "freezing rain from 6 AM", and to a storm's page the ice to come.
  // And whether a danger comes again or is only likelier later, by the figure the sentence has: 0.1 KB.
  // 0.4 KB: the hour from which a danger is possible, before the one it's likely from.
  daily: { start: HOME, beside: [FEED, "src/components/modes/daily-mode.tsx"], limit: 121.5 },
  // 0.5 KB decide which rotation leads and whether our estimate may lead (lib/rotation-rule): before the first word, or it frightens.
  // 12 KB of it draw the picture the radar opens with (map/opening-picture.ts): warnings and rain are there some two seconds sooner.
  // The 2 KB of Daily's are in it too; the camera layer and the range rings made most of the room for the sums behind them.
  // Whatever a new layer needs, this limit doesn't go up for it: its code comes with its switch, or room is made first. It
  // went up once, by 2.3 KB, for the warnings of a page without a connection and the clock of a place (lib/us-clocks).
  // The page itself, up to its first picture of land, rain and warnings: without the map library.
  // And by 0.5 KB for what the future radar's worker had again of the page (radar/eyes): 6 KB less there, 11 KB in all beside it.
  radar: { start: HOME, beside: [FEED, SEVERE], limit: 178.1 },
  // The same with its map, which comes right behind it and knows what the page has (modes/severe-mode-file).
  radarMap: { start: HOME, beside: [FEED, [SEVERE, "src/components/radar/radar-map.tsx"]], limit: 418.4 },
  // Daily with notifications on, and always in the Android app: the checks' code comes with the page's own (alerts/alert-watcher).
  // Only what a warning needs: custom alerts, lightning, rain and the briefing (alerts/more-checks) and Android's widgets (alerts/keep-widget) come after it.
  // Daily's first sentence is in it too: it grew by what begins in the night before 9 AM.
  told: { start: HOME, beside: [FEED, "src/components/modes/daily-mode.tsx", "src/components/alerts/alert-checks.tsx"], limit: 142.5 },
} as const;
type Page = keyof typeof PAGES;
const NAMES = Object.keys(PAGES) as Page[];

/** Left out of every page's first load on purpose; with what they would bring along. One to a line, so that two updates don't clash here. */
const NOWHERE_AT_FIRST = [
  /lib\/snow-warning/,
  /lib\/daily-panel-names/,
  /radar\/sites-table/,
  /node_modules\/(@mapbox\/(vector-tile|point-geometry)|pbf)\//,
  /lib\/stay-put/,
  /daily\/quiet-facts/,
  /weather\/facts/,
  /shell\/(user-menu-panel|units-toggle)/,
  /shell\/pro-off-notice/,
  /shell\/modes-ahead/,
  /lib\/native\/(system-bars|app-links)/,
  /node_modules\/(clsx|tailwind-merge)\//,
  /weather\/dot-icons/,
  /addons\/featured/,
  /(components|lib)\/practice\//,
  /community\/chaser-beacon\.tsx/,
  /hooks\/later-queries/,
  /lib\/sea-(near|grid)/,
  /hooks\/new-alerts/,
  /lib\/abroad-words/,
  /lib\/(all-warnings|us-state-at|us-states-data)/,
  /radar\/all-warnings/,
  /lib\/alert-first-words/,
  /lib\/calm-words/,
  /lib\/sun-theme/,
  /lib\/alerting\/(engine|extras)/,
  /lib\/alerting\/told-more/,
  /lib\/api\/open-meteo-more/,
  /lib\/astro\/(moon-coords|sun-day)/,
  /lib\/auto-outlook\/compare/,
  /lib\/chart-ticks/,
  /lib\/climate-normals/,
  /lib\/daily-sections/,
  /lib\/draw\/(features|simplify)/,
  /lib\/feeds\/report-words-more/,
  /lib\/first-visit-room/,
  /lib\/follow-phone/,
  /lib\/flood-zones\/mask-pack/,
  /lib\/i18n\/es\//,
  /lib\/model-fields\/(sample|grid)/,
  /lib\/nearby-reports-list/,
  /lib\/pro\/nexrad\/sweep-read/,
  /lib\/radar\/archive-clock/,
  /lib\/radar\/last-loop/,
  /lib\/radar\/snow-legend/,
  /lib\/river-words/,
  /lib\/science\/pollen/,
  /lib\/spotter-rank/,
  /lib\/sync\/client/,
  /lib\/tvs-words/,
  /lib\/webcam-images/,
  /store\/take-settings/,
  /ui\/figures/,
  /us-outline-(data|exact)/,
  /lib\/theme-boot/,
  /lib\/us-states-in-text/,
  /lib\/community-more/,
  /lib\/webcam-sources/,
  /lib\/radar\/(intl|noaa)-times/,
  /record\/record-(line|text)/,
  /opening\/storm-tracking/,
  /daily\/(forecast-source|ten-days)\.tsx/,
  /charts\/(rain-chart|hour-marks)/,
  /lib\/forecast-(sources|chosen)/,
  /lib\/nws-(point|forecast)/,
  /radar\/(loop-export|ground-note|scan-note)/,
  /(radar|flood-zones)\/clip-note/,
  /hooks\/use-(model-field|auto-outlook)/,
];
/** Themes and plugins from elsewhere come for who has one (store/late). The settings list them. */
const ADDONS = [/store\/addons-store/, /addons\/(manifest|look\b|own-css|theme-api)/, /layers\/plugin-layers/, /lib\/sync\/status/];
/** What gets the forecast (lib/forecast-code). */
const FORECAST = [/lib\/(forecast-load|own-forecast|nws-point|nws-stand-in|border-forecast)/, /lib\/api\/(open-meteo|forecast-shape)\.ts/];
/** And out of these pages'. */
const NOT_AT_FIRST: Record<Page, RegExp[]> = {
  told: [/alerts\/(more-checks|keep-widget)/, /lib\/alerting\/(extras|rules|metrics|widget)/, /lib\/stored-forecast/, /store\/addons-store/, /hooks\/later-queries/, /lib\/sea-(near|grid)/, /lib\/map\/(style|preset)/, /node_modules\/(motion|framer-motion|maplibre-gl)\//, /us-outline-(data|exact)/, /lib\/i18n\/es\//],
  news: [
    ...NOWHERE_AT_FIRST,
    ...FORECAST,
    ...ADDONS,
    /hooks\/radar-queries/,
    /lib\/join-hazards/,
    /lib\/map\/(style|preset)/,
    /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//,
    /own-map\/switch/,
    /place-results/,
    /report-form/,
    /store\/(map-style|broadcast)-store/,
    /lib\/(chasers|radar\/products)\.ts/,
  ],
  settings: [
    ...NOWHERE_AT_FIRST,
    ...FORECAST,
    /lib\/(map\/(style|preset)|settings-search|fresh-position)/,
    /store\/(map-style|broadcast)-store/,
    /settings\/(general-rest|find-setting)/,
    /map\/map-style-controls/,
    /hooks\/radar-queries/,
    /lib\/join-hazards/,
    /account-panel/,
    /addons-panel/,
    /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//,
    /own-map\/switch/,
    /lib\/radar\/products\.ts/,
  ],
  daily: [
    ...NOWHERE_AT_FIRST,
    ...ADDONS,
    /lib\/path-towns/,
    /lib\/feeds\/cell-path/,
    /lib\/rotation-told/,
    /lib\/take-view/,
    /hooks\/radar-queries/,
    /lib\/join-hazards/,
    /lib\/fresh-position/,
    /ui\/toggle/,
    /layers\/sign-key/,
    /lib\/map-labels/,
    /lib\/map\/(style|preset)/,
    /lib\/report-changes/,
    /lib\/warngen\/on-map/,
    /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//,
    /own-map\/switch/,
    /place-credits-dialog/,
    /places\/(credits|answer|squares|load|format|gaps)/,
    /radar\/alert-detail/,
    /signs-(layer|style)/,
    /store\/(map-style|broadcast)-store/,
    /daily\/(google-key-form|sun-moon-panel)/,
    /lib\/(nws-grid|us-mix)/,
    /lib\/radar\/(products|playback|snow)/,
    /store\/chaser-store/,
      /lib\/chasers\.ts/,
  ],
  // Lightning and reports come from feeds of their own (radar/feed-marks); decoded scans are Professional mode's.
  radarMap: [/layers\/(lightning|reports|storm-reports)-layer/, /nexrad\/sweep/, /lib\/own-map\/(style|tiles|pmtiles)/, /own-map-protocol/, ...NOWHERE_AT_FIRST],
  // Our own basemap (off for everybody so far; see shell/mode-parts for when it is on) and the layers people add themselves.
  radar: [
    ...NOWHERE_AT_FIRST,
    ...FORECAST,
    ...ADDONS,
    /lib\/(daily-page|weather\/day-view)/,
    /lib\/fresh-position/,
    /ui\/toggle/,
    /auto-outlook\/(check|balloons|words)/,
    /draw\/draw-tools/,
    /layers\/gis-layers/,
    /layers\/sign-key/,
    /lib\/aviation\/(decode|now|weather)/,
    /lib\/gis\//,
    /lib\/own-map\/(style|tiles|pmtiles)/,
    /lib\/report-changes/,
    /map\/measure-tool/,
    /model-field-(bar|layer)/,
    /lib\/warngen\/on-map/,
    /node_modules\/(motion|motion-dom|framer-motion|maplibre-gl|@capacitor)\//,
    /own-map-protocol/,
    /place-credits-dialog/,
    /places\/(credits|answer|squares|load|format|gaps)/,
    /radar\/(archive-|chaser-streams|flood-key)/,
    /radar\/alert-detail/,
    /layers\/storm-path-layer/,
    /radar\/(storms|reports)-tab/,
    /radar\/three-d/,
    /lib\/map\/(ground|relief|three-d|frame-budget|buildings-3d)/,
    /layers\/(terrain|tilt|buildings-3d|flood-layer|outlook-layer|snow-layer|waves-layer)/,
    /draw\/drawing-layer/,
    /lib\/broadcast\/map-style/,
    /store\/broadcast-store/,
    /open-meteo-marine/,
    /signs-(layer|style)/,
    /lib\/pro\/scales/,
    /radar\/tropical-list/,
    /layers\/tropical-layer/,
    /layers\/(surge|satellite|auto-outlook)-layer/,
    /lib\/surge\/(model|on-map|load)/,
    /lib\/water-marks\/(crossings|dams|list|shown)/,
    /layers\/(buoys|chasers)-layer/,
    /radar\/(outlook|snow)-legend/,
  ],
};

const root = path.resolve(import.meta.dirname, "..");
const loads = new Map<Page, { kb: number; twice: number; modules: [name: string, kb: number][]; /** Also what comes later. */ ever: string[] }>();

const settings = (files: readonly string[]) =>
  ({
    stdin: { contents: files.map((f, i) => `export * as part${i} from "./${f}";`).join("\n"), resolveDir: root, sourcefile: "start.ts" },
    absWorkingDir: root,
    alias: { "@": path.join(root, "src") },
    bundle: true,
    minify: true,
    format: "esm",
    jsx: "automatic",
    outdir: "out",
    write: false,
    metafile: true,
    logLevel: "silent",
    external: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"],
    loader: { ".css": "empty", ".wasm": "binary" },
    define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"' },
  }) as const satisfies BuildOptions;
/** What a page asks for with import() stays out. */
const notLater: Plugin = {
  name: "not-later",
  setup: (b) => b.onResolve({ filter: /.*/ }, (a) => (a.kind === "dynamic-import" ? { path: a.path, external: true } : undefined)),
};

/** These files and what they import, not what they import(). */
function reach(inputs: Metafile["inputs"], files: readonly string[]): Set<string> {
  const all = new Set(files);
  for (const file of all) for (const i of inputs[file]?.imports ?? []) if (i.kind === "import-statement" && !i.external) all.add(i.path);
  return all;
}

/**
 * The radar's page and its map are fetched apart from being started (radar/radar-map-file), with a require() in a file of
 * their own. Next loads all of it with that file; esbuild wouldn't let what's in it be split off. As import() it does.
 */
const ASIDE: Plugin = {
  name: "aside",
  setup: (b) => b.onLoad({ filter: /(radar-map|severe-mode)-file\.ts$/ }, async ({ path: file }) => ({ loader: "ts", contents: (await readFile(file, "utf8")).replace("require(", "import(") })),
};

/** Of `beside`, a list in it is one that comes one after the other: the later ones know what the first have. */
async function measure(start: readonly string[], beside: readonly (string | readonly string[])[]) {
  const { metafile, outputFiles } = await build({ ...settings([...start, ...beside.flat()]), plugins: [notLater] });
  const { contents } = outputFiles.find((f) => f.path.endsWith(".js"))!;
  const { inputs } = Object.values(metafile.outputs).find((o) => o.entryPoint === "start.ts")!;
  const packed = brotliCompressSync(contents).length / 1024;
  const size = (name: string) => ((inputs[name]?.bytesInOutput ?? 0) * packed) / contents.length;
  const own = reach(metafile.inputs, start);
  const copies = beside.flatMap((files) => [...reach(metafile.inputs, [files].flat())].filter((name) => !own.has(name)));
  const twice = copies.reduce((sum, name) => sum + size(name), 0) - [...new Set(copies)].reduce((sum, name) => sum + size(name), 0);
  const modules = Object.keys(inputs).filter((name) => inputs[name]!.bytesInOutput).map((name): [string, number] => [name, size(name)]);
  return { kb: packed + twice, twice, modules: modules.sort((a, b) => b[1] - a[1]) };
}

beforeAll(async () => {
  await Promise.all(
    NAMES.map(async (page) => {
      const { start, beside } = PAGES[page];
      const [now, all] = await Promise.all([measure(start, beside), build({ ...settings([...start, ...beside.flat()]), splitting: true, plugins: [ASIDE] })]);
      loads.set(page, { ...now, ever: Object.keys(all.metafile.inputs) });
    }),
  );
}, 60_000);

describe("a page's first load", () => {
  it.each(NAMES)("%s stays under its limit", (page) => {
    const { kb, twice, modules } = loads.get(page)!;
    const largest = modules.slice(0, 15).map(([name, size]) => `${size.toFixed(1)} KB  ${name}`);
    expect(kb, `${page} starts with ${kb.toFixed(1)} KB of our code and libraries, ${twice.toFixed(1)} of it twice. Largest:\n${largest.join("\n")}\n`).toBeLessThan(PAGES[page].limit);
  });

  it("counts what two files beside each other both need as often as the build ships it", async () => {
    const { start, beside } = PAGES.daily;
    const loader = "src/lib/forecast-load.ts";
    const [as, apart] = await Promise.all([measure(start, beside), measure(start, [...beside, loader])]);
    // Daily has it in its own code. Asked for beside that, it would come a second time with all it needs.
    expect(as.modules.map(([name]) => name)).toContain(loader);
    expect(apart.kb - as.kb).toBeGreaterThan(3);
  });

  it.each(NAMES)("%s starts without what only a tap or a setting needs", (page) => {
    const names = loads.get(page)!.modules.map(([name]) => name);
    expect(names.filter((name) => NOT_AT_FIRST[page].some((x) => x.test(name)))).toEqual([]);
  });

  // A warning can be opened from the picture before the map, also where the map can't be loaded. Import from map/map-context, not map/map-view.
  it("has what a tap on the radar opens without the map library", async () => {
    const names = (await measure(["src/components/radar/selection-detail.tsx"], [])).modules.map(([name]) => name);
    expect(names).toContain("src/components/radar/alert-detail.tsx");
    expect(names.filter((name) => /node_modules\/maplibre-gl/.test(name))).toEqual([]);
  });

  // What the radar asks for right beside its own code, and its workers, which can't share a file with the page.
  it.each([
    ["src/components/map/own-map-protocol.ts", [/lib\/map\/style/, /store\//]],
    ["src/lib/feeds/hazard-packs-client.ts", [/lib\/warning-advice/, /lib\/map\//]],
    ["src/lib/radar/nowcast.worker.ts", [/lib\/radar\/(sites|areas|intl|products|safe-colors)\.ts/, /pro\/scales/]],
    ["src/lib/radar/recolor.worker.ts", [/lib\/radar\/(sites|areas|intl|products|safe-colors)\.ts/, /pro\/scales/]],
    ["src/lib/radar/sick-radar.worker.ts", [/lib\/radar\/(sites|areas|intl|products|safe-colors)\.ts/, /pro\/scales/]],
  ])("%s doesn't bring what the radar's page has already", async (file, has) => {
    const names = (await measure([file], [])).modules.map(([name]) => name);
    expect(names).toContain(file);
    expect(names.filter((name) => has.some((x) => x.test(name)))).toEqual([]);
  });

  it.each(NAMES)("%s never loads the line in which our server waits for its turn", (page) => {
    const { ever } = loads.get(page)!;
    expect(ever).toContain("src/lib/feeds/upstream.ts");
    expect(ever).toContain("src/lib/feeds/turns.browser.ts");
    expect(ever).not.toContain("src/lib/feeds/turns.ts");
  });
});
