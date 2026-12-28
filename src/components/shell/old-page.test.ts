import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { page } from "@/lib/old-page";
import { OldPage } from "./old-page";

const now = vi.hoisted(() => ({ late: false, path: "/", alerts: [] as unknown[] }));
// Drawn without a browser: what its effect would find is there from the start.
vi.mock("react", async (real) => ({ ...(await real<typeof import("react")>()), useState: () => [now.late, () => {}], useEffect: () => {} }));
vi.mock("@/hooks/queries", () => ({ useAlertsHere: () => now.alerts }));

const said = (o: Partial<typeof now> = {}) => {
  Object.assign(now, { late: true, path: "/", alerts: [] }, o);
  vi.stubGlobal("location", { pathname: now.path });
  return renderToStaticMarkup(createElement(OldPage));
};

it("says that the page has to be loaded again once it couldn't do so itself, never beside a warning or on air", () => {
  expect(said()).toContain("There&#x27;s a new version of Storm Central. Reload the page to go on.");
  const alert = (event: string) => ({ id: event, event, tags: [], source: "nws", severity: "Severe" }) as unknown as WeatherAlert;
  expect(said({ alerts: [alert("Flood Advisory"), alert("Flood Warning"), alert("Winter Storm Warning"), alert("Extreme Heat Warning"), alert("Tornado Watch")] })).toContain("Reload");
  for (const quiet of [{ late: false }, { path: "/broadcast" }, { path: "/pro-window" }, { alerts: [alert("Tornado Warning")] }]) expect(said(quiet), JSON.stringify(quiet)).toBe("");
  // Canada's list and a tornado's warning right beside the place aren't in this one's: the page's bar has them.
  page.warned = true;
  expect(said()).toBe("");
  page.warned = "unsure";
  expect(said()).toContain("a new version");
  page.warned = false;
  // The red bar's own code is gone: nothing else on the page says a word then.
  page.cannotWarn = true;
  expect(said({ alerts: [alert("Tornado Warning")] })).toContain("A warning is in effect here, and this page can&#x27;t show it.");
  expect(said()).toContain("a new version");
  page.cannotWarn = false;
});
