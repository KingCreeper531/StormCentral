import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { useGisStore, type GisLayerConfig } from "@/store/gis-store";
import { AddedLayers } from "./added-layers";

const usePart = vi.hoisted(() => vi.fn<(load: unknown, wanted: boolean) => { Part: (() => string) | null; failed: boolean; gone: boolean; retry: () => void }>(() => ({ Part: null, failed: false, gone: false, retry: () => {} })));
vi.mock("@/hooks/use-part", () => ({ usePart }));

const layer = (enabled: boolean): GisLayerConfig => ({ id: "a", name: "Placefile", url: "https://example.com/a.txt", fileName: null, format: "placefile", enabled, opacity: 1 });
const shows = (layers: GisLayerConfig[]) => {
  useGisStore.getInitialState().layers = layers; // what a page rendered on the server starts with
  const html = renderToString(createElement(AddedLayers));
  return { html, wanted: usePart.mock.lastCall![1] };
};
afterEach(() => void (useGisStore.getInitialState().layers = []));

it("asks for the code of added layers only when one is switched on", () => {
  expect(shows([]).wanted).toBe(false);
  expect(shows([layer(false)]).wanted).toBe(false);
  expect(shows([layer(false), layer(true)]).wanted).toBe(true);
});

it("shows them once it's there, and none when the last is switched off", () => {
  usePart.mockReturnValue({ Part: () => "layers", failed: false, gone: false, retry: () => {} });
  expect(shows([layer(true)]).html).toBe("layers");
  expect(shows([layer(false)]).html).toBe("");
});
