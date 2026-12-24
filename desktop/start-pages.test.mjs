import { describe, expect, it } from "vitest";
import { offlinePage } from "./start-pages.mjs";

const html = (/** @type {Parameters<typeof offlinePage>} */ ...a) => decodeURIComponent(offlinePage(...a).slice("data:text/html;charset=utf-8,".length));

describe("the page for when the app can't be loaded", () => {
  it("leads to the weather service's warnings before anything else", () => {
    const page = html("https://app.example.com/", "ERR_NAME_NOT_RESOLVED");
    expect([...page.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["https://www.weather.gov/alerts", "https://app.example.com/"]);
    expect(page).toContain("There may be a warning you can't see here.");
    expect(page).toContain("(ERR_NAME_NOT_RESOLVED)");
  });

  it("speaks the system's language, English when it isn't Spanish or isn't known", () => {
    for (const language of ["es", "es-MX", "ES-es"]) expect(html("https://x/", "x", language)).toMatch(/lang="es"[\s\S]*Puede haber un aviso[\s\S]*Reintentar/);
    for (const language of [undefined, "", "en-US", "de-DE", "est-EE"]) expect(html("https://x/", "x", language)).toMatch(/lang="en"[\s\S]*Try again/);
  });

  it("can't be made to show anything by what the failure is called", () => {
    expect(html("https://x/", '<img src=x onerror="y">')).not.toContain("<img");
  });
});
