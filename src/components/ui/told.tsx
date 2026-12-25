"use client";

import { useEffect, useState } from "react";

/** How long the words must stand before they're told: not after every letter typed, nor every step on the way. */
const TELL_MS = 500;

/**
 * Told by a screen reader, seen by nobody. The region is there before its words: one that comes with them is often
 * passed over. Render it always and change `children`; null says nothing.
 */
export function Told({ children }: { children: string | null }) {
  const [told, setTold] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTold(children ?? ""), children ? TELL_MS : 0);
    return () => clearTimeout(timer);
  }, [children]);
  return (
    <p role="status" className="sr-only print:hidden">
      {told}
    </p>
  );
}
