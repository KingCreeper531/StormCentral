import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createProSync } from "@/lib/pro/sync";
import type { RadarFrame } from "@/lib/radar/frames";
import { UncheckedWinds } from "./pane-header";
import { PaneNotes } from "./pane-notes";
import { ProProvider, type ProContext } from "./pro-context";

const frame = (minute: number, windCheck?: RadarFrame["windCheck"]): RadarFrame => ({ id: `${minute}`, time: minute * 60_000, tileUrl: "", maxzoom: 0, ...(windCheck && { windCheck }) });

function shown(what: ReactElement, frames: RadarFrame[], index: number) {
  const sync = createProSync({ lng: 0, lat: 0, zoom: 6, source: "test" });
  sync.setState({ timeline: frames.map((f) => f.time), index });
  // Rendered to text, a component gets a store's first state.
  sync.getInitialState = sync.getState;
  return renderToString(createElement(ProProvider, { value: { sync } as unknown as ProContext }, what));
}
const notes = (frames: RadarFrame[], index: number, scan = true) => shown(createElement(PaneNotes, { frames, scan, photos: false, oneRadar: true }), frames, index);

describe("a wind that may still change", () => {
  it("is said while it's on screen, at every zoom", () => {
    const loop = [frame(1), frame(5, "none"), frame(9, "running")];
    expect(notes(loop, 2)).toContain("Checking wind directions…");
    expect(notes(loop, 1)).toBe("");
    expect(notes([frame(1), frame(5), frame(9)], 2)).toBe("");
    // A radar layer says it in its legend.
    expect(notes(loop, 2, false)).toBe("");
  });

  it("is said in the panel's details when it couldn't be checked", () => {
    const loop = [frame(1), frame(5, "none"), frame(9, "running")];
    const details = (index: number) => shown(createElement(UncheckedWinds, { frames: loop }), loop, index);
    expect(details(1)).toContain("couldn&#x27;t be checked");
    expect([details(0), details(2)]).toEqual(["", ""]);
  });
});
