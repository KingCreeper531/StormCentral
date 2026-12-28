import type { QueryClient } from "@tanstack/react-query";
import { watchForLine } from "./back-again";
import { watchForNewer } from "./newer-version";

export { OldPage } from "@/components/shell/old-page";

/** What a page that's open for a while needs, in a file that comes when it's quiet: a newer version of the app, and the connection's return. */
export function watchOpenPage(client: QueryClient): () => void {
  const stops = [watchForNewer(client), watchForLine(client)];
  return () => stops.forEach((stop) => stop());
}
