"use client";

import { useCallback, useEffect, useState } from "react";
import { ownOn } from "@/lib/radar/own/on";
import { isOwnSource, type OwnSourceId } from "@/lib/radar/own/tiles";
import { PRO_PRODUCTS, type ProProductId } from "@/lib/pro/products";

/** Whether a Professional product can be had as far as our own server goes: those it makes no pictures for aren't offered. */
export function useOffered(): (id: ProProductId) => boolean {
  const [on, setOn] = useState<readonly OwnSourceId[]>([]);
  useEffect(() => {
    let alive = true;
    ownOn().then((x) => alive && setOn(x), () => {});
    return () => {
      alive = false;
    };
  }, []);
  return useCallback((id: ProProductId) => {
    const p = PRO_PRODUCTS[id];
    return p.kind !== "intl" || !isOwnSource(p.source) || on.includes(p.source);
  }, [on]);
}
