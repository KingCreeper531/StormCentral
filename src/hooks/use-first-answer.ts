import { useIsFetching, type Query, type QueryKey } from "@tanstack/react-query";

const first = ({ state }: Query) => state.data === undefined && !state.errorUpdateCount;

/** Whether the first answer to a query is still on its way: a slow line may be needed for that before something else. */
export const useFirstAnswerComing = (queryKey: QueryKey): boolean => useIsFetching({ queryKey, predicate: first }) > 0;
