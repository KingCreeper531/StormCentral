/**
 * Makes pictures small enough to publish: draws them in headless Chrome (GitHub's machines have it) and saves them as
 * WebP in three widths. A 3 MB map from a Weather Service office comes out at about 150 KB for all three. Chrome also
 * keeps the files at arm's length: they come from other servers, and it opens them in its sandbox.
 */
import type { Browser, Page } from "playwright-core";

/** The widths kept, for the names in src/lib/feeds/news-pictures.ts. A smaller picture is never blown up. */
export const WIDTHS = { large: 1200, medium: 800, small: 240 } as const;
export type Size = keyof typeof WIDTHS;

export interface Original {
  type: "image/png" | "image/gif" | "image/jpeg" | "image/webp" | "image/svg+xml";
  bytes: Uint8Array;
}

export interface Drawn {
  /** The size of the large copy. */
  width: number;
  height: number;
  files: Record<Size, Uint8Array>;
}

export interface Studio {
  draw(picture: Original): Promise<Drawn>;
  /** How much of two pictures of the same size differs, 0 to 1: a radar map against the same map without the radar. */
  difference(a: Original, b: Original): Promise<number>;
  close(): Promise<void>;
}

const dataUrl = (o: Original) => `data:${o.type};base64,${Buffer.from(o.bytes).toString("base64")}`;
const TIME_LIMIT = 45_000;

async function launch(): Promise<Browser> {
  // Loaded here, so that a machine without it still gets its stories.
  const { chromium } = await import("playwright-core");
  // The Chrome already on the machine, else the one playwright-core installs (as the Shorts do).
  return chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
}

export async function openStudio(): Promise<Studio> {
  const browser = await launch();
  let page: Page;
  try {
    page = await browser.newPage();
    // Nothing in a picture may load anything else.
    await page.route("**/*", (route) => route.abort());
    page.setDefaultTimeout(TIME_LIMIT);
  } catch (err) {
    await browser.close();
    throw err;
  }
  const limited = <T>(work: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout>;
    return Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("Drawing the picture took too long")), TIME_LIMIT)))]).finally(() => clearTimeout(timer));
  };
  return {
    async draw(original) {
      const out = await limited(
        page.evaluate(
          async ({ src, widths }) => {
            const img = new Image();
            img.src = src;
            await img.decode();
            const [w, h] = [img.naturalWidth, img.naturalHeight];
            if (w < 200 || h < 100 || w * h > 40_000_000) throw new Error(`A picture of ${w} by ${h}`);
            const at = (width: number, quality: number) => {
              const canvas = document.createElement("canvas");
              canvas.width = Math.min(width, w);
              canvas.height = Math.round((canvas.width * h) / w);
              const ctx = canvas.getContext("2d")!;
              // Some maps are see-through where there is nothing: white, as on their own sites.
              ctx.fillStyle = "#fff";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.imageSmoothingQuality = "high";
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              return { width: canvas.width, height: canvas.height, url: canvas.toDataURL("image/webp", quality) };
            };
            return { large: at(widths.large, 0.8), medium: at(widths.medium, 0.78), small: at(widths.small, 0.72) };
          },
          { src: dataUrl(original), widths: WIDTHS },
        ),
      );
      const bytes = (url: string) => {
        if (!url.startsWith("data:image/webp;base64,")) throw new Error("This browser can't write WebP");
        return new Uint8Array(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      };
      return { width: out.large.width, height: out.large.height, files: { large: bytes(out.large.url), medium: bytes(out.medium.url), small: bytes(out.small.url) } };
    },
    difference: (a, b) =>
      limited(
        page.evaluate(
          async (urls) => {
            const pixels = async (src: string) => {
              const img = new Image();
              img.src = src;
              await img.decode();
              const canvas = document.createElement("canvas");
              [canvas.width, canvas.height] = [300, 170];
              const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            };
            const [p, q] = [await pixels(urls[0]!), await pixels(urls[1]!)];
            let differ = 0;
            for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!) > 60) differ++;
            return differ / (p.length / 4);
          },
          [dataUrl(a), dataUrl(b)],
        ),
      ),
    close: () => browser.close(),
  };
}
