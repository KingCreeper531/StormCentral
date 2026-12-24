/** What of MapLibre's raster source and its tiles this needs. */
interface TileLike {
  setExpiryData(data: unknown): void;
}
interface SourceLike {
  loadTile(tile: TileLike): Promise<void>;
}

/**
 * MapLibre asks for a tile again as soon as its server's "good for" has run out. For a picture whose address names its
 * model run and time that's the same picture again: with IEM's 5 minutes, all of a forecast loop's, 12 times an hour.
 * From `from` on (epoch ms) such a source keeps what it has. A source of another make is left as it is.
 */
export function keepTiles(source: unknown, from: number): void {
  const s = source as Partial<SourceLike> | undefined;
  const load = s?.loadTile;
  if (!s || typeof load !== "function") return;
  s.loadTile = function (this: SourceLike, tile: TileLike) {
    // The tile's own, in front of its class's.
    if (Date.now() >= from && typeof tile.setExpiryData === "function") tile.setExpiryData = () => {};
    return load.call(this, tile);
  };
}
