"use client";

import { usePart } from "@/hooks/use-part";
import { cn } from "@/lib/utils";
import type { ForecastSource as Whole } from "./forecast-source";

const loadSource = () => import("./forecast-source").then((m) => m.ForecastSource);

/** <ForecastSource>, a line under the figures whose menu few people open: its code comes after the page, into a line kept for it. */
export function ForecastSource(props: React.ComponentProps<typeof Whole>) {
  const { Part } = usePart(loadSource);
  return Part ? <Part {...props} /> : <div className={cn("min-h-[1.875rem] pointer-coarse:min-h-11", props.className)} />;
}
