/**
 * Lets an old map go once it's removed. MapLibre keeps its listeners; they hold what the page was when they were set, and
 * that the map before: on a page that stays while its maps come and go (out of sight, another look), every one of them
 * would stay in memory.
 */
export function forgetOnceRemoved(map: { once(type: "remove", f: () => void): unknown }): void {
  // After the others that wait for it.
  map.once("remove", () => queueMicrotask(() => void Object.assign(map, { _listeners: {}, _oneTimeListeners: {}, _delegatedListeners: {} })));
}
