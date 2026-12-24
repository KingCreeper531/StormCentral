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
    expect(own).toEqual([]);
  });

  it("get only the main screens ready ahead, and any page once someone reaches for it", () => {
    for (const href of ["/", "/news", "/settings", "/community"]) expect(isMainScreen(href), href).toBe(true);
    for (const href of ["/u/somebody", "/news/read?id=1", "/login?next=/", "/?mode=severe"]) expect(isMainScreen(href), href).toBe(false);
    expect([prefetchFor(false, false), prefetchFor(true, false), prefetchFor(false, true)]).toEqual([false, null, null]);
  });
});
