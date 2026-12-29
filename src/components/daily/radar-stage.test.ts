import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import { useAppStore } from "@/store/app-store";
import type { TvsLayer } from "../map/layers/tvs-layer";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { RadarBar } from "./radar-bar";
import RadarStage from "./radar-stage";

const drawn = vi.hoisted(() => ({}) as { tvs?: Parameters<typeof TvsLayer>[0] });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("../map/map-view", async (real) => ({ ...(await real<object>()), MapView: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("../map/layers/tvs-layer", () => ({
  TvsLayer: (props: Parameters<typeof TvsLayer>[0]) => {
    drawn.tvs = props;
    return null;
  },
}));

describe("the triangle on Daily's map", () => {
  afterEach(() => useAppStore.setState({ mode: "daily", cellAsked: null }));

  it("opens Radar on that very detection when it's tapped", () => {
    const at = { lat: 40.1, lon: -100.96 };
    const mark = { id: "track-1", cell: "GLD-N1", tvs: "TVS", kind: "rotation", scan: at, now: at, headingDeg: 45, speedKt: 30, at: 0, time: "5:48 PM", lines: ["Rotating storm,", "4.3 mi southwest"], short: "Rotation" };
    const m = { lead: null, marks: [mark], marksAt: 0 } as unknown as OpeningModel;
    renderToString(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(RadarStage, { model: m, now: 0, storm: true, spotters: false })));
    expect(drawn.tvs!.detections.map((d) => d.id)).toEqual(["GLD-N1"]);
    drawn.tvs!.onSelect!("GLD-N1");
    expect(useAppStore.getState()).toMatchObject({ mode: "severe", cellAsked: "GLD-N1" });
  });
});

describe("the bar under Daily's map where no radar looks", () => {
  const said = (over: object) => {
    const loop = { frames: [], index: 0, ready: [], isLoading: false, playing: false, unavailable: "nowhere", area: null, going: -1, ...over } as unknown as RadarLoop;
    return renderToString(createElement(RadarBar, { loop, now: 0, timeZone: "UTC", onOpen: () => {}, credits: null, framed: false } as unknown as React.ComponentProps<typeof RadarBar>));
  };
  it("says that it may rain all the same: an empty map isn't dry weather", () => {
    const html = said({});
    expect(html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ")).toMatch(/No radar here It may rain all the same\.(?!,)/);
    expect(html).toContain('aria-valuetext="No radar here, It may rain all the same."');
  });
  it("not where only the picture is missing", () => {
    expect(said({ unavailable: "failed" })).not.toContain("all the same");
  });
});
