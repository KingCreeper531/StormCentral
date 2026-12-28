"use client";

/** What the notification checks hear from the place's list. */
import { type QueryClient } from "@tanstack/react-query";
import type { AlertsResponse } from "@/lib/api/types";

/** Calls `tell` when a place's answer has an alert that its answer before didn't have: one just issued or updated. */
export function onNewAlert(client: QueryClient, tell: () => void): () => void {
  const before = new WeakMap<object, AlertsResponse | undefined>();
  return client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.query.queryKey[0] !== "alerts" || e.query.queryKey[1] !== "local") return;
    const data = e.query.state.data as AlertsResponse | undefined;
    if (e.action.type === "fetch") before.set(e.query, data);
    const had = before.get(e.query);
    if (e.action.type === "success" && had && data?.alerts.some((a) => !had.alerts.some((b) => b.id === a.id))) tell();
    // One that was put there without the query's own question (ask-sooner) is what the next is held against.
    if (e.action.type === "success") before.set(e.query, data);
  });
}
