import {
  focusManager,
  hashKey,
  noop,
  notifyManager,
  onlineManager,
  partialMatchKey,
  QueryCache,
  type DefaultOptions,
  type FetchQueryOptions,
  type InvalidateOptions,
  type InvalidateQueryFilters,
  type MutationCache,
  type MutationFilters,
  type Query,
  type QueryClient,
  type QueryFilters,
  type QueryKey,
  type RefetchOptions,
  type SetDataOptions,
  skipToken,
} from "@tanstack/react-query";

/*
 * The library's QueryClient (@tanstack/query-core 5, MIT, (c) Tanner Linsley) without what sends something: that comes
 * along with it, nearly 1 KB on every page before the first word, and only the pages of the spotter network and of a
 * drive send with it. They bring it (hooks/use-mutation). query-client.test.ts says so when the library's own changes.
 */

type Any = Record<string, unknown>;
type Options = FetchQueryOptions & { _defaulted?: boolean; revalidateIfStale?: boolean };
type Filters = QueryFilters & { queryKey?: QueryKey };

/** Nothing has been sent, nor can it be. What an earlier visit wrote down of it couldn't be sent again either. */
export const NOTHING_SENT = { build: noop, clear: noop, getAll: () => [], findAll: () => [], find: noop, subscribe: () => noop, resumePausedMutations: () => Promise.resolve() } as unknown as MutationCache;

const isStale = (query: Query, staleTime: FetchQueryOptions["staleTime"]) => query.isStaleByTime(typeof staleTime === "function" ? staleTime(query) : staleTime);

class Client {
  private queries = new QueryCache();
  private sent = NOTHING_SENT;
  private defaults: { queryKey: QueryKey; defaultOptions: Any }[] = [];
  private mounted = 0;
  private stop: (() => void)[] = [];
  constructor(private options: DefaultOptions) {}

  mount() {
    if (this.mounted++) return;
    const again = (what: "onFocus" | "onOnline") => async (yes: boolean) => {
      if (!yes) return;
      await this.resumePausedMutations();
      this.queries[what]();
    };
    this.stop = [focusManager.subscribe(again("onFocus")), onlineManager.subscribe(again("onOnline"))];
  }
  unmount() {
    if (--this.mounted) return;
    this.stop.forEach((stop) => stop());
    this.stop = [];
  }

  isFetching(filters?: Filters) {
    return this.queries.findAll({ ...filters, fetchStatus: "fetching" }).length;
  }
  isMutating(filters?: MutationFilters) {
    return this.sent.findAll({ ...filters, status: "pending" }).length;
  }
  resumePausedMutations() {
    return onlineManager.isOnline() ? this.sent.resumePausedMutations() : Promise.resolve();
  }
  getQueryCache() {
    return this.queries;
  }
  getMutationCache() {
    return this.sent;
  }
  /** From a page that sends something. */
  takeMutations(cache: MutationCache) {
    this.sent = cache;
  }

  private known(queryKey: QueryKey) {
    return this.queries.get(this.defaultQueryOptions({ queryKey }).queryHash!);
  }
  private build(options: Options) {
    return this.queries.build(this as unknown as QueryClient, options as never) as Query;
  }
  getQueryData(queryKey: QueryKey) {
    return this.known(queryKey)?.state.data;
  }
  getQueryState(queryKey: QueryKey) {
    return this.known(queryKey)?.state;
  }
  getQueriesData(filters: Filters) {
    return this.queries.findAll(filters).map(({ queryKey, state }) => [queryKey, state.data]);
  }
  setQueryData(queryKey: QueryKey, updater: unknown, options?: SetDataOptions) {
    const data = typeof updater === "function" ? (updater as (was: unknown) => unknown)(this.getQueryData(queryKey)) : updater;
    if (data === undefined) return;
    return this.build(this.defaultQueryOptions({ queryKey })).setData(data, { ...options, manual: true });
  }
  setQueriesData(filters: Filters, updater: unknown, options?: SetDataOptions) {
    return notifyManager.batch(() => this.queries.findAll(filters).map(({ queryKey }) => [queryKey, this.setQueryData(queryKey, updater, options)]));
  }

