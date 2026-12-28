"use client";

import { type QueryClient } from "@tanstack/react-query";
import { getJson } from "@/lib/api/http";
import type { AlertsResponse } from "@/lib/api/types";
import { qk, takeNational } from "./queries";

const askingCountry = new WeakSet<QueryClient>();
/** Asks for the country's list without waiting for its turn, nor for one kept from a moment ago. One that fails changes nothing: the next turn asks again. */
export async function askNationalNow(client: QueryClient): Promise<void> {
  if (askingCountry.has(client)) return;
  askingCountry.add(client);
  const take = takeNational(client);
  const put = (answer: AlertsResponse) => void client.setQueryData(qk.nationalAlerts, take(answer));
  await getJson<AlertsResponse>("/api/alerts?scope=national&now=1", { timeoutMs: 25_000, helpings: { part: put } })
    .then(put, () => {})
    .finally(() => askingCountry.delete(client));
}
