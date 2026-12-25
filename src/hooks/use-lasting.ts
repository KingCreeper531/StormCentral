"use client";

import { useEffect, useState } from "react";

/** Whether `on` has been true for `ms` without a break. `of`: what it's said of; for another one the time starts anew. */
export function useLasting(on: boolean, ms: number, of?: string) {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLasted(true), ms);
    return () => {
      clearTimeout(timer);
      setLasted(false);
    };
  }, [on, ms, of]);
  return on && lasted;
}
