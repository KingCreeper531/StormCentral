import { describe, expect, it } from "vitest";
import { defaultDailyLayout, normalizeDailyLayout, type DailyItem } from "./daily-layout";
import { dailyPage } from "./daily-page";
import { canMoveDailyItem, columnMatters, dailySections, moveDailyItem } from "./daily-sections";

describe("daily layout", () => {
  it("defaults to every panel, visible, in the standard order", () => {
    const d = defaultDailyLayout();
    // The storm card leads (it renders only when a storm is coming), then current conditions.
    expect(d[0]).toEqual({ id: "storms", col: "full", hidden: false });
    expect(d[1]).toEqual({ id: "hero", col: "main", hidden: false });
    expect(d.every((x) => !x.hidden)).toBe(true);
    expect(new Set(d.map((x) => x.id)).size).toBe(d.length);
  });

  it("cleans saved layouts and slots in panels added later", () => {
    const saved = [
      { id: "radar", col: "full", hidden: false },
      { id: "hero", col: "bogus", hidden: true },
      { id: "radar", col: "side" }, // repeat
      { id: "nope", col: "main" },
    ];
    const n = normalizeDailyLayout(saved);
    // "storms" has no predecessor, so it goes first.
    expect(n[0]!.id).toBe("storms");
    expect(n[1]).toEqual({ id: "radar", col: "full", hidden: false });
    expect(n.find((x) => x.id === "hero")).toEqual({ id: "hero", col: "main", hidden: true });
    expect(n).toHaveLength(defaultDailyLayout().length);
    // Missing panels follow their default predecessor: "severe" after "radar", "nowcast" after "hero".
    expect(n[2]!.id).toBe("severe");
    const hero = n.findIndex((x) => x.id === "hero");
    expect(n[hero + 1]!.id).toBe("nowcast");
    expect(normalizeDailyLayout("junk")).toEqual(defaultDailyLayout());
  });

  it("moves among visible panels, skipping hidden ones", () => {
    const l: DailyItem[] = [
      { id: "hero", col: "main", hidden: false },
      { id: "nowcast", col: "side", hidden: true },
      { id: "hourly", col: "main", hidden: false },
    ];
    expect(moveDailyItem(l, "hourly", -1).map((x) => x.id)).toEqual(["hourly", "nowcast", "hero"]);
    expect(moveDailyItem(l, "hero", -1)).toBe(l);
    expect(moveDailyItem(l, "hourly", 1)).toBe(l);
  });

  it("on wide screens moves within the column, or past full-width panels", () => {
    const l: DailyItem[] = [
      { id: "hero", col: "main", hidden: false },
      { id: "nowcast", col: "side", hidden: false },
      { id: "hourly", col: "main", hidden: false },
      { id: "severe", col: "full", hidden: false },
      { id: "radar", col: "side", hidden: false },
    ];
    // Hourly swaps with Hero (same column), not Next 3 hours.
    expect(moveDailyItem(l, "hourly", -1, true).map((x) => x.id)).toEqual(["hourly", "nowcast", "hero", "severe", "radar"]);
    // Radar steps up past the full-width outlook.
    expect(moveDailyItem(l, "radar", -1, true).map((x) => x.id)).toEqual(["hero", "nowcast", "hourly", "radar", "severe"]);
    expect(canMoveDailyItem(l, "nowcast", -1, true)).toBe(false);
    expect(canMoveDailyItem(l, "nowcast", -1, false)).toBe(true);
  });

  it("groups columns into sections split by full-width panels", () => {
    const s = dailySections([
      { id: "hero", col: "main", hidden: false },
      { id: "nowcast", col: "side", hidden: false },
      { id: "severe", col: "full", hidden: false },
      { id: "hourly", col: "main", hidden: false },
    ]);
    expect(s.map((x) => x.kind)).toEqual(["split", "full", "split"]);
    expect(s[0]).toMatchObject({ main: [{ id: "hero" }], side: [{ id: "nowcast" }] });
  });
});

