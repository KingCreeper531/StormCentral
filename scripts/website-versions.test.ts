import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { naming, pages, withVersions } from "./website-versions";

const read = (file: string) => Buffer.from(`contents of ${file}`);

describe("website file versions", () => {
  it("adds one to every local file, in src, href, poster and srcset", () => {
    const out = withVersions('<link href="styles.css"><img src="assets/a.webp" srcset="assets/a.webp 900w, assets/shots/b-1600.webp 1600w"><video poster="assets/p.webp">', read);
    expect(out.match(/\?v=[0-9a-f]{8}/g)).toHaveLength(5);
    expect(out).toMatch(/srcset="assets\/a\.webp\?v=\w{8} 900w, assets\/shots\/b-1600\.webp\?v=\w{8} 1600w"/);
  });

  it("replaces an old version and leaves other sites and page links alone", () => {
    const html = '<script src="main.js?v=00000000"></script><a href="news">News</a><img src="https://example.com/assets/a.webp">';
    const out = withVersions(html, read);
    expect(out).not.toContain("00000000");
    expect(out).toContain('<a href="news">News</a><img src="https://example.com/assets/a.webp">');
    expect(withVersions(out, read)).toBe(out);
  });

  it.each(naming().map((p) => [path.basename(p), p]))("%s is up to date (npm run website:versions)", (_, page) => {
    const html = readFileSync(page, "utf8");
    expect(html).toBe(withVersions(html));
  });

  it.each(pages().map((p) => [path.basename(p), p]))("%s loads nothing from another site before it's asked to", (_, page) => {
    const html = readFileSync(page, "utf8");
    expect(html.match(/<(?:link rel="(?:stylesheet|preconnect|preload|dns-prefetch)"|script|img|iframe|source|video)[^>]*(?:href|src|srcset|poster)="https?:[^"]*"/g)).toBeNull();
    // The preloaded font is the very address the styles ask for, or it would be loaded twice.
    const font = html.match(/rel="preload" href="([^"]+)" as="font"/)?.[1];
    // (The page for when our server is down is one file, without the site's styles or font.)
    if (path.basename(page) === "lifeboat.html") expect(font).toBeUndefined();
    else expect(readFileSync(path.join(path.dirname(page), "styles.css"), "utf8")).toContain(`url("${font}")`);
  });

  it("answers an unknown address with a 404, so that no file name ever gets the home page", () => {
    expect(pages().map((p) => path.basename(p))).toContain("404.html");
  });
});
