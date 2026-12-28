import { type Search } from "./none";

/** What a search box may say of the places it asked for: "none" only when everybody who was asked has answered. */
export function searchState(asked: readonly Search[]): "waits" | "found" | "failed" | "none" {
  if (asked.some((q) => q.isPending && q.fetchStatus !== "idle")) return "waits";
  if (asked.some((q) => q.data?.length)) return "found";
  return asked.some((q) => q.isError) ? "failed" : "none";
}
