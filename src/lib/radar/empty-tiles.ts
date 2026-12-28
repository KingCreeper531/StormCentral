/** What of MapLibre's raster source, its map and its textures this needs. */
interface Picture {
  width: number;
  height: number;
}
interface TextureLike {
  update(image: unknown, options?: unknown): void;
}
interface PainterLike {
  context: { createTexture(image: unknown, ...more: unknown[]): TextureLike };
  getTileTexture(size: number): TextureLike | null;
}
interface SourceLike {
  map: { painter: PainterLike };
  loadTile(tile: unknown): Promise<void>;
}

/** One see-through pixel: MapLibre's own stand-in for a tile without a picture. */
const nothing = () => ({ width: 1, height: 1, data: new Uint8Array(4) });

/** A picture is looked at in squares of this size laid over each other: reading what was drawn is the slow part. */
const CELL = 128;
let pen: OffscreenCanvasRenderingContext2D | null = null;
/** Whether nothing at all is on a picture. */
export function isEmpty(picture: Picture & CanvasImageSource): boolean {
  // One column more, for a dot that has to come back: some browsers hand out blank pictures to those who read them.
  pen ??= new OffscreenCanvas(CELL + 1, CELL).getContext("2d", { willReadFrequently: true });
  if (!pen) return false;
  pen.clearRect(0, 0, CELL + 1, CELL);
  for (let y = 0; y < picture.height; y += CELL) for (let x = 0; x < picture.width; x += CELL) pen.drawImage(picture, x, y, CELL, CELL, 0, 0, CELL, CELL);
  pen.fillStyle = "#fff";
  pen.fillRect(CELL, 0, 1, 1);
  const seen = new Uint32Array(pen.getImageData(0, 0, CELL + 1, CELL).data.buffer);
  if (seen[CELL] !== 0xffffffff) {
    pen = null;
    return false;
  }
  seen[CELL] = 0;
  return !seen.some((px) => px !== 0);
}

/**
 * Most of a radar loop is tiles without rain, half of them on a stormy day and nearly all on a dry one. On the graphics
 * card each takes as much room as any other, 1.4 MB for one of NOAA's. From a source given to this, such a tile takes a
 * single pixel, which looks the same: MapLibre does that itself for a tile that comes without a picture. Its source makes
 * its textures from what it finds on its map, so it's shown one that looks at each picture first. A source of another
 * make is left as it is.
 */
export function leaveEmpty(source: unknown, empty: typeof isEmpty = isEmpty): void {
  const s = source as Partial<SourceLike> | undefined;
  const load = s?.loadTile;
  const painter = s?.map?.painter;
  if (!s || typeof load !== "function" || typeof painter?.getTileTexture !== "function" || typeof painter.context?.createTexture !== "function") return;
  if (typeof ImageBitmap === "undefined" || typeof OffscreenCanvas === "undefined") return;
  const seen = (image: unknown): image is ImageBitmap => image instanceof ImageBitmap && image.width > 1;
  const createTexture = (image: unknown, ...more: unknown[]): TextureLike => {
    let use = image;
    try {
      if (seen(image) && empty(image)) use = nothing();
    } catch {
      // Then it's drawn as it is.
    }
    // One that another tile is done with, as MapLibre does it.
    const left = painter.getTileTexture((use as Picture).width);
    if (!left) return painter.context.createTexture(use, ...more);
    left.update(use, more[1]);
    return left;
  };
  const context = Object.create(painter.context, { createTexture: { value: createTexture } });
  const looking = Object.create(painter, { context: { value: context }, getTileTexture: { value: () => null } });
  const map = Object.create(s.map!, { painter: { value: looking } });
  s.loadTile = function (this: SourceLike, tile: unknown) {
    return load.call(Object.create(this, { map: { value: map } }), tile);
  };
}
