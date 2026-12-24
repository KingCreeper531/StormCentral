"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePart } from "./use-part";

const AGAIN_MS = 4000;

/** A part nobody sees (checks that run in the background): when its code can't be fetched, it's asked for again until it's there. */
export function usePersistentPart(load: () => Promise<React.ComponentType>, wanted: boolean) {
  const { Part, failed, retry } = usePart(load, wanted);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(retry, AGAIN_MS);
    return () => clearTimeout(timer);
  }, [failed, retry]);
  return { Part: wanted ? Part : undefined };
}

const never = () => () => {};

/** A part for one kind of app only, going by `here` (which doesn't change): nothing of it loads anywhere else, and it isn't in the server's page. */
export function usePartOnlyIn(here: () => boolean, load: () => Promise<React.ComponentType>) {
  return usePersistentPart(load, useSyncExternalStore(never, here, () => false));
}
