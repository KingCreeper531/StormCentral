import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { focusManager, MutationCache, MutationObserver, onlineManager, QueryClient, QueryObserver, skipToken, type DefaultOptions } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeQueryClient, NOTHING_SENT, type TakesMutations } from "./query-client";

const DEFAULTS: DefaultOptions = { queries: { retry: (n) => n < 2, retryDelay: 10, gcTime: 60_000, refetchOnWindowFocus: true } };
const PERSISTER = () => 1;
const theirClient = (defaultOptions: DefaultOptions) => new QueryClient({ defaultOptions });

beforeEach(() => void vi.useFakeTimers({ now: 1e12 }));
afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

/** Everything our code asks of a client, and a few turns more. What came of it, step by step. */
async function day(client: QueryClient, defaults: DefaultOptions): Promise<unknown[]> {
  const log: unknown[] = [];
  const cache = client.getQueryCache();
  const back = [vi.spyOn(cache, "onFocus"), vi.spyOn(cache, "onOnline")];
  // Each change, and what brought it.
  cache.subscribe((e) => log.push([e.type, e.query.queryHash, "action" in e && { ...e.action, error: undefined }]));
  let n = 0;
  const seen = (what: string, value?: unknown) => void log.push([what, value, client.getQueryCache().getAll().map((q) => [q.queryHash, q.state.status, q.state.fetchStatus, q.state.data, q.state.isInvalidated, q.state.dataUpdatedAt, q.state.fetchFailureCount, q.options.retry])]);
  const settle = () => vi.advanceTimersByTimeAsync(100);
  /** What it comes to; with the clock going on meanwhile. */
  const got = async (what: Promise<unknown>) => {
    let done = false;
    const end = what.then((v) => v, String).finally(() => (done = true));
    for (let i = 0; i < 50 && !done; i++) await vi.advanceTimersByTimeAsync(1);
    return done ? end : "never";
  };
  const ask = (fail = 0) => vi.fn(async () => {
    n++;
    if (fail-- > 0) throw new Error("busy");
    return { n };
  });
  client.mount();
  client.mount();
  client.setQueryDefaults(["kept"], { staleTime: 5_000, meta: { a: 1 } });
  client.setQueryDefaults(["kept"], { staleTime: 50_000 });
  client.setQueryDefaults(["kept", "more"], { gcTime: 5 });
  log.push(client.getQueryDefaults(["kept", "more", 1]), client.getDefaultOptions() === defaults, client.defaultQueryOptions({ queryKey: ["kept", { b: 1, a: 2 }], networkMode: "always" }), client.defaultQueryOptions({ queryKey: ["x"], suspense: true, persister: PERSISTER } as never), client.defaultQueryOptions({ queryKey: ["x"], queryFn: skipToken }));
  client.setQueryData(["alerts", 1], { list: [1] });
  client.setQueryData(["alerts", 1], (was: unknown) => ({ was }));
  client.setQueryData(["none"], () => undefined);
  client.setQueryData(["old"], "x", { updatedAt: 5 });
  seen("set", [client.getQueryData(["alerts", 1]), client.getQueryState(["old"])?.dataUpdatedAt, client.getQueryData(["none"]), client.getQueriesData({ queryKey: ["alerts"] })]);
  client.setQueriesData({ queryKey: ["alerts"] }, (was: unknown) => [was]);
  seen("set all");
  const [good, bad] = [ask(), ask(9)];
  seen("fetch", await got(client.fetchQuery({ queryKey: ["f"], queryFn: good, staleTime: 1000 })));
  seen("fetch again: fresh", await got(client.fetchQuery({ queryKey: ["f"], queryFn: good, staleTime: 1000 })));
  await settle();
  await vi.advanceTimersByTimeAsync(2000);
  seen("fetch again: stale", await got(client.fetchQuery({ queryKey: ["f"], queryFn: good, staleTime: () => 1000 })));
  seen("fails at once", await got(client.fetchQuery({ queryKey: ["bad"], queryFn: bad })));
  seen("ahead", [await got(client.prefetchQuery({ queryKey: ["bad"], queryFn: bad })), bad.mock.calls.length]);
  seen("ensure", [await got(client.ensureQueryData({ queryKey: ["f"], queryFn: good })), await got(client.ensureQueryData({ queryKey: ["g"], queryFn: good })), await got(client.ensureQueryData({ queryKey: ["old"], queryFn: good, revalidateIfStale: true }))]);
  await settle();
  seen("after");
  // Somebody looks: tries again when it fails, and is told again on a window that's back and a line that's back.
  const shown: unknown[] = [];
  const flaky = ask(1);
  const watch = new QueryObserver(client, { queryKey: ["live"], queryFn: flaky });
  const off = watch.subscribe((r) => shown.push([r.status, r.fetchStatus, r.data, r.failureCount]));
  seen("asking", client.isFetching());
  await settle();
  void client.invalidateQueries({ queryKey: ["live"] });
  await settle();
  void client.invalidateQueries({ queryKey: ["f"], refetchType: "none" });
  void client.invalidateQueries();
  void client.refetchQueries({ queryKey: ["live"] }, { cancelRefetch: false });
  await settle();
  onlineManager.setOnline(false);
  void client.refetchQueries({ queryKey: ["live"] });
  await settle();
  seen("offline", client.isFetching({ fetchStatus: "paused" } as never));
  onlineManager.setOnline(true);
  await settle();
  void client.resetQueries({ queryKey: ["live"] });
  await settle();
  const slow = client.fetchQuery({ queryKey: ["slow"], queryFn: () => new Promise(() => {}) });
  slow.catch(() => {});
  await got(client.cancelQueries({ queryKey: ["slow"] }));
  seen("cancelled", await got(slow));
  const broken = new QueryObserver(client, { queryKey: ["bad"], queryFn: bad, retry: false, staleTime: 1e6 }).subscribe(() => {});
  await settle();
  seen("told of it or not", [await got(client.refetchQueries({ queryKey: ["bad"] })), await got(client.refetchQueries({ queryKey: ["bad"] }, { throwOnError: true }))]);
  broken();
  // One that's switched off is left alone, and so is one that nobody looks at.
  const never = ask();
  const offered = new QueryObserver(client, { queryKey: ["off"], queryFn: never, enabled: false }).subscribe(() => {});
  void client.refetchQueries();
  await settle();
  void client.resetQueries();
  await settle();
  seen("all anew", [never.mock.calls.length, n]);
  offered();
  for (const focused of [false, true]) focusManager.setFocused(focused);
  await settle();
  seen("back at the window", back.map((b) => b.mock.calls.length));
  client.unmount();
  for (const focused of [false, true]) focusManager.setFocused(focused);
  await settle();
  seen("still there", back.map((b) => b.mock.calls.length));
  client.removeQueries({ queryKey: ["alerts"] });
  seen("removed");
  // Written down for the next visit, and read again.
  let kept: unknown;
  const persister = { persistClient: (c: unknown) => void (kept = c), restoreClient: () => kept as never, removeClient: () => {} };
  await persistQueryClientSave({ queryClient: client, persister });
  log.push(kept);
  off();
  client.clear();
  await persistQueryClientRestore({ queryClient: client, persister });
  seen("read again");
  client.unmount();
  for (const focused of [false, true]) focusManager.setFocused(focused);
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await settle();
  seen("left", [back.map((b) => b.mock.calls.length), n, shown, flaky.mock.calls.length, client.isMutating(), client.getMutationCache().getAll()]);
  return log;
}

