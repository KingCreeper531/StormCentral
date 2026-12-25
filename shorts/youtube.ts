/**
 * Uploading to the Storm Central channel with the YouTube Data API: an access
 * token from the stored refresh token (OAuth), a resumable upload with the
 * Spanish title and description as a localization, then the video added to
 * its playlist. Node's fetch only, no SDK. The credentials are YT_CLIENT_ID,
 * YT_CLIENT_SECRET and YT_REFRESH_TOKEN (scope
 * https://www.googleapis.com/auth/youtube; youtube.upload alone can't add to
 * playlists).
 */
import { readFileSync, statSync } from "node:fs";
import { HttpError, isTransient } from "../src/lib/api/http-error";

interface YouTubeCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export interface VideoMeta {
  title: string;
  description: string;
  tags: string[];
  /** "public", "unlisted" or "private". */
  privacy: string;
  /** Translated titles and descriptions by language ("es"). */
  localizations?: Record<string, { title: string; description: string }>;
}

const API = "https://www.googleapis.com/youtube/v3";

export class YouTubeError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "YouTubeError";
  }
}

/** Whether it's Google that doesn't answer or is busy, not a "no" that stays one. */
export const passing = (err: unknown) => !(err instanceof YouTubeError) || isTransient(new HttpError(err.message, err.status));

/** Credentials from the environment (GitHub secrets), or null when any is missing. */
export function credentialsFromEnv(env: Record<string, string | undefined> = process.env): YouTubeCredentials | null {
  const c = { clientId: env.YT_CLIENT_ID, clientSecret: env.YT_CLIENT_SECRET, refreshToken: env.YT_REFRESH_TOKEN };
  return c.clientId && c.clientSecret && c.refreshToken ? (c as YouTubeCredentials) : null;
}

async function failure(res: Response, what: string): Promise<YouTubeError> {
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string; error_description?: string };
  const detail = typeof body.error === "string" ? `${body.error}${body.error_description ? `: ${body.error_description}` : ""}` : body.error?.message;
  return new YouTubeError(`${what} failed (${res.status})${detail ? `: ${detail}` : ""}`, res.status);
}

/** Up to three tries while Google doesn't answer; a login it refuses fails at once. */
export async function accessToken(c: YouTubeCredentials, waits: readonly number[] = [5_000, 20_000]): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      return await askToken(c);
    } catch (err) {
      if (waits[i] === undefined || !passing(err)) throw err;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

async function askToken(c: YouTubeCredentials): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw await failure(res, "Getting an access token");
  return ((await res.json()) as { access_token: string }).access_token;
}

type Uploaded = { id?: string };

/**
 * The video an upload ended in although its answer got lost (a dropped connection, a 5xx), or null when it isn't all
 * there: taken for a failure, it would go up a second time with the next run.
 */
