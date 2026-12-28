import "server-only";

let reaches: Promise<Record<string, number[][]>> | null = null;
/** Which water belongs to which gauge (scripts/living/make-rivers.ts). Read when it's first needed. */
export const reachesByGauge = () => (reaches ??= import("@/lib/living/reaches.json").then((m) => m.default as unknown as Record<string, number[][]>));
