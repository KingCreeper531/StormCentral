/**
 * What each page loads before anything else can happen, in KB as it comes over the line (minified and compressed), with
 * a limit. Built here from the source with esbuild, in a few seconds and the same every time; Next cuts the files a
 * little differently, so the page as deployed is some percent larger. Next and React aren't counted: every page has
 * them, about 125 KB.
 *
 * Over the limit? The message lists what's largest. What a tap opens belongs behind import() (hooks/use-dialog-part,
 * hooks/use-part), and what only such a later part needs of a shared file in a file of its own: a file goes along
 * whole. When the page really needs it, raise the limit in the same commit and say why. Well under it?
 * Lower it, so the gain stays.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompressSync } from "node:zlib";
import { build, type Metafile, type Plugin } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";

const EVERY_PAGE = ["src/app/providers.tsx"];
/** The home page asks for the open mode's code, and the warnings feed's, with its first script (shell/mode-parts). */
const HOME = [...EVERY_PAGE, "src/components/shell/app-shell.tsx", "src/lib/feeds/browser.ts"];
const PAGES = {
  // 0.7 KB on every page keep the last warnings of the places somebody opened, for when there's no connection (dead-zone),
  // and ask less while our server is away (lib/until-there). Neither can be loaded when it's needed: then there's no line.
  // 0.1 KB let the live sky's and the bars' files come late without taking the page down (ui/later, lib/until-there).
  news: { files: [...EVERY_PAGE, "src/app/news/page.tsx"], limit: 77.5 },
  settings: { files: [...EVERY_PAGE, "src/app/settings/page.tsx"], limit: 83.2 },
  // 2 KB of it say what is overhead, or was when its radar went silent, and whether a storm's minutes hold (lib/opening, lib/only-rain): the first words, so not later.
  // 0.1 KB says the day of a danger past midnight: "heavy snow from 4 AM" was read as over at 6 AM.
  daily: { files: [...HOME, "src/components/modes/daily-mode.tsx"], limit: 158.2 },
  // The red warning's bar shares the opening's code from Pro's side: cut into more files that packs 1.7 KB worse here.
  // 0.5 KB decide which rotation leads and whether our estimate may lead (lib/rotation-rule): before the first word, or it frightens.
  // 12 KB of it draw the picture the radar opens with (map/opening-picture.ts): warnings and rain are there some two seconds sooner.
  // The 2 KB of Daily's are in it too; the camera layer and the range rings made most of the room for the sums behind them.
  // Whatever a new layer needs, this limit doesn't go up for it: its code comes with its switch, or room is made first. It
  // went up once, by 2.3 KB, for the warnings of a page without a connection and the clock of a place (lib/us-clocks).
  // The page itself, up to its first picture of land, rain and warnings: without the map library.
  radar: { files: [...HOME, "src/components/modes/severe-mode.tsx"], limit: 245.8 },
  // The same with its map, which comes right behind it (radar/map-stage). Cut in two it packs some KB worse.
  radarMap: { files: [...HOME, "src/components/modes/severe-mode.tsx", "src/components/radar/radar-map.tsx"], limit: 502 },
} as const;
type Page = keyof typeof PAGES;
const NAMES = Object.keys(PAGES) as Page[];

