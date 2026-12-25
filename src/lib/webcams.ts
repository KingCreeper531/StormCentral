/**
 * Live cameras on the radar map: still images, refreshed every few minutes,
 * from public cameras whose owners allow showing them with credit. Shared by
 * the feed (lib/feeds/webcams), the map layer and the camera card.
 *
 * Only free sources with terms that allow it are used. Left out: HazCams
 * (no reuse without written consent), HPWREN (live images need a license),
 * FAA WeatherCams (redistribution needs an FAA agreement and token).
 *
 * State DOT cameras are listed only once the agency has said yes. Iowa DOT
 * said yes on 2026-10-27: its camera images are CC0 (credit appreciated, no
 * endorsement implied). WSDOT publishes no terms for its images and was asked
 * in October 2026; until it answers, its `approved` is false and the feed
 * leaves it out.
 */

/** Where a camera comes from. */
export type WebcamSource = "caltrans" | "alertca" | "usgs-river" | "usgs-volcano" | "iowa" | "wsdot";

export interface WebcamSourceInfo {
  /** Shown on the card and in the layer note. */
  label: string;
  /** The credit line the owner asks for, shown under every image. */
  credit: string;
  /** The owner's own camera site. */
  site: string;
  /** Marker colour. */
  color: string;
  /** How often the camera takes a new picture, roughly (minutes): the card reloads it at this pace. */
  refreshMin: number;
  /**
   * The owner has allowed showing its pictures here. Sources waiting for an
   * answer are built but off: the feed skips them. (Turning one on also
   * means naming it in the layer's note in radar-controls.)
   */
  approved: boolean;
}

export const WEBCAM_SOURCES: Record<WebcamSource, WebcamSourceInfo> = {
  caltrans: { label: "Traffic camera", credit: "Caltrans", site: "https://quickmap.dot.ca.gov/", color: "#f5b942", refreshMin: 2, approved: true },
  alertca: { label: "Wildfire camera", credit: "ALERTCalifornia | UC San Diego", site: "https://cameras.alertcalifornia.org/", color: "#f97362", refreshMin: 2, approved: true },
  "usgs-river": { label: "River camera", credit: "USGS", site: "https://apps.usgs.gov/hivis/", color: "#4fb3ff", refreshMin: 15, approved: true },
  "usgs-volcano": { label: "Volcano camera", credit: "USGS Volcano Hazards Program", site: "https://volcanoes.usgs.gov/", color: "#c084fc", refreshMin: 10, approved: true },
  // Allowed 2026-10-27 by Iowa DOT's Traffic Operations & Safety Bureau: the images are CC0, credit welcome
  // ("Source: Iowa DOT"). We keep to what we asked: at most one picture per 5 minutes while a camera is open.
  iowa: { label: "Traffic camera", credit: "Iowa DOT", site: "https://511ia.org/", color: "#f5b942", refreshMin: 5, approved: true },
  // Asked 2026-10-21 (the camera layer's data contact): WSDOT's own cameras only, images refresh about every 5 minutes.
  wsdot: { label: "Traffic camera", credit: "WSDOT", site: "https://wsdot.com/travel/real-time/map/", color: "#f5b942", refreshMin: 5, approved: false },
};

export const WEBCAM_SOURCE_IDS = Object.keys(WEBCAM_SOURCES) as WebcamSource[];

/**
 * One camera on the wire: [source, key, lat, lon, name]. The key is enough to
 * build the image address (see webcamImage), which keeps the nationwide list
 * small: several thousand cameras in about 100 KB gzipped.
 */
export type WebcamRow = [source: WebcamSource, key: string, lat: number, lon: number, name: string];

export interface WebcamsResponse {
  cams: WebcamRow[];
  /** Sources that couldn't be loaded this time (their cameras are missing). */
  unavailable: WebcamSource[];
  updated: string;
}

export interface Webcam {
  /** `${source}:${key}`, unique across sources. */
  id: string;
  source: WebcamSource;
  key: string;
  lat: number;
  lon: number;
  name: string;
}

export const webcamId = (source: WebcamSource, key: string) => `${source}:${key}`;

export function toWebcam([source, key, lat, lon, name]: WebcamRow): Webcam {
  return { id: webcamId(source, key), source, key, lat, lon, name };
}
