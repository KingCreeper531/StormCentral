import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright-core";

/** For tests that look at the colors a real map ends up with. Chrome where there is one: undefined skips them. */
export const CHROME = [process.env.CHROME, "/usr/bin/google-chrome", "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
const ROOT = path.resolve(import.meta.dirname, "../../..");

/** Opens a page with `code` (MapLibre's worker is at /worker.mjs, ground at sea level at /flat.png). Nothing else can be loaded. */
export async function browserPage(code: string, ready: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const made = await build({ stdin: { contents: code, resolveDir: ROOT, loader: "js" }, alias: { "@": path.join(ROOT, "src") }, bundle: true, format: "esm", write: false, logLevel: "silent", define: { "process.env.NODE_ENV": '"production"' } });
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--disable-component-update", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 420, height: 320 } });
  // Sea level everywhere, in Terrarium's colors.
  const flat = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
    const x = c.getContext("2d")!;
    x.fillStyle = "rgb(128,0,0)";
    x.fillRect(0, 0, 256, 256);
    return c.toDataURL().split(",")[1]!;
  });
  const files: Record<string, [string, string | Buffer]> = {
    "/": ["text/html", '<!doctype html><body style="margin:0"><script type="module" src="/page.mjs"></script>'],
    "/page.mjs": ["text/javascript", made.outputFiles[0]!.text],
    "/worker.mjs": ["text/javascript", readFileSync(path.join(ROOT, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"))],
    "/flat.png": ["image/png", Buffer.from(flat, "base64")],
  };
  await page.route("**/*", (route) => {
    const file = files[new URL(route.request().url()).pathname];
    return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.fulfill({ status: 404 });
  });
  await page.goto("http://map.test/");
  await page.waitForFunction(ready);
  return { page, close: () => browser.close() };
}
