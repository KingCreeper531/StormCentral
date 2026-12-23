"use client";

import { useEffect, useState } from "react";

/** Whether `on` has been true for `ms` without a break. */
export function useLasting(on: boolean, ms: number) {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLasted(true), ms);
    return () => {
      clearTimeout(timer);
      setLasted(false);
    };
  }, [on, ms]);
  return on && lasted;
}