/** Left out of every page's first load on purpose; with what they would bring along. One to a line, so that two updates don't clash here. */
const NOWHERE_AT_FIRST = [
  /lib\/snow-warning/,
  /lib\/stay-put/,
  /daily\/quiet-facts/,
  /weather\/facts/,
  /shell\/(user-menu-panel|units-toggle)/,
  /shell\/pro-off-notice/,
  /lib\/native\/(system-bars|app-links)/,
  /node_modules\/(clsx|tailwind-merge)\//,
  /weather\/dot-icons/,
  /addons\/featured/,
  /(components|lib)\/practice\//,
  /community\/chaser-beacon\.tsx/,
  /hooks\/later-queries/,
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
];
/** Themes and plugins from elsewhere come for who has one (store/late). The settings list them. */
const ADDONS = [/store\/addons-store/, /addons\/manifest/, /layers\/plugin-layers/, /lib\/sync\/status/];
/** What gets the forecast (lib/forecast-code). */
const FORECAST = [/lib\/(forecast-load|own-forecast|nws-point|border-forecast)/, /lib\/api\/(open-meteo|forecast-shape)\.ts/];
/** And out of these pages'. */
const NOT_AT_FIRST: Record<Page, RegExp[]> = {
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
  radarMap: [/lib\/own-map\/(style|tiles|pmtiles)/, /own-map-protocol/, ...NOWHERE_AT_FIRST],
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

/**
 * Packed, with every file's name counted alike. A name ends in eight random letters, others with every change anywhere,
 * and by chance they packed up to 0.2 KB better or worse: a page went over its limit with not a byte more of its own.
 */
const NAME = /(?<=-)[A-Z0-9]{8}(?=\.js)/g;
/** What eight letters out of 32 can't be packed below. */
const NAME_BYTES = 5;
function packedSize(contents: Uint8Array): number {
  const text = Buffer.from(contents).toString("latin1");
  return brotliCompressSync(Buffer.from(text.replace(NAME, "AAAAAAAA"), "latin1")).length + NAME_BYTES * new Set(text.match(NAME)).size;
}

/**
 * The radar's page and its map are fetched apart from being started (radar/radar-map-file), with a require() in a file of
 * their own. Next loads all of it with that file; esbuild would wrap every module they share with a page, 8 KB on each. As
 * import() it doesn't.
 */
const ASIDE: Plugin = {
  name: "aside",
  setup: (b) => b.onLoad({ filter: /(radar-map|severe-mode)-file\.ts$/ }, async ({ path: file }) => ({ loader: "ts", contents: (await readFile(file, "utf8")).replace("require(", "import(") })),
};

const root = path.resolve(import.meta.dirname, "..");
const loads = new Map<Page, { kb: number; modules: [name: string, kb: number][]; /** Also what comes later. */ ever: string[] }>();

let sources: Metafile["inputs"] = {};
/** What a file brings along at once, however far off. */
function brings(file: string): string[] {
  const all = new Set([file]);
  for (const f of all) for (const i of sources[f]!.imports) if (i.kind === "import-statement" && !i.external) all.add(i.path);
  return [...all];
}

/** The files a page can't start without: its own and what they import, not what they import(). */
function atStart(outputs: Metafile["outputs"], entry: string) {
  const files = new Set([entry]);
  for (const file of files) for (const i of outputs[file]!.imports) if (i.kind === "import-statement" && !i.external) files.add(i.path);
  return files;
}

beforeAll(async () => {
  await Promise.all(
    NAMES.map(async (page) => {
      const result = await build({
        stdin: { contents: PAGES[page].files.map((f, i) => `export * as part${i} from "./${f}";`).join("\n"), resolveDir: root, sourcefile: "start.ts" },
        absWorkingDir: root,
        alias: { "@": path.join(root, "src") },
        bundle: true,
        splitting: true,
        minify: true,
        format: "esm",
        jsx: "automatic",
        outdir: "out",
        write: false,
        metafile: true,
        logLevel: "silent",
        plugins: [ASIDE],
        external: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"],
        loader: { ".css": "empty", ".wasm": "binary" },
        define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"' },
      });
      const { outputs, inputs } = result.metafile;
      if (page === "radar") sources = inputs;
      const entry = Object.keys(outputs).find((o) => outputs[o]!.entryPoint === "start.ts")!;
      const modules = new Map<string, number>();
      let bytes = 0;
      for (const file of atStart(outputs, entry)) {
        const { contents } = result.outputFiles.find((f) => f.path === path.join(root, file))!;
        const packed = packedSize(contents);
        bytes += packed;
        for (const [name, { bytesInOutput }] of Object.entries(outputs[file]!.inputs)) if (bytesInOutput) modules.set(name, (modules.get(name) ?? 0) + (bytesInOutput * packed) / contents.length / 1024);
      }
      loads.set(page, { kb: bytes / 1024, modules: [...modules].sort((a, b) => b[1] - a[1]), ever: Object.keys(result.metafile.inputs) });
    }),
  );
}, 60_000);

describe("a page's first load", () => {
  it.each(NAMES)("%s stays under its limit", (page) => {
    const { kb, modules } = loads.get(page)!;
    const largest = modules.slice(0, 15).map(([name, size]) => `${size.toFixed(1)} KB  ${name}`);
    expect(kb, `${page} starts with ${kb.toFixed(1)} KB of our code and libraries. Largest:\n${largest.join("\n")}\n`).toBeLessThan(PAGES[page].limit);
  });

  it.each(NAMES)("%s starts without what only a tap or a setting needs", (page) => {
    const names = loads.get(page)!.modules.map(([name]) => name);
    expect(names.filter((name) => NOT_AT_FIRST[page].some((x) => x.test(name)))).toEqual([]);
  });

  // A warning can be opened from the picture before the map, also where the map can't be loaded. Import from map/map-context, not map/map-view.
  it("has what a tap on the radar opens without the map library", () => {
    expect(brings("src/components/radar/selection-detail.tsx").filter((name) => /node_modules\/maplibre-gl/.test(name))).toEqual([]);
  });

  it.each(NAMES)("%s never loads the line in which our server waits for its turn", (page) => {
    const { ever } = loads.get(page)!;
    expect(ever).toContain("src/lib/feeds/upstream.ts");
    expect(ever).toContain("src/lib/feeds/turns.browser.ts");
    expect(ever).not.toContain("src/lib/feeds/turns.ts");
  });
});
