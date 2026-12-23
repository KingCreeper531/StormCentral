/**
 * One Short to make: the page that draws it and its DATA, and what YouTube
 * shows (title, description, tags, the Spanish version, the playlist). Each
 * kind (kinds/*.ts) turns live data into zero or more of these.
 */
import type { Repeat } from "./variety";

export interface Localized {
  title: string;
  description: string;
}

export interface Video extends Localized {
  /** For logs and file names, e.g. "outlook", "tropical-al182026". */
  key: string;
  /** The page in shorts/ that draws it, e.g. "outlook.html". */
  template: string;
  /** window.DATA for the page (render.ts adds the logos). */
  data: Record<string, unknown>;
  tags: string[];
  /** The Spanish title and description (YouTube localizations). */
  es: Localized;
  /** The playlist it goes into, by title (created when missing). */
  playlist: string;
  /** A landscape, full-length video (Radar School) instead of a 1080x1920 Short. */
  size?: { width: number; height: number };
  /** For full-length videos: render the page's thumbnail (render(t, true)) and set it on YouTube. */
  thumbnailAt?: number;
  /** URL globs the page loads images from that it draws on its canvas (render.ts serves them with CORS). */
  cors?: string[];
  /** What it's about and its news, so the same news isn't posted twice (variety.ts). */
  repeat?: Repeat;
}

export interface KindContext {
  env: Record<string, string | undefined>;
  /** A folder of saved source files to use instead of fetching (testing). */
  fixtures?: string;
  /** A folder to save the fetched source files into (to make fixtures). */
  save?: string;
}

export type Kind = (ctx: KindContext) => Promise<Video[]>;
