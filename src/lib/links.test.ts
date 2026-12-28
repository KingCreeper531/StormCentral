import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isMainScreen, prefetchFor } from "@/components/ui/link";

const SRC = path.resolve(import.meta.dirname, "..");

describe("links", () => {
  it("don't have our server get pages ready that nobody asked for (components/ui/link.tsx)", () => {
    const own = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx") && f !== path.join("components", "ui", "link.tsx"))
      // Professional Mode's panels are only open while somebody uses them.
      .filter((f) => !f.startsWith(path.join("components", "pro")))
      .filter((f) => readFileSync(path.join(SRC, f), "utf8").includes('from "next/link"'));
    // A warning's card: our own link there would cost Daily's first load 14 bytes it doesn't have. Next's own, and nothing fetched ahead.
    const card = path.join("components", "radar", "alert-detail.tsx");
    expect(own).toEqual([card]);
    const links = readFileSync(path.join(SRC, card), "utf8").split(/<Link\b/).slice(1);
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l).toMatch(/^\s+prefetch=\{false\}\s/);
  });

  it("get only the main screens ready ahead, and any page once someone reaches for it", () => {
    for (const href of ["/", "/news", "/settings", "/community"]) expect(isMainScreen(href), href).toBe(true);
    for (const href of ["/u/somebody", "/news/read?id=1", "/login?next=/", "/?mode=severe"]) expect(isMainScreen(href), href).toBe(false);
    expect([prefetchFor(false, false), prefetchFor(true, false), prefetchFor(false, true)]).toEqual([false, null, null]);
  });
});
