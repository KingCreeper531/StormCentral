import { expect, it } from "vitest";
import { WAY_BOOT_SCRIPT } from "./sign-in-way";

/** Whether the page shows the fields before our code runs. */
function fields(search: string, way: string | null, window: object = {}) {
  const dataset: Record<string, string> = {};
  new Function("window", "Capacitor", "location", "localStorage", "document", WAY_BOOT_SCRIPT)(window, (window as { Capacitor?: object }).Capacitor, { search }, { getItem: () => way }, { documentElement: { dataset } });
  return "fields" in dataset;
}

it("shows the fields at once to who used a password here, or asks for them, and in our apps' own windows", () => {
  expect([fields("", null), fields("", "google"), fields("?step=ways", "password"), fields("?step=google", "password")]).toEqual([false, false, false, false]);
  expect([fields("", "password"), fields("", "code"), fields("?next=%2F", "password"), fields("?step=password&next=%2F", null)]).toEqual([true, true, true, true]);
  expect([fields("", null, { stormcentralDesktop: {} }), fields("", null, { Capacitor: { isNativePlatform: () => true } }), fields("", null, { Capacitor: { isNativePlatform: () => false } })]).toEqual([true, true, false]);
});
