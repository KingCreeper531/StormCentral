"use client";

import { useKeptPart } from "@/hooks/use-kept-part";
import { PanelBoundary } from "../ui/panel-boundary";
import type * as World from "../world/world-place";

const load = () => import("../world/world-place").then((m) => m.WorldPart);

/** One of the parts that tell of another country's own warnings; `otherwise` until its code and its answer are here. */
export function WorldPart(props: React.ComponentProps<typeof World.WorldPart>) {
  const { Part } = useKeptPart(load, true, true);
  return Part ? (
    <PanelBoundary name="world-warnings" fallback={() => props.otherwise}>
      <Part {...props} />
    </PanelBoundary>
  ) : (
    props.otherwise
  );
}
