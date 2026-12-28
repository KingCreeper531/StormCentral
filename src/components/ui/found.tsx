"use client";

import { createContext, useContext } from "react";

/** What a search above some controls has found, by the words on them. `null`: nobody is searching. */
export interface Hits {
  /** The rows' own words, as keys for `t`. */
  rows: ReadonlySet<string>;
  /** The headings they stand under, in the person's language. */
  groups: ReadonlySet<string>;
}

export const FoundContext = createContext<Hits | null>(null);

/** One row (or several that belong together): it steps aside while a search above it looks for something else. */
export function Found({ is, children }: { is: string | readonly string[]; children: React.ReactNode }) {
  const hits = useContext(FoundContext);
  return !hits || (typeof is === "string" ? hits.rows.has(is) : is.some((name) => hits.rows.has(name))) ? children : null;
}
