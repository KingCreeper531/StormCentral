import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The stream shows the app itself with the controls taken off by CSS, so its rules have to keep up with the app's layout. */
const read = (file: string) => readFileSync(path.join(__dirname, "..", file), "utf8");
const overlay = read("stream/overlay.ts");

describe("the stream's overlay", () => {
  it("keeps no room for the app's rail and bars", () => {
    for (const name of ["--topbar-h", "--place-h", "--rail-w", "--tabbar-h"]) {
      expect(read("src/app/globals.css")).toContain(`${name}: `);
      expect(overlay).toContain(`${name}:0px!important`);
    }
  });

  it("finds the phone's bottom sheet", () => {
    const sheet = read("src/components/ui/sheet.tsx");
    expect(overlay).toContain("div.fixed.z-30:has(>section[aria-label])");
    expect(sheet).toMatch(/className="fixed [^"]*\bz-30"/);
    expect(sheet).toContain("<section aria-label=");
  });

  it("finds Professional mode's toolbar and readout", () => {
    for (const name of ["layout", "readout"]) expect(overlay).toContain(`[data-tour="${name}"]`);
    expect(read("src/components/pro/toolbar.tsx")).toContain('data-tour="layout"');
    expect(read("src/components/pro/readout-hud.tsx")).toContain('data-tour="readout"');
  });
});
