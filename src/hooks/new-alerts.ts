"use client";

/** What the notification checks hear from the lists the page asks for: that of the place on the screen, and that of one's own town (components/alerts/own-list). */
import { type QueryClient } from "@tanstack/react-query";
import type { AlertsResponse } from "@/lib/api/types";

const heard = ([what, which]: readonly unknown[]) => what === "own-warning" || (what === "alerts" && which === "local");

/** Calls `tell` when a place's answer has an alert that its answer before didn't have: one just issued or updated. */
export function onNewAlert(client: QueryClient, tell: () => void): () => void {
  const before = new WeakMap<object, AlertsResponse | undefined>();
  // What the page has already: the first new one may be put there without a question of the query's own (ask-sooner), and wasn't heard.
  for (const q of client.getQueryCache().getAll()) if (heard(q.queryKey)) before.set(q, q.state.data as AlertsResponse | undefined);
  return client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || !heard(e.query.queryKey)) return;
    const data = e.query.state.data as AlertsResponse | undefined;
    if (e.action.type === "fetch") before.set(e.query, data);
    const had = before.get(e.query);
    if (e.action.type === "success" && had && data?.alerts.some((a) => !had.alerts.some((b) => b.id === a.id))) tell();
    // One that was put there without the query's own question (ask-sooner) is what the next is held against.
    if (e.action.type === "success") before.set(e.query, data);
  });
}
