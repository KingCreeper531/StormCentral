/** What of MapLibre's raster source and its tiles this needs. */
interface TileLike {
  setExpiryData(data: unknown): void;
  /** When it runs out (epoch ms), as told with an earlier load. */
  expirationTime?: number;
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
    if (Date.now() >= from && typeof tile.setExpiryData === "function") {
      // The tile's own, in front of its class's.
      tile.setExpiryData = () => {};
      // One from before is over by now, and with it left MapLibre would load the tile again at once, without end.
      tile.expirationTime = undefined;
    }
    return load.call(this, tile);
  };
}
