"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { AirLayout } from "@/lib/broadcast/layout";
import { AirGraphics } from "./air-graphics";

/** "Hold the picture": the map as it was at that moment, over the one that moves on underneath, or that is a new one by now with another basemap. */
function HeldMap({ map: now }: { map: MlMap }) {
  const [map] = useState(now);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const copy = () => {
      const from = map.getCanvas();
      const to = canvas.current;
      if (!to) return;
      to.width = from.width;
      to.height = from.height;
      to.getContext("2d")?.drawImage(from, 0, 0);
    };
    // A map's canvas can only be read while it draws.
    map.once("render", copy);
    map.triggerRepaint();
    return () => {
      map.off("render", copy);
    };
  }, [map]);
  return <canvas ref={canvas} className="absolute inset-0 h-full w-full" />;
}

/** The on-air graphics over the map (or the Pro view's panels), as large as what they lie over. */
export function AirPicture({ layout, held, sizeRef }: { layout: AirLayout | null; /** The map to hold still. */ held?: MlMap | null; sizeRef?: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={sizeRef} className="air" aria-hidden>
      {held && <HeldMap map={held} />}
      {layout && <AirGraphics layout={layout} className="h-full w-full" />}
    </div>
  );
}
