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
    expect(renderToStaticMarkup(createElement(InSpanish))).toMatch(/<button type="button" lang="es"[^>]*>Ver en español<\/button>/);
    now.lang = "es";
    expect(renderToStaticMarkup(createElement(InSpanish))).toBe("");
  });
  it("stands on a warning's sheet too", () => {
    expect(readFileSync("src/components/opening/warning-sheets.tsx", "utf8")).toMatch(/t\.lang === "en" && \([\s\S]{0,60}lang="es"[^\n]*language: "es"[\s\S]{0,120}Ver en español/);
  });
});
