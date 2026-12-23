"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "@/hooks/queries";
import { HttpError } from "@/lib/api/http";
import { MAX_ACCURACY_M, motionOf, parseStream, retryMs, SEND_INTERVAL_MS, shouldSend, type PositionInput, type SentFix } from "@/lib/chasers";
import { fixQuality, FRESH_MS, isUsableFix } from "@/lib/device-position";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { useChaserStore } from "@/store/chaser-store";

/** How long a parked chaser's last fix keeps being re-sent. */
const RESEND_FOR_MS = 10 * 60_000;

async function chasers(method: "PUT" | "DELETE", body?: PositionInput) {
  const res = await fetch("/api/chasers", {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    keepalive: method === "DELETE",
  });
  if (!res.ok) throw new HttpError(`Request failed (${res.status})`, res.status, "/api/chasers", Number(res.headers.get("Retry-After")) || undefined);
  return (method === "PUT" ? await res.json().catch(() => ({})) : {}) as { streamProblem?: string };
}

/**
 * Headless. While sharing is on (Settings → Account) and someone is signed
 * in, watches the GPS and sends the position: the first fix at once, then
 * about every 50 s, or sooner after moving 300 m. A parked chaser's phone may
 * stop reporting fixes, so the last one is re-sent to keep the marker fresh.
 * Sharing switches itself off when its window ends, and when the person who
 * switched it on is no longer the one signed in; switching it off deletes the
 * position from the server.
 */
export function ChaserBeacon() {
  const hydrated = useChaserStore((s) => s.hydrated);
  const sharing = useChaserStore((s) => s.sharing);
  const until = useChaserStore((s) => s.until);
  const by = useChaserStore((s) => s.by);
  const session = useSession().data;
  const userId = session === undefined ? undefined : (session?.id ?? null);
  const active = COMMUNITY_ENABLED && hydrated && sharing && until != null && !!userId && userId === by;
  // Moves on when a refused permission changes, so allowing it later starts the sharing.
  const [permission, setPermission] = useState(0);

  // Signed out, or someone else is signed in here now (undefined: not known yet).
  useEffect(() => {
    if (hydrated && sharing && userId !== undefined && userId !== by) useChaserStore.getState().setSharing(null);
  }, [hydrated, sharing, by, userId]);

  useEffect(() => {
    if (!active) return;
    let status: PermissionStatus | null = null;
    let live = true;
    const changed = () => {
      if (useChaserStore.getState().status === "denied") setPermission((n) => n + 1);
    };
    void navigator.permissions?.query({ name: "geolocation" }).then(
      (s) => {
        if (live) (status = s).addEventListener("change", changed);
      },
      () => {}, // Not every browser can say: it's asked again when sharing is switched on.
    );
    return () => {
      live = false;
      status?.removeEventListener("change", changed);
    };
  }, [active]);

  // The window ending turns sharing off (which deletes the position below).
  useEffect(() => {
    if (!sharing || until == null) return;
    const id = setTimeout(() => useChaserStore.getState().setSharing(null), Math.max(0, until - Date.now()));
    return () => clearTimeout(id);
  }, [sharing, until]);

  // Stopping deletes the position (signing out does too, server-side).
  const wasActive = useRef(false);
  useEffect(() => {
    if (active) {
      wasActive.current = true;
      return;
    }
    if (!wasActive.current) return;
    wasActive.current = false;
    useChaserStore.getState().setStatus("off");
    void chasers("DELETE").catch(() => {
      /* signed out or offline: the server drops it after 15 minutes */
    });
  }, [active]);

  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    const store = useChaserStore.getState;
    store().setStatus("locating");
    let sent: SentFix | null = null;
    let latest: { pos: GeolocationPosition; at: number } | null = null;
    let busy = false;
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;

    const send = async (pos: GeolocationPosition, now: number, resend = false) => {
      const end = store().until;
      if (busy || !live || end == null) return;
      const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      // A re-sent fix is a chaser standing still: no heading, no speed.
      const motion = resend ? { heading: null, speedKmh: 0 } : motionOf(pos.coords, fix, sent, now);
      busy = true;
      try {
        // Only a link that checks out goes along; a half-typed one would make the server refuse the position.
        const stream = parseStream(store().stream) ? store().stream.trim() : null;
        const answer = await chasers("PUT", { ...fix, ...motion, accuracyM: Math.min(MAX_ACCURACY_M, Math.round(pos.coords.accuracy)), until: end, stream });
        sent = { ...fix, at: now };
        if (live) store().setStreamRefused(!!answer.streamProblem);
        if (live) store().setStatus("live", Date.now());
      } catch (err) {
        if (!live) return;
        const http = err instanceof HttpError ? err : null;
        // Signed out somewhere else: stop.
        if (http?.status === 401) return store().setSharing(null);
        // Too soon after the last one (switched off and on again, or reloaded) isn't a fault; it only has to wait.
        if (http?.status !== 429) store().setStatus("error");
        else if (!sent) store().setStatus("soon");
        // Standing still there may be no next fix, so the last one is tried again.
        clearTimeout(again);
        again = setTimeout(retry, retryMs(http?.retryAfterSec));
      } finally {
        busy = false;
      }
    };

    /** Send the last fix (again), while it's recent. */
    const retry = () => {
      const now = Date.now();
      if (latest && now - latest.at < RESEND_FOR_MS) void send(latest.pos, now, now - latest.at >= SEND_INTERVAL_MS);
    };

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (!isUsableFix(pos, now, FRESH_MS, MAX_ACCURACY_M)) {
          // Nothing better yet: say why nobody sees it.
          if (live && !latest && fixQuality(pos, now).accuracyM > MAX_ACCURACY_M) store().setStatus("vague");
          return;
        }
        latest = { pos, at: now };
        if (shouldSend(sent, { lat: pos.coords.latitude, lon: pos.coords.longitude }, now)) void send(pos, now);
      },
      (err) => {
        if (live && err.code === err.PERMISSION_DENIED) store().setStatus("denied");
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 60_000 },
    );
    // Without a fix for 10 minutes (no signal), stop re-sending and let the marker go stale.
    const heartbeat = setInterval(() => {
      if (sent && Date.now() - sent.at >= SEND_INTERVAL_MS) retry();
    }, 15_000);
    return () => {
      live = false;
      navigator.geolocation.clearWatch(id);
      clearInterval(heartbeat);
      clearTimeout(again);
    };
  }, [active, permission]);

  return null;
}
