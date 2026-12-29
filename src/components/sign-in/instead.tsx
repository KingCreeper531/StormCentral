"use client";

import { MailCheck, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { TITLE } from "./form";

/** What took the form's place, read out and where the keyboard goes on. */
export function Instead({ title, Icon = MailCheck, children }: { title: string; Icon?: LucideIcon; children: React.ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  // Nobody chose it: no ring around it.
  useEffect(() => head.current?.focus({ focusVisible: false } as FocusOptions), []);
  return (
    <>
      <Icon className="mb-3 size-6 text-ink-2" strokeWidth={1.75} aria-hidden />
      <h1 ref={head} tabIndex={-1} className={`${TITLE} outline-none`}>
        {title}
      </h1>
      {children}
    </>
  );
}
