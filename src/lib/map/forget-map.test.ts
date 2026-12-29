import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { forgetOnceRemoved } from "./forget-map";

it("leaves an old map without anybody who listened, once they've all heard that it's gone", async () => {
  const heard: string[] = [];
  type Lists = Record<string, (() => void)[]>;
  const map = {
    _listeners: { moveend: [() => heard.push("moved")] } as Lists,
    _oneTimeListeners: {} as Lists,
    /** Those of a layer. */
    _delegatedListeners: { click: [() => heard.push("clicked")] } as Lists,
    once(type: string, f: () => void) {
      (this._oneTimeListeners[type] ??= []).push(f);
    },
  };
  forgetOnceRemoved(map);
  map.once("remove", () => heard.push("gone"));
  expect(map._listeners.moveend).toHaveLength(1);
  map._oneTimeListeners.remove!.forEach((f) => f());
  await Promise.resolve();
  expect(heard).toEqual(["gone"]);
  expect([map._listeners, map._oneTimeListeners, map._delegatedListeners]).toEqual([{}, {}, {}]);
});

it("MapLibre still keeps them there, and lets one be taken off that it doesn't have", () => {
  const code = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-dev.mjs", "utf8");
  for (const line of ["_removeEventListener(type, listener, this._listeners);", "_removeEventListener(type, listener, this._oneTimeListeners);", "if (listenerList?.[type]) {", "if (!this._delegatedListeners?.[type]) return;", "this._delegatedListeners[type] ||= [];"]) expect(code).toContain(line);
  // The built one has the names too: they aren't shortened.
  const built = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.mjs", "utf8");
  for (const name of ["_listeners", "_oneTimeListeners", "_delegatedListeners"]) expect(built).toContain(`this.${name}`);
});