describe("the page's own query client", () => {
  it.each([["with our defaults", DEFAULTS], ["without any", {}]] as [string, DefaultOptions][])("does what the library's does, step by step, %s", async (_, defaults) => {
    const theirs = await day(theirClient(defaults), defaults);
    vi.setSystemTime(1e12);
    focusManager.setFocused(undefined);
    const ours = await day(makeQueryClient(defaults), defaults);
    expect(theirs.length).toBeGreaterThan(100);
    expect(JSON.stringify(theirs)).not.toContain('"never"');
    expect(ours).toEqual(theirs);
  });

  it("has all that the library's has but for what nobody here uses, and is looked at again when that changes", () => {
    const names = (c: object) => Object.getOwnPropertyNames(Object.getPrototypeOf(c)).filter((n) => n !== "constructor").sort();
    const [theirs, ours] = [names(new QueryClient()), names(makeQueryClient({}))];
    expect(theirs.filter((n) => !ours.includes(n))).toEqual(["ensureInfiniteQueryData", "fetchInfiniteQuery", "getMutationDefaults", "infiniteQuery", "prefetchInfiniteQuery", "query", "setMutationDefaults"]);
    const { version } = JSON.parse(readFileSync(path.resolve("node_modules/@tanstack/query-core/package.json"), "utf8")) as { version: string };
    expect(version, "a new version of @tanstack/query-core: compare its queryClient.js with src/lib/query-client.ts, then change the number here").toBe("5.104.1");
    const src = path.resolve(import.meta.dirname, "..");
    const uses = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|lib\/query-client/.test(f)).map((f) => [f, readFileSync(path.join(src, f), "utf8")] as const);
    expect(uses.filter(([, s]) => /\b(ensureInfiniteQueryData|fetchInfiniteQuery|prefetchInfiniteQuery|infiniteQuery|[sg]etMutationDefaults)\(|new QueryClient\(/.test(s)).map(([f]) => f)).toEqual([]);
    // Without hooks/use-mutation there's nothing to send with.
    expect(uses.filter(([f, s]) => f !== "hooks/use-mutation.ts" && /\{[^}]*\b(useMutation|useMutationState|useIsMutating|MutationObserver)\b[^}]*\} from "@tanstack/.test(s)).map(([f]) => f)).toEqual([]);
  });

  it("sends once a page has brought what that takes, also what waited for the line", async () => {
    const client: TakesMutations = makeQueryClient(DEFAULTS);
    client.mount();
    expect(client.getMutationCache()).toBe(NOTHING_SENT);
    client.takeMutations!(new MutationCache());
    const sent = vi.fn(async (x: number) => x + 1);
    const button = new MutationObserver(client, { mutationFn: sent });
    const answer = button.mutate(1);
    expect(client.isMutating()).toBe(1);
    expect(await answer).toBe(2);
    onlineManager.setOnline(false);
    const later = button.mutate(5);
    await vi.advanceTimersByTimeAsync(50);
    expect(sent).toHaveBeenCalledTimes(1);
    onlineManager.setOnline(true);
    await vi.advanceTimersByTimeAsync(50);
    expect(await later).toBe(6);
    expect(client.isMutating()).toBe(0);
  });
});
