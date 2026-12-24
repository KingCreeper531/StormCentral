"use client";

import { useEffect } from "react";
import { usePart } from "@/hooks/use-part";

const AGAIN_MS = 5_000;

/**
 * A part of the map that belongs to a layer few people have on (`on`): nobody else loads its code. A load that fails is tried again until it's there, unless the server no longer has the file.
 * `load` has to be the same function every time.
 */
export function LayerPart<P extends object>({ load, on = true, props }: { load: () => Promise<React.ComponentType<P>>; on?: boolean; props: P }) {
  const { Part, failed, gone, retry } = usePart(load, on);
  useEffect(() => {
    if (!failed || gone) return;
    const timer = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(timer);
  }, [failed, gone, retry]);
  return on && Part ? <Part {...props} /> : null;
}