  fetchQuery(options: Options): Promise<unknown> {
    const all = this.defaultQueryOptions(options);
    // Whoever asks for something once is told that it failed at once, unless they say otherwise.
    all.retry ??= false;
    const query = this.build(all);
    return isStale(query, all.staleTime) ? query.fetch(all as never) : Promise.resolve(query.state.data);
  }
  prefetchQuery(options: Options) {
    return this.fetchQuery(options).then(noop).catch(noop);
  }
  ensureQueryData(options: Options) {
    const all = this.defaultQueryOptions(options);
    const query = this.build(all);
    if (query.state.data === undefined) return this.fetchQuery(options);
    if (options.revalidateIfStale && isStale(query, all.staleTime)) void this.prefetchQuery(all);
    return Promise.resolve(query.state.data);
  }

  removeQueries(filters?: Filters) {
    notifyManager.batch(() => this.queries.findAll(filters).forEach((q) => this.queries.remove(q)));
  }
  resetQueries(filters?: Filters, options?: RefetchOptions) {
    return notifyManager.batch(() => {
      const matched = this.queries.findAll(filters);
      matched.forEach((q) => q.reset());
      return this.refetchQueries({ type: "active", predicate: (q) => matched.includes(q) }, options);
    });
  }
  cancelQueries(filters?: Filters, options?: Any) {
    return Promise.all(notifyManager.batch(() => this.queries.findAll(filters).map((q) => q.cancel({ revert: true, ...options })))).then(noop).catch(noop);
  }
  invalidateQueries(filters?: InvalidateQueryFilters, options?: InvalidateOptions) {
    return notifyManager.batch(() => {
      this.queries.findAll(filters).forEach((q) => q.invalidate());
      const type = filters?.refetchType;
      return type === "none" ? Promise.resolve() : this.refetchQueries({ ...filters, type: type ?? filters?.type ?? "active" }, options);
    });
  }
  refetchQueries(filters?: Filters, options?: RefetchOptions) {
    const how = { ...options, cancelRefetch: options?.cancelRefetch ?? true };
    const asked = notifyManager.batch(() =>
      this.queries
        .findAll(filters)
        .filter((q) => !q.isDisabled() && !q.isStatic())
        .map((q) => {
          const answer = q.fetch(undefined, how);
          const got = how.throwOnError ? answer : answer.catch(noop);
          return q.state.fetchStatus === "paused" ? Promise.resolve() : got;
        }),
    );
    return Promise.all(asked).then(noop);
  }

  getDefaultOptions() {
    return this.options;
  }
  setDefaultOptions(options: DefaultOptions) {
    this.options = options;
  }
  setQueryDefaults(queryKey: QueryKey, defaultOptions: Any) {
    const at = this.defaults.findIndex((d) => hashKey(d.queryKey) === hashKey(queryKey));
    this.defaults[at < 0 ? this.defaults.length : at] = { queryKey, defaultOptions };
  }
  getQueryDefaults(queryKey: QueryKey): Any {
    return Object.assign({}, ...this.defaults.filter((d) => partialMatchKey(queryKey, d.queryKey)).map((d) => d.defaultOptions)) as Any;
  }
  defaultQueryOptions(options: object & { queryKey?: QueryKey; _defaulted?: boolean }): Options & { queryHash?: string } {
    if (options._defaulted) return options as never;
    const all: Any = { ...this.options.queries, ...this.getQueryDefaults(options.queryKey!), ...options, _defaulted: true };
    all.queryHash ||= ((all.queryKeyHashFn as typeof hashKey | undefined) ?? hashKey)(all.queryKey as QueryKey);
    all.refetchOnReconnect ??= all.networkMode !== "always";
    all.throwOnError ??= !!all.suspense;
    if (!all.networkMode && all.persister) all.networkMode = "offlineFirst";
    if (all.queryFn === skipToken) all.enabled = false;
    return all as never;
  }
  defaultMutationOptions(options?: Any) {
    return options?._defaulted ? options : { ...this.options.mutations, ...options, _defaulted: true };
  }
  clear() {
    this.queries.clear();
    this.sent.clear();
  }
}

/** What the page asks and keeps its answers with. */
export const makeQueryClient = (defaultOptions: DefaultOptions) => new Client(defaultOptions) as unknown as QueryClient;
export type TakesMutations = QueryClient & { takeMutations?: Client["takeMutations"] };
