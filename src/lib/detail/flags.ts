/** Which parts of the detailed map are on in this trial: localStorage "sc-detail", e.g. "ground,terrain,places,flood,base,bw". */
export type Part = "ground" | "bw" | "terrain" | "places" | "flood" | "base" | "over" | "hazard";
let parts: Set<string> | null = null;
export function detail(p: Part): boolean {
  if (typeof window === "undefined") return false;
  parts ??= new Set((localStorage.getItem("sc-detail") ?? "").split(",").filter(Boolean));
  return parts.has(p);
}
