/**
 * Gives every file the website's pages and styles load a version made from its contents (styles.css?v=1a2b3c4d), so a changed
 * file is a new address: browsers and Cloudflare keep files for hours or days, and would show the old one.
 * Run it after changing anything in website/: npm run website:versions. A test fails when it was forgotten.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(import.meta.dirname, "..", "website");
/** A file of the site as a page names it, with the version it may have already. */
const FILE = /(?<=["\s])((?:assets|vendor)\/[\w./-]+\.\w+|(?:styles|main|menu|news|turn)\.(?:css|js))(?:\?v=\w+)?(?=["\s])/g;

export function withVersions(html: string, read: (file: string) => Buffer = (file) => readFileSync(path.join(ROOT, file))): string {
  return html.replace(FILE, (_, file: string) => `${file}?v=${createHash("sha256").update(read(file)).digest("hex").slice(0, 8)}`);
}

export const pages = () => readdirSync(ROOT).filter((f) => f.endsWith(".html")).map((f) => path.join(ROOT, f));
/** The files that name others. The styles first: the pages' version of them comes from what is in them. */
export const naming = () => [path.join(ROOT, "styles.css"), ...pages()];

if (process.argv[1] && existsSync(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  for (const page of naming()) {
    const html = readFileSync(page, "utf8");
    const next = withVersions(html);
    if (next !== html) {
      writeFileSync(page, next);
      console.log(`Updated ${path.basename(page)}`);
    }
  }
