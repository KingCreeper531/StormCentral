import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { SickRadarNote } from "./sick-radar-note";

const page = vi.hoisted(() => ({ lang: "en", ground: "now" as "now" | "past" | null }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("./use-sick-loop", () => ({ useSickLoop: () => page.ground }));

const note = (brief = false) => renderToStaticMarkup(createElement(SickRadarNote, { icao: "KTLX", alerts: { ranked: [{}], all: [] }, brief, setRadar: () => {} } as unknown as React.ComponentProps<typeof SickRadarNote>));
beforeEach(() => void Object.assign(page, { lang: "en", ground: "now" }));

it("under a warning, a radar that's well again isn't called wrong: only its older pictures are", () => {
  expect(note()).toContain("Much of what this radar shows is probably not weather");
  expect(note()).toContain("Show national mosaic");
  page.ground = "past";
  for (const brief of [false, true]) {
    expect(note(brief)).toContain("Some of the older pictures here are probably not weather.");
    expect(note(brief)).not.toMatch(/Much of|national/);
  }
  page.lang = "es";
  expect(note()).toContain("Algunas de las imágenes anteriores probablemente no son lluvia ni nieve.");
  page.ground = null;
  expect(note()).toBe("");
});
