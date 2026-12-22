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

  it("takes off what it says itself, also from a stream whose overlay is older than the app", () => {
    expect(overlay).toContain("[data-off-air]{display:none!important}");
    expect(overlay).toContain('root.id = "scl-live"');
    expect(read("src/app/globals.css")).toMatch(/:root:has\(#scl-live\) :is\(\[data-chrome\], \[data-off-air\]\) \{\s*display: none !important;/);
    // The phone's sheet and the place it keeps, the warning's slab over the map, the wide view button.
    expect(read("src/components/ui/sheet.tsx")).toMatch(/<motion\.div\s+data-off-air/);
    expect(read("src/components/modes/severe-mode.tsx").match(/<div[^>]* data-off-air/g)).toHaveLength(2);
    expect(read("src/components/map/layers/wide-view-button.tsx")).toContain("data-off-air");
    // The place's dot and its name.
    expect(read("src/components/map/layers/user-marker.tsx")).toContain('el.dataset.offAir = ""');
  });

  it("finds Professional mode's toolbar and readout", () => {
    for (const name of ["layout", "readout"]) expect(overlay).toContain(`[data-tour="${name}"]`);
    expect(read("src/components/pro/toolbar.tsx")).toContain('data-tour="layout"');
    expect(read("src/components/pro/readout-hud.tsx")).toContain('data-tour="readout"');
  });
});
