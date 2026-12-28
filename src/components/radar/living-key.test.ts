import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { MAP } from "@/lib/i18n/es/map";
import { NOT_THERE, useLivingStore } from "@/store/living-store";
import { GRAYS, LivingNow, PAUSED } from "../map/living-now";
import { LivingKey } from "./living-key";

const key = () => renderToString(createElement(LivingKey));
const settings = (on = true) => renderToString(createElement(LivingNow, { on, covered: false }));
const initial = useLivingStore.getInitialState();
const nothing = { ...NOT_THERE };
const have = (state: Partial<typeof initial>) => void Object.assign(initial, nothing, state);

describe("a living map this device can't draw fast enough", () => {
  afterEach(() => have({}));
  it("says so in the key and under its switch, and nothing of what isn't drawn", () => {
    have({ slow: true });
    const words = PAUSED.replace("'", "&#x27;");
    expect(key()).toContain(words);
    expect(settings()).toContain(words);
    expect(settings()).not.toContain("Snow on the ground");
    expect(settings(false)).not.toContain(words);
  });
  it("is said in Spanish too", () => expect(MAP[PAUSED]).toContain("en pausa"));
  it("says nothing of it otherwise", () => {
    have({});
    expect(key()).toBe("");
    expect(settings()).not.toContain("paused");
  });
});

describe("the key while something hides the ground", () => {
  afterEach(() => have({}));
  const view = { look: "dark", night: 1, rivers: [], close: false, home: true, lights: false, grays: false, field: false } as const;
  const drawn = { snow: null, wet: 1, green: 1, rivers: 1 };
  it("says why there's no snow on the velocity picture, and not that it can't be had", () => {
    have({ drawn, view: { ...view, grays: true } });
    for (const said of [key(), settings()]) {
      expect(said).toContain(GRAYS);
      expect(said).not.toContain("available right now");
    }
  });
  it("says that a field over the whole map leaves the ground plain", () => {
    have({ drawn, view: { ...view, field: true } });
    expect(key()).toContain("the ground is plain");
    have({ drawn, view });
    expect(key()).not.toContain("the ground is plain");
  });
});
