import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBroadcastStore } from "@/store/broadcast-store";
import { SetupSide } from "./desk/setup";
import { PictureControls } from "./picture-controls";

/** The Pro view has no radar map, so no studio. */
const view = vi.hoisted(() => ({ map: true }));
vi.mock("./studio", async (real) => ({ ...(await real<object>()), useStudioMaybe: () => (view.map ? {} : null) }));

const NOTE = "Pink triangle: rotation the radar detected (TVS). Its switch is in Layers.";
const html = (what: () => React.ReactNode) => renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(what))).replace(/<!-- -->/g, "");
const signs = useBroadcastStore.getInitialState().signs;

describe("Broadcast mode's switch for radar-detected rotation", () => {
  afterEach(() => {
    view.map = true;
    Object.assign(useBroadcastStore.getInitialState(), { signs });
  });

  it("is said to be in Layers only where there's a Layers button: with the radar map, not with the Pro panels", () => {
    expect(html(PictureControls)).toContain(NOTE);
    view.map = false;
    expect(html(PictureControls)).not.toContain(NOTE);
  });
  it("works for the Pro panels too, and the set-up page says where its triangle shows there", () => {
    const row = (h: string) => /Rotation \(TVS\).*?<\/p>/s.exec(h)![0];
    expect(row(html(SetupSide))).toContain("Pink triangle, from the radar");
    view.map = false;
    expect(row(html(SetupSide))).toContain("In panels with storm cells on");
    expect(row(html(SetupSide))).not.toContain("Only on the radar map");
  });
});
