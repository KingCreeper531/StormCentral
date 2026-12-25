import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insideOutline } from "./us-outline-exact";

const WINDSOR = [42.314, -83.036] as const;
const DETROIT = [42.332, -83.046] as const;
/** In Detroit, by the river: rounded to the key's two decimals it's in Windsor. */
const RIVERSIDE = [42.322, -83.05] as const;
const NORMAN = [35.22, -97.44] as const;
/** The outline's file comes when `arrive` is called. */
let arrive: () => void;
let lib: typeof import("./border-forecast");
let outline: typeof import("./us-outline");

beforeEach(async () => {
  vi.resetModules();
  const file = new Promise<void>((r) => (arrive = r));
  vi.doMock("./us-outline-exact", async () => (await file, { insideOutline }));
  outline = await import("./us-outline");
  lib = await import("./border-forecast");
});

/** A forecast on the page, worked out as the app does it: with the outline, or with the guess "in the states". */
function show(client: QueryClient, [lat, lon]: readonly [number, number], load = async () => {}) {
  const asked = vi.fn(async () => {
    const us = outline.in48(lat, lon) ?? true;
    await load();
    return { us };
  });
  const seen = new QueryObserver(client, { queryKey: ["forecast", Math.round(lat * 100) / 100, Math.round(lon * 100) / 100], meta: { place: { lat, lon } }, queryFn: asked });
  seen.subscribe(() => {});
  return { asked, us: () => seen.getCurrentResult().data?.us };
}

describe("a forecast at the border", () => {
  it("is asked for once more when the outline says otherwise, and only that one", async () => {
    const client = new QueryClient();
    lib.putRightAtTheBorder(client);
    const [windsor, ...inside] = [show(client, WINDSOR), show(client, DETROIT), show(client, RIVERSIDE), show(client, NORMAN)];
    await vi.waitFor(() => expect([windsor, ...inside].map((f) => f.us())).toEqual([true, true, true, true]));
    arrive();
    await vi.waitFor(() => expect(windsor.us()).toBe(false));
    await new Promise((r) => setTimeout(r, 20));
    expect([windsor, ...inside].map((f) => f.asked.mock.calls.length)).toEqual([2, 1, 1, 1]);
  });

  it("is too when the outline came while it was on its way", async () => {
    const client = new QueryClient();
    lib.putRightAtTheBorder(client);
    let answer = () => {};
    const windsor = show(client, WINDSOR, () => new Promise((r) => (answer = r)));
    arrive();
    await outline.loadOutline();
    answer();
    await vi.waitFor(() => expect(windsor.asked).toHaveBeenCalledTimes(2));
    answer();
    await vi.waitFor(() => expect(windsor.us()).toBe(false));
    await new Promise((r) => setTimeout(r, 20));
    expect(windsor.asked).toHaveBeenCalledTimes(2);
  });

  it("stays as it is when nothing listens any more", async () => {
    const client = new QueryClient();
    const stop = lib.putRightAtTheBorder(client);
    const windsor = show(client, WINDSOR);
    await vi.waitFor(() => expect(windsor.us()).toBe(true));
    stop();
    arrive();
    await outline.loadOutline();
    await new Promise((r) => setTimeout(r, 20));
    expect(windsor.asked).toHaveBeenCalledTimes(1);
  });
});
