import { MutationCache, useMutation as useTheirs, useQueryClient } from "@tanstack/react-query";
import { NOTHING_SENT, type TakesMutations } from "@/lib/query-client";

/** The library's useMutation, for a page's client that comes without what it needs (lib/query-client): this brings it. */
export const useMutation: typeof useTheirs = (options, other) => {
  const client: TakesMutations = useQueryClient(other);
  if (client.getMutationCache() === NOTHING_SENT) client.takeMutations?.(new MutationCache());
  return useTheirs(options, other);
};
