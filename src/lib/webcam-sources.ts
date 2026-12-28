/** Who runs the cameras: for whoever has them on the map. */
import { type WebcamSource, type WebcamSourceInfo } from "./webcams";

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
