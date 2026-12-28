/** How much of each picture differs between two folders: node compare.mjs <before> <after>. A pixel counts from 24 of 255 on in any color. */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// Not one of the app's packages: the one installed on the machine.
const { chromium } = createRequire(import.meta.url)("playwright");
const [, , before, after] = process.argv;
const names = fs.readdirSync(before).filter((f) => f.endsWith(".png") && fs.existsSync(path.join(after, f)));
const browser = await chromium.launch();
const page = await browser.newPage();
const data = (dir, name) => `data:image/png;base64,${fs.readFileSync(path.join(dir, name)).toString("base64")}`;
for (const name of names) {
  const share = await page.evaluate(async (sources) => {
    const pixels = [];
    for (const src of sources) {
      const img = Object.assign(new Image(), { src });
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
      c.drawImage(img, 0, 0);
      pixels.push(c.getImageData(0, 0, img.width, img.height).data);
    }
    const [a, b] = pixels;
    if (a.length !== b.length) return 1;
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) >= 24) n++;
    return n / (a.length / 4);
  }, [data(before, name), data(after, name)]);
  console.log(name.replace(".png", "").padEnd(16), `${(share * 100).toFixed(2)} %`);
}
await browser.close();
