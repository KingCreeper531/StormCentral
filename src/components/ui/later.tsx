"use client";

import { usePart } from "@/hooks/use-part";

/**
 * A part that isn't in the page's first load: its code comes when it's first on screen, and until then there's nothing in
 * its place. `load` as for usePart; with `untilThere` around it a file that didn't come is asked for again. Never
 * next/dynamic or React.lazy: a file that fails there takes the whole page down, and the warnings on it.
 */
export function later<P extends object>(load: () => Promise<React.ComponentType<P>>) {
  return function Later(props: P) {
    const { Part } = usePart(load);
    return Part ? <Part {...props} /> : null;
  };
}
