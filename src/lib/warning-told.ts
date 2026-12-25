/**
 * Word between everything of ours in this browser (its tabs and the service worker) that somebody is being told about a
 * warning right now. The practice warning goes by it: a real notification mustn't pass for a part of the exercise. The
 * Android app's own code tells while no page need be open, and no page hears of that.
 */
const CHANNEL = "stormcentral:warning-told";

export function sayTold(): void {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(0);
    channel.close();
  } catch {
    /* A browser without channels: whoever listens asks every minute anyway. */
  }
}

/** Hears it from this page too. */
export function onTold(heard: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = heard;
  return () => channel.close();
}
