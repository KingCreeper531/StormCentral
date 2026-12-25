import { HttpError } from "../api/http";
import type { CanadaFrench } from "../canada-details";
import { canadaListOrLast, canadaWordsHeld } from "./canada-list";
import { ecccFrench } from "./hazards";
import type { Feed } from "./types";
import { badParams } from "./upstream";

/**
 * `id`, `version`: one of the map's Canadian alerts in French, as Environment Canada wrote it. From the lists that are
 * here anyway: the newest, and the one before for whoever's map is a minute behind. Only a server that has none yet, or
 * an old one, loads it for this; never a phone, for which it would be 3.7 MB. 404 where neither has that version.
 */
export const canadaFrenchFeed: Feed<CanadaFrench> = {
  path: "/api/canada-french",
  maxAge: 300,
  async load(sp) {
    const [id, version] = [sp.get("id") ?? "", sp.get("version") ?? ""];
    if (!/^eccc-[\w/-]{1,60}$/.test(id) || !/^[a-z0-9]{1,8}$/.test(version)) throw badParams("id and version required");
    const find = () => {
      for (const words of canadaWordsHeld()) {
        const french = ecccFrench(words, id, version);
        if (french) return french;
      }
      return null;
    };
    let french = find();
    if (!french && typeof window === "undefined") {
      await canadaListOrLast();
      french = find();
    }
    if (!french) throw new HttpError("No French text of that version", 404);
    return french;
  },
};
