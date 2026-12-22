import { Fragment } from "react";

/** A translated template with React nodes in its `{placeholders}`: a link or a bold figure inside a sentence. */
export function rich(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/\{(\w+)\}/g).map((s, i) => (i % 2 ? <Fragment key={i}>{parts[s] ?? `{${s}}`}</Fragment> : s));
}
