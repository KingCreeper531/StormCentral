"use client";

import { useCallback, useEffect, useState } from "react";
import { fileGone } from "@/lib/file-gone";

type Load<P> = () => Promise<React.ComponentType<P>>;

/** What has loaded before is there at once the next time. */
const loaded = new WeakMap<object, unknown>();

/** Whether a part's code is here. */
export const isLoaded = <P,>(load: Load<P>): boolean => loaded.has(load);

/** Gets a part's code before it's wanted, so it's there at once then. If that fails, usePart asks again when the time comes. */
export const preloadPart = <P,>(load: Load<P>): Promise<void> =>
  load().then(
    (Part) => void loaded.set(load, Part),
    () => {},
  );

/**
 * A part of the app whose code loads when it's first `wanted`. Unlike next/dynamic, a load that fails (no connection)
 * doesn't take the page down: `failed` says so, `retry` tries again, and so does the connection when it's back. `gone`:
 * the server no longer has the file, so only loading the page again helps (lib/file-gone).
 * `load` has to be the same function every time, outside the component.
 */
export function usePart<P>(load: Load<P>, wanted = true) {
  const [part, setPart] = useState<{ Part: React.ComponentType<P> } | null>(() => {
    const Part = loaded.get(load) as React.ComponentType<P> | undefined;
    return Part ? { Part } : null;
  });
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const missing = wanted && !part && !failed;
  useEffect(() => {
    if (!missing) return;
    let on = true;
    load().then(
      (Part) => {
        loaded.set(load, Part);
        if (on) setPart({ Part });
      },
      async (err) => {
        const old = await fileGone(err);
        if (!on) return;
        setGone(old);
        setFailed(true);
      },
    );
    return () => {
      on = false;
    };
  }, [missing, load]);
  const retry = useCallback(() => setFailed(false), []);
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed, retry]);
  return { Part: part?.Part, failed: failed && wanted, gone, retry };
}
