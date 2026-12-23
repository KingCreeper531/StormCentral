import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { layerHash } from "@/lib/pro/layers/share";
import { takeLayerLink, useSharedLayer } from "./use-layer-link";

const CODE = 'layer "Hail"\n  color pink where rain > 55 dBZ\n';
const location = { pathname: "/", search: "", hash: "" };
beforeEach(() => {
  vi.stubGlobal("window", {
    location,
    history: {
      state: null,
      replaceState: (_: unknown, __: string, to: string) => {
        const u = new URL(to, "https://example.com");
        Object.assign(location, { pathname: u.pathname, search: u.search, hash: u.hash });
      },
    },
  });
  useSharedLayer.getState().close();
});
afterEach(() => vi.unstubAllGlobals());

it("takes a layer out of the address, and leaves the rest of it", async () => {
  Object.assign(location, { search: "?mode=professional&at=2019-05-17T22:32Z", hash: `#${layerHash(CODE)}` });
  await takeLayerLink();
  expect(useSharedLayer.getState().layer).toEqual({ code: CODE });
  expect(location).toEqual({ pathname: "/", search: "?mode=professional&at=2019-05-17T22:32Z", hash: "" });
});
it("says when the link is damaged", async () => {
  Object.assign(location, { hash: `#${layerHash(CODE).slice(0, 40)}` });
  await takeLayerLink();
  expect(useSharedLayer.getState().layer).toEqual({ problem: "damaged" });
});
it("leaves other addresses alone", async () => {
  Object.assign(location, { hash: "#account" });
  await takeLayerLink();
  expect([useSharedLayer.getState().layer, location.hash]).toEqual([null, "#account"]);
});
