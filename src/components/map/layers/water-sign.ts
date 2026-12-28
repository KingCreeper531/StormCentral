import { useEffect } from "react";
import { GLYPHS } from "@/lib/map-glyphs";
import { mapAlive, useMapContext } from "../map-context";

/** The small marks of what water can do here: white on a blue tile, unlike any warning's color and any storm's sign. */
const DRAWING = {
  crossing: GLYPHS.flood,
  // The wall, and the water behind it.
  dam: ["M15 3h3.5L22 21h-7z", "M1.5 8c1.5 0 1.5 1.5 3 1.5S6.5 8 8 8s1.5 1.5 3 1.5", "M1.5 16c1.5 0 1.5 1.5 3 1.5S6.5 16 8 16s1.5 1.5 3 1.5"],
} as const;
export type WaterSign = keyof typeof DRAWING;
export const SIGN_BLUE = "#1559b0";
const RATIO = 2;
const SIZE = 20;

function draw(kind: WaterSign): ImageData | null {
  const px = SIZE * RATIO;
  const g = Object.assign(document.createElement("canvas"), { width: px, height: px }).getContext("2d");
  if (!g) return null;
  g.scale(RATIO, RATIO);
  g.beginPath();
  g.roundRect(0, 0, SIZE, SIZE, 5);
  g.fillStyle = "#ffffff";
  g.fill();
  g.beginPath();
  g.roundRect(1.25, 1.25, SIZE - 2.5, SIZE - 2.5, 4);
  g.fillStyle = SIGN_BLUE;
  g.fill();
  g.translate(4, 4);
  g.scale((SIZE - 8) / 24, (SIZE - 8) / 24);
  g.strokeStyle = "#ffffff";
  g.lineWidth = 3;
  g.lineCap = g.lineJoin = "round";
  for (const d of DRAWING[kind]) g.stroke(new Path2D(d));
  return g.getImageData(0, 0, px, px);
}

/** The image's name on the map. The map asks for it when a layer needs it, so it can come after the layer. */
export function useWaterSign(kind: WaterSign): string {
  const { map } = useMapContext();
  const id = `water-${kind}`;
  useEffect(() => {
    if (!mapAlive(map)) return;
    const image = map.hasImage(id) ? null : draw(kind);
    if (image) map.addImage(id, image, { pixelRatio: RATIO });
  }, [map, id, kind]);
  return id;
}
