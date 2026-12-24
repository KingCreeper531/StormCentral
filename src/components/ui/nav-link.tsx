"use client";

import Link from "next/link";
import { useState } from "react";
import { useSoon } from "@/hooks/use-soon";

/**
 * A link that's on every page. The page behind it is fetched ahead like behind any link, but not while the page in front
 * is still starting: with the pointer or finger on it, or once the page is quiet.
 */
export function NavLink(props: Omit<React.ComponentProps<typeof Link>, "prefetch">) {
  const soon = useSoon();
  const [near, setNear] = useState(false);
  const come = () => setNear(true);
  return <Link {...props} prefetch={near || soon ? undefined : false} onPointerEnter={come} onPointerDown={come} onFocus={come} />;
}
