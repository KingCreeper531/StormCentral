"use client";

import { usePart } from "@/hooks/use-part";
import type { ModelFieldProps } from "./model-field-layer";

const load = () => import("./model-field-layer").then((m) => m.ModelFieldLayer);

/** The model map. It's off unless somebody turns it on, so its painting comes then; without a connection it's asked for again once there is one, like its data. */
export function ModelField(props: ModelFieldProps) {
  const { Part } = usePart(load);
  return Part ? <Part {...props} /> : null;
}
