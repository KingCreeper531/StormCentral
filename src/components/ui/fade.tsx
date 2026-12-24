"use client";

import { memo, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

/** As long as `.fade` and `.rise` in globals.css, and a frame more. */
const LEAVING_MS = 220;

/** What closed stays as it was while it fades: without the text that's cleared for the next time. */
const Still = memo(
  function Still({ children }: { still: boolean; children: React.ReactNode }) {
    return children;
  },
  (_, next) => next.still,
);

/** A layer that fades in while `show` is on, and out before it leaves the page. For dialogs over the page. */
export function Fade({ show, className, children, ...rest }: { show: boolean } & React.ComponentProps<"div">) {
  const [shown, setShown] = useState(show);
  const [leaving, setLeaving] = useState(false);
  if (shown !== show) {
    setShown(show);
    setLeaving(!show);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), LEAVING_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  if (!show && !leaving) return null;
  return (
    <div {...rest} data-leaving={show ? undefined : ""} className={cn("fade", className)}>
      <Still still={!show}>{children}</Still>
    </div>
  );
}
