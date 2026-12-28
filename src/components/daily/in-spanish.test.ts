import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { InSpanish } from "./in-spanish";

const now = vi.hoisted(() => ({ lang: "en" }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(now.lang as Lang) }));

describe("the way to Spanish on a page in English", () => {
  it("is in Spanish, and gone once the page is", () => {
    expect(renderToStaticMarkup(createElement(InSpanish))).toMatch(/^<div lang="es"[^>]*><button type="button"[^>]*>Ver en español<\/button>/);
    now.lang = "es";
    expect(renderToStaticMarkup(createElement(InSpanish))).toBe("");
  });
  it("stands on every place that shows a warning whole", () => {
    expect(readFileSync("src/components/opening/warning-sheets.tsx", "utf8")).toContain("{InSpanish && <InSpanish />}");
    expect(readFileSync("src/components/pro/ibw-inspector.tsx", "utf8")).toContain("<InSpanish");
    // Radar's and the professional workspace's.
    expect(readFileSync("src/components/radar/alert-detail.tsx", "utf8")).toContain("{!whole && <InSpanish");
  });
});
