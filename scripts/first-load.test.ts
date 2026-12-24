/**
 * What each page loads before anything else can happen, in KB as it comes over the line (minified and compressed), with
 * a limit. Built here from the source with esbuild, in a few seconds and the same every time; Next cuts the files a
 * little differently, so the page as deployed is some percent larger. Next and React aren't counted: every page has
 * them, about 125 KB.
 *
 * Over the limit? The message lists what's largest. What a tap opens belongs behind import() (hooks/use-dialog-part,
 * hooks/use-part). When the page really needs it, raise the limit in the same commit and say why. Well under it?
 * Lower it, so the gain stays.
 */
import path from "node:path";
import { brotliCompressSync } from "node:zlib";
import { build, type Metafile } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";

const EVERY_PAGE = ["src/app/providers.tsx"];
/** The home page asks for the open mode's code, and the warnings feed's, with its first script (shell/mode-parts). */
const HOME = [...EVERY_PAGE, "src/components/shell/app-shell.tsx", "src/lib/feeds/browser.ts"];
const PAGES = {
  news: { files: [...EVERY_PAGE, "src/app/news/page.tsx"], limit: 112 },
  settings: { files: [...EVERY_PAGE, "src/app/settings/page.tsx"], limit: 134 },
  daily: { files: [...HOME, "src/components/modes/daily-mode.tsx"], limit: 190 },
  // The red warning's bar shares the opening's code from Pro's side: cut into more files that packs 1.7 KB worse here.
  // 12 KB of it draw the picture the radar opens with (map/opening-picture.ts): warnings and rain are there some two seconds sooner.
  radar: { files: [...HOME, "src/components/modes/severe.tsx"], limit: 577.7 },
} as const;
type Page = keyof typeof PAGES;
const NAMES = Object.keys(PAGES) as Page[];

/** Left out of a page's first load on purpose; with what they would bring along. */
const NOT_AT_FIRST: Partial<Record<Page, RegExp[]>> = {
  news: [/lib\/map\/(style|presets)/, /store\/(map-style|broadcast)-store/, /own-map\/switch/, /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//, /community\/chaser-beacon\.tsx/, /lib\/sync\/client/, /us-outline-(data|exact)/, /lib\/alerting\/(engine|extras)/, /lib\/i18n\/es\//, /report-form/, /place-results/],
  settings: [/store\/broadcast-store/, /own-map\/switch/, /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//, /community\/chaser-beacon\.tsx/, /lib\/sync\/client/, /us-outline-(data|exact)/, /lib\/alerting\/(engine|extras)/, /lib\/i18n\/es\//, /account-panel/, /addons-panel/],
  daily: [/lib\/map\/(style|presets)/, /store\/(map-style|broadcast)-store/, /own-map\/switch/, /community\/chaser-beacon\.tsx/, /node_modules\/(motion|framer-motion|maplibre-gl|@capacitor)\//, /lib\/sync\/client/, /us-outline-(data|exact)/, /lib\/alerting\/(engine|extras)/, /lib\/i18n\/es\//, /radar\/alert-detail/, /place-credits-dialog/, /signs-(layer|style)/, /layers\/sign-key/, /places\/(credits|answer|squares|load|format|gaps)/],
  // Our own basemap (off for everybody so far; see shell/mode-parts for when it is on) and the layers people add themselves.
  radar: [/lib\/own-map\/(style|tiles|pmtiles)/, /own-map-protocol/, /lib\/gis\//, /layers\/gis-layers/, /community\/chaser-beacon\.tsx/, /node_modules\/@capacitor\//, /radar\/storms-tab/, /auto-outlook\/(check|balloons|words)/, /lib\/sync\/client/, /us-outline-(data|exact)/, /lib\/alerting\/(engine|extras)/, /lib\/i18n\/es\//, /radar\/alert-detail/, /place-credits-dialog/, /signs-(layer|style)/, /layers\/sign-key/, /places\/(credits|answer|squares|load|format|gaps)/],
};

const root = path.resolve(import.meta.dirname, "..");
const loads = new Map<Page, { kb: number; modules: [name: string, kb: number][] }>();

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
        external: ["next", "next/*", "react", "react/*", "react-dom", "react-dom/*"],
        loader: { ".css": "empty", ".wasm": "binary" },
        define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"' },
      });
      const { outputs } = result.metafile;
      const entry = Object.keys(outputs).find((o) => outputs[o]!.entryPoint === "start.ts")!;
      const modules = new Map<string, number>();
      let bytes = 0;
      for (const file of atStart(outputs, entry)) {
        const { contents } = result.outputFiles.find((f) => f.path === path.join(root, file))!;
        const packed = brotliCompressSync(contents).length;
        bytes += packed;
        for (const [name, { bytesInOutput }] of Object.entries(outputs[file]!.inputs)) if (bytesInOutput) modules.set(name, (modules.get(name) ?? 0) + (bytesInOutput * packed) / contents.length / 1024);
      }
      loads.set(page, { kb: bytes / 1024, modules: [...modules].sort((a, b) => b[1] - a[1]) });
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
    expect(names.filter((name) => NOT_AT_FIRST[page]?.some((x) => x.test(name)))).toEqual([]);
  });
});
