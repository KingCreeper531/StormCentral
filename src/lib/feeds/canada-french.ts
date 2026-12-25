import { HttpError } from "../api/http";
import type { CanadaFrench } from "../canada-details";
import { canadaListHeld, canadaListOrLast, type CanadaList } from "./canada-list";
import { ecccFrench } from "./hazards";
import type { Feed } from "./types";
import { badParams } from "./upstream";

/**
 * `id`, `version`: one of the map's Canadian alerts in French, as Environment Canada wrote it. From the list that is here
 * anyway; our server looks into a newer one (a minute old at most) when that one doesn't have it, a phone doesn't: for it that would be 3.7 MB. 404
 * where the list has another version of it, or none.
 */
export const canadaFrenchFeed: Feed<CanadaFrench> = {
  path: "/api/canada-french",
  maxAge: 300,
  async load(sp) {
    const [id, version] = [sp.get("id") ?? "", sp.get("version") ?? ""];
    if (!/^eccc-[\w/-]{1,60}$/.test(id) || !/^[a-z0-9]{1,8}$/.test(version)) throw badParams("id and version required");
    const held = canadaListHeld();
    const inIt = (list: CanadaList | null) => list && ecccFrench(list.features, id, version);
    const french = inIt(held) ?? (typeof window === "undefined" ? inIt(await canadaListOrLast()) : null);
    if (!french) throw new HttpError("No French text of that version", 404);
    return french;
  },
};
