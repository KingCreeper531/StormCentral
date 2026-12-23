"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { copySettled } from "@/lib/broadcast/held-map";
import type { AirLayout } from "@/lib/broadcast/layout";
import { AirGraphics } from "./air-graphics";

/** "Hold the picture": the map as it was at that moment, over the one that moves on underneath, or that is a new one by now with another basemap. */
function HeldMap({ map: now, moved }: { map: MlMap; moved: boolean }) {
  const [map] = useState(now);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copied = useRef(false);
  useEffect(() => {
    if (moved && copied.current) return;
    const copy = () => {
      const from = map.getCanvas();
      const to = canvas.current;
      if (!to) return;
      to.width = from.width;
      to.height = from.height;
      to.getContext("2d")?.drawImage(from, 0, 0);
      copied.current = true;
    };
    return copySettled(map, copy, { moved });
  }, [map, moved]);
  return <canvas ref={canvas} className="absolute inset-0 h-full w-full" />;
}

/** The on-air graphics over the map (or the Pro view's panels), as large as what they lie over. */
export function AirPicture({ layout, held, moved = false, sizeRef }: { layout: AirLayout | null; /** The map to hold still. */ held?: MlMap | null; /** The loop has left the scan that's held. */ moved?: boolean; sizeRef?: (el: HTMLDivElement | null) => void }) {
  return (
    <div ref={sizeRef} className="air" aria-hidden>
      {held && <HeldMap map={held} moved={moved} />}
      {layout && <AirGraphics layout={layout} className="h-full w-full" />}
    </div>
  );
}
