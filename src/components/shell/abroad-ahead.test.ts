import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import { useAppStore } from "@/store/app-store";
import { useAbroadLeads } from "./abroad-ahead";

const leads = (warnings: object[], opening: object = { world: true, kind: "uncovered" }) => {
  const { lat, lon } = useAppStore.getState().location;
  const client = new QueryClient();
  client.setQueryData(["world", "place", lat.toFixed(3), lon.toFixed(3)], { sources: [], warnings });
  let said: boolean | undefined;
  const Ask = () => ((said = useAbroadLeads({ opening } as unknown as OpeningModel)), null);
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Ask)));
  return said;
};

it("wants the code for one that leads at the place, and for no other", () => {
  expect(leads([{ id: "a", leads: true }])).toBe(true);
  expect(leads([])).toBe(false);
  expect(leads([{ id: "a" }, { id: "b", leads: true, near: true }, { id: "c", leads: true, somewhere: true }])).toBe(false);
});

it("has the bar and its words come side by side, before the page is quiet, and again after a load that failed", () => {
  const host = readFileSync("src/components/opening/opening-host.tsx", "utf8");
  expect(host).toContain("const now = led || model.opening.warning != null;");
  expect(host).toContain("useKeptPart(loadInView, useQuiet() || now, now)");
  expect(readFileSync("src/components/shell/abroad-ahead.tsx", "utf8")).toContain("void preloadPart(loadAbroad);\n    onLeads();");
  expect(readFileSync("src/components/shell/warning-in-view.tsx", "utf8")).toContain("useKeptPart(loadAbroad, useAbroadLeads(model) && wants, true)");
});