describe("dailyPage", () => {
  const STORED = ["storms", "hero", "nowcast", "hourly", "radar", "severe", "conditions", "outlook", "sunmoon", "notes", "climate", "rainfall", "fire", "reports"] as const;
  const shown = (layout: DailyItem[]) => layout.filter((x) => !x.hidden);
  const page = (layout: DailyItem[]) => {
    const p = dailyPage(shown(layout));
    return { top: [...p.top], designed: p.designed && [...p.designed], saved: p.saved.map((x) => `${x.id}:${x.col}`) };
  };
  /** Every visible panel is drawn once and no hidden one is. */
  const drawn = (layout: DailyItem[]) => {
    const p = dailyPage(shown(layout));
    return [...p.top, ...(p.designed ?? []), ...p.saved.map((x) => x.id)].sort();
  };
  const visibleIds = (layout: DailyItem[]) => shown(layout).map((x) => x.id).sort();
  const hide = (...ids: string[]) => defaultDailyLayout().map((x) => ({ ...x, hidden: ids.includes(x.id) }));

  it("draws the default as designed", () => {
    expect(page(defaultDailyLayout())).toEqual({
      top: ["storms", "hero", "nowcast", "hourly", "radar", "outlook"],
      designed: ["severe", "conditions", "sunmoon", "notes", "climate", "rainfall", "fire", "reports"],
      saved: [],
    });
  });

  it("treats a saved copy of the default, as every synced account has it, the same", () => {
    const saved = JSON.parse(JSON.stringify(defaultDailyLayout())) as unknown;
    expect(page(normalizeDailyLayout(saved))).toEqual(page(defaultDailyLayout()));
  });

  it("closes up around hidden panels without becoming another page", () => {
    const layout = hide("radar", "fire", "nowcast");
    expect(page(layout)).toEqual({ top: ["storms", "hero", "hourly", "outlook"], designed: ["severe", "conditions", "sunmoon", "notes", "climate", "rainfall", "reports"], saved: [] });
    expect(drawn(layout)).toEqual(visibleIds(layout));
  });

  it("everything hidden", () => {
    expect(page(hide(...STORED))).toEqual({ top: [], designed: [], saved: [] });
  });

  it("only one panel, whichever it is", () => {
    for (const id of STORED) {
      const layout = hide(...STORED.filter((x) => x !== id));
      const p = page(layout);
      expect(drawn(layout)).toEqual([id]);
      expect(p.saved).toEqual([]);
      expect(p.top).toEqual(["storms", "hero", "nowcast", "hourly", "radar", "outlook"].includes(id) ? [id] : []);
    }
  });

  it("everything full width: their order, one under the other", () => {
    const layout = defaultDailyLayout().map((x) => ({ ...x, col: "full" as const }));
    const p = page(layout);
    // The opening has the storms and the temperature at the top anyway; the map comes where they put it.
    expect(p.top).toEqual(["storms", "hero"]);
    expect(p.saved).toEqual(["nowcast", "hourly", "radar", "severe", "conditions", "outlook", "sunmoon", "notes", "climate", "rainfall", "fire", "reports"].map((id) => `${id}:full`));
    expect(drawn(layout)).toEqual(visibleIds(layout));
  });

  it("the reversed order stays reversed, with nothing pulled up", () => {
    const layout = defaultDailyLayout().reverse();
    const p = page(layout);
    expect(p.top).toEqual([]);
    expect(p.saved.map((x) => x.split(":")[0])).toEqual([...STORED].reverse());
  });

  it("a panel moved further down leaves the top of the page alone", () => {
    const layout = moveDailyItem(defaultDailyLayout(), "conditions", 1, true);
    const p = page(layout);
    expect(p.top).toEqual(["storms", "hero", "nowcast", "hourly", "radar"]);
    expect(p.designed).toBeNull();
    expect(p.saved.map((x) => x.split(":")[0])).toEqual(["severe", "sunmoon", "outlook", "conditions", "notes", "climate", "rainfall", "fire", "reports"]);
    expect(drawn(layout)).toEqual(visibleIds(layout));
  });

  it("a panel given another column keeps it", () => {
    const layout = defaultDailyLayout().map((x) => (x.id === "fire" ? { ...x, col: "main" as const } : x));
    expect(page(layout).saved).toContain("fire:main");
    expect(page(layout).top).toEqual(["storms", "hero", "nowcast", "hourly", "radar"]);
  });

  it("the ten days moved first come first", () => {
    let layout = defaultDailyLayout();
    layout = [layout.find((x) => x.id === "outlook")!, ...layout.filter((x) => x.id !== "outlook")];
    expect(page(layout).top).toEqual([]);
    expect(page(layout).saved[0]).toBe("outlook:side");
  });

  it("the map moved above the temperature still opens the page", () => {
    const layout = normalizeDailyLayout([
      { id: "radar", col: "full" },
      ...defaultDailyLayout()
        .filter((x) => x.id !== "radar")
        .map((x) => (x.id === "hourly" ? { ...x, col: "full" } : x)),
    ]);
    const p = page(layout);
    expect(p.top).toEqual(["radar", "storms", "hero"]);
    expect(p.saved).toContain("hourly:full");
    expect(drawn(layout)).toEqual(visibleIds(layout));
  });

  it("the temperature and the storms open the page alike in either order and any column", () => {
    const up = moveDailyItem(defaultDailyLayout(), "hero", -1, true);
    expect(up.map((x) => x.id).slice(0, 2)).toEqual(["hero", "storms"]);
    expect(new Set(page(up).top)).toEqual(new Set(page(defaultDailyLayout()).top));
    expect(page(up).designed).toEqual(page(defaultDailyLayout()).designed);
    for (const col of ["main", "side", "full"] as const) {
      const layout = defaultDailyLayout().map((x) => (x.id === "hero" ? { ...x, col } : x));
      expect(page(layout)).toEqual(page(defaultDailyLayout()));
    }
  });

  it("offers a column only where it changes the page", () => {
    const all = shown(defaultDailyLayout());
    expect(all.filter((x) => !columnMatters(all, x.id)).map((x) => x.id)).toEqual(["storms", "hero"]);
    // Moved down the page they're panels like the others.
    const down = shown(moveDailyItem(defaultDailyLayout(), "hero", 1, true));
    expect(columnMatters(down, "hero")).toBe(true);
    expect(columnMatters(down, "storms")).toBe(false);
  });

  it("a layout from the first version, with panels missing and one unknown", () => {
    const layout = normalizeDailyLayout([
      { id: "reports", col: "full", hidden: false },
      { id: "outlook", col: "main", hidden: false },
      { id: "hero", col: "side", hidden: false },
      { id: "climate", col: "side", hidden: true },
      { id: "tides", col: "main", hidden: false },
    ]);
    expect(layout).toHaveLength(14);
    const p = page(layout);
    expect(p.top).toEqual(["storms"]); // new to them: added where the default has it, at the top
    expect(p.saved.slice(0, 1)).toEqual(["reports:full"]);
    expect(p.saved.findIndex((x) => x === "reports:full")).toBeLessThan(p.saved.findIndex((x) => x === "outlook:main"));
    expect(drawn(layout)).toEqual(visibleIds(layout));
    expect(drawn(layout)).not.toContain("climate");
  });
});