async function uploadedAfterAll(location: string, size: number): Promise<Uploaded | null> {
  for (const wait of [2, 10, 30]) {
    await new Promise((r) => setTimeout(r, wait * 1000));
    const res = await fetch(location, { method: "PUT", headers: { "Content-Range": `bytes */${size}` }, redirect: "manual", signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (res?.ok) return (await res.json()) as Uploaded;
    // 308: YouTube is still waiting for the rest.
    if (res && res.status < 500) return null;
  }
  return null;
}

/** Uploads the MP4; returns the video id. */
export async function uploadVideo(file: string, meta: VideoMeta, token: string): Promise<string> {
  const size = statSync(file).size;
  const start = await fetch(`https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=${meta.localizations ? "snippet,status,localizations" : "snippet,status"}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(size),
    },
    body: JSON.stringify({
      // Category 28: Science & Technology.
      snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: "28", defaultLanguage: "en", defaultAudioLanguage: "en" },
      status: { privacyStatus: meta.privacy, selfDeclaredMadeForKids: false, embeddable: true },
      ...(meta.localizations ? { localizations: meta.localizations } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!start.ok) throw await failure(start, "Starting the upload");
  const location = start.headers.get("location");
  if (!location) throw new YouTubeError("Starting the upload gave no upload address", 500);

  const put = await fetch(location, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: readFileSync(file),
    // Full-length lessons run to a few hundred megabytes.
    signal: AbortSignal.timeout(1_800_000),
  }).catch((err: unknown) => err as Error);
  let video: Uploaded | null = null;
  if (put instanceof Response && put.ok) video = (await put.json().catch(() => null)) as Uploaded | null;
  if (!video && (!(put instanceof Response) || put.ok || put.status >= 500)) video = await uploadedAfterAll(location, size);
  if (!video) throw put instanceof Response ? await failure(put, "Uploading the video") : put;
  if (!video.id) throw new YouTubeError("The upload gave no video id", 500);
  return video.id;
}

/**
 * Sets a video's custom thumbnail (a JPEG under 2 MB). YouTube allows custom
 * thumbnails only on verified channels: otherwise this throws a 403 YouTubeError.
 */
export async function setThumbnail(videoId: string, file: string, token: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" },
    body: readFileSync(file),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw await failure(res, "Setting the thumbnail");
}

async function api<T>(token: string, path: string, what: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API}/${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json; charset=UTF-8" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw await failure(res, what);
  return (await res.json()) as T;
}

/** The channel's playlist with this title, created (public) when there is none; returns its id. */
export async function playlistId(title: string, description: string, token: string): Promise<string> {
  let pageToken = "";
  do {
    const page = await api<{ items?: { id: string; snippet?: { title?: string } }[]; nextPageToken?: string }>(
      token,
      `playlists?part=snippet&mine=true&maxResults=50${pageToken ? `&pageToken=${pageToken}` : ""}`,
      "Listing playlists",
    );
    const found = page.items?.find((p) => p.snippet?.title === title);
    if (found) return found.id;
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  const created = await api<{ id: string }>(token, "playlists?part=snippet,status", "Creating a playlist", {
    method: "POST",
    body: { snippet: { title, description, defaultLanguage: "en" }, status: { privacyStatus: "public" } },
  });
  return created.id;
}

/**
 * Adds the video to the playlist titled `title` (creating it). Needs the
 * youtube scope, not just youtube.upload: without it this throws a 403
 * YouTubeError (insufficient scopes), which callers treat as a warning.
 */
export async function addToPlaylist(videoId: string, title: string, description: string, token: string, retryMs = [5_000, 15_000]): Promise<void> {
  const id = await playlistId(title, description, token);
  // Right after an upload YouTube sometimes answers 409 "The operation was aborted" (or a 5xx), which its docs say to
  // retry; the outlook of Oct 22, 2026 missed its playlist that way.
  for (let attempt = 0; ; attempt++) {
    try {
      await api(token, "playlistItems?part=snippet", "Adding to the playlist", {
        method: "POST",
        body: { snippet: { playlistId: id, resourceId: { kind: "youtube#video", videoId } } },
      });
      return;
    } catch (err) {
      const retry = err instanceof YouTubeError && (err.status === 409 || err.status >= 500) && attempt < retryMs.length;
      if (!retry) throw err;
      await new Promise((r) => setTimeout(r, retryMs[attempt]));
    }
  }
}

/** The video id in a YouTube link (youtu.be/…, /shorts/…, watch?v=…), or the id itself; null for anything else. */
export function videoId(link: string): string | null {
  return /^(?:https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:shorts\/|watch\?(?:[^#]*&)?v=)|youtu\.be\/))?([\w-]{11})(?:[?&#].*)?$/.exec(link.trim())?.[1] ?? null;
}

/** Makes one of the channel's videos private: nobody else sees it, and it can be made public again. Costs 51 quota units. */
export async function makePrivate(id: string, token: string): Promise<void> {
  type Status = { privacyStatus: string; embeddable?: boolean; license?: string; publicStatsViewable?: boolean; selfDeclaredMadeForKids?: boolean };
  const got = await api<{ items?: { status: Status }[] }>(token, `videos?part=status&id=${encodeURIComponent(id)}`, "Reading the video");
  const old = got.items?.[0]?.status;
  if (!old) throw new YouTubeError(`No video ${id}`, 404);
  if (old.privacyStatus === "private") return;
  // An update replaces the whole status: the settings that can be sent back are.
  const { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids } = old;
  await api(token, "videos?part=status", "Making the video private", {
    method: "PUT",
    body: { id, status: { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, privacyStatus: "private" } },
  });
}
