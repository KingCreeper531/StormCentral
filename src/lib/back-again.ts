import type { Query, QueryClient } from "@tanstack/react-query";
import { qk } from "@/hooks/queries";
import { useAppStore } from "@/store/app-store";
import { HttpError } from "./api/http-error";

/**
 * Notices that the connection is back, and has everything catch up: the warnings first.
 *
 * Phones only say so when they knew that they had none. In a dead zone they mostly claim a connection, and nothing tells
 * of the end of it: the warnings came with their next turn, up to half a minute on, the radar after up to a minute and
 * more. So once neither the weather service nor our server can be reached, one tiny question goes out every few seconds
 * while somebody looks. Any answer will do, also that our server is down: it came over the line. Without a line these
 * questions reach nobody, so they're no burden on a server in trouble. When one fails, the radar looks as well,
 * and says how old it is.
 */
const WAITS_MS = [2_000, 3_000, 3_000, 5_000, 5_000, 8_000, 10_000];
/** After ten minutes the battery counts for more. */
const LONG_MS = 30_000;
const LONG_AFTER = 70;
const PATIENCE_MS = 4_000;
/** The lists of scans (hooks/radar-queries). */
const RADAR = new Set(["noaa-times", "scans"]);
const RADAR_MS = 20_000;

/** Not even an error came back. */
const unanswered = (q: Query | undefined): boolean => {
  const why = q && (q.state.error ?? (q.state.fetchFailureCount > 0 ? q.state.fetchFailureReason : null));
  return !!why && !(why instanceof HttpError);
};

/** Watches for it. What it gives back ends that. */
export function watchForLine(client: QueryClient): () => void {
  let turn = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lists = () => [qk.localAlerts(useAppStore.getState().location), qk.nationalAlerts].map((queryKey) => client.getQueryCache().find({ queryKey }));
  const silent = () => lists().some(unanswered);
  // With the device's own word for it there's an event when that ends.
  const lost = () => silent() && navigator.onLine !== false && !document.hidden;

  async function catchUp() {
    const wants = (alerts: boolean) => ({ type: "active", predicate: (q: Query) => (q.queryKey[0] === "alerts") === alerts && (q.state.fetchFailureCount > 0 || q.state.error != null || q.isStale()) }) as const;
    // Whatever waits for a connection wakes with this: the notification checks, the app's missing files, the radar's pictures.
    window.dispatchEvent(new Event("online"));
    await client.refetchQueries(wants(true));
    await client.refetchQueries(wants(false));
  }

  function plan() {
    if (timer || !lost()) return;
    const wait = turn > LONG_AFTER ? LONG_MS : WAITS_MS[Math.min(turn, WAITS_MS.length - 1)]!;
    timer = setTimeout(() => void look(), wait * (0.75 + Math.random() * 0.5));
  }
  async function look() {
    turn++;
    if (lost()) {
      const back = await fetch("/api/health", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS) }).then(() => true, () => false);
      if (back && lost()) {
        turn = 0;
        await catchUp();
      }
      // The radar asks for new scans every minute or two only: it's to say now that there's no connection, and how old it
      // is. (Its list may still come out of the browser's cache for a minute.) Never in place of a question that's still
      // open: a dead zone mostly refuses nothing, it says nothing, and one that's always asked anew never fails.
      if (!back) void client.refetchQueries({ type: "active", predicate: (q) => RADAR.has(String(q.queryKey[0])) && q.state.status !== "error" && Date.now() - q.state.dataUpdatedAt > RADAR_MS }, { cancelRefetch: false });
    }
    timer = undefined;
    plan();
  }

  const heard = client.getQueryCache().subscribe(({ query }) => {
    if (query.queryKey[0] !== "alerts") return;
    if (!silent()) turn = 0;
    plan();
  });
  document.addEventListener("visibilitychange", plan);
  plan(); // it may be gone already
  return () => {
    clearTimeout(timer);
    timer = undefined;
    heard();
    document.removeEventListener("visibilitychange", plan);
  };
}
