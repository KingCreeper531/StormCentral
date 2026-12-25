/** Where each source keeps its cameras' pictures. */
import { type Webcam } from "./webcams";
import { WEBCAM_SOURCES } from "./webcam-sources";

/** The camera's latest picture. */
export function webcamImage(cam: Pick<Webcam, "source" | "key">): string {
  const k = cam.key;
  switch (cam.source) {
    case "caltrans": {
      // "7/i110196avenue26offramp": district and the camera's file name.
      const [district, slug] = k.split("/");
      return `https://cwwp2.dot.ca.gov/data/d${district}/cctv/image/${slug}/${slug}.jpg`;
    }
    case "alertca":
      return `https://cameras.alertcalifornia.org/public-camera-data/${encodeURIComponent(k)}/latest-frame.jpg`;
    case "usgs-river":
      return `https://usgs-nims-images.s3.amazonaws.com/720/${encodeURIComponent(k)}/${encodeURIComponent(k)}_newest.jpg`;
    case "usgs-volcano":
      return `https://volcview.wr.usgs.gov/ashcam-api/images/webcams/${encodeURIComponent(k)}/current-medium.jpg`;
    case "iowa":
      // "Metro/ictv29hd.jpeg": the snapshot folder and file.
      return `https://atmsqf.iowadot.gov/SNAPSHOTS/PUBLIC/${k}`;
    case "wsdot":
      // "sw/005vc00320.jpg": the region folder and file.
      return `https://images.wsdot.wa.gov/${k}`;
  }
}

/** The picture, with a parameter that changes every `refreshMin` so browsers fetch the new one instead of a cached copy. */
export function webcamImageAt(cam: Pick<Webcam, "source" | "key">, now: number): string {
  const step = WEBCAM_SOURCES[cam.source].refreshMin * 60_000;
  return `${webcamImage(cam)}?t=${Math.floor(now / step)}`;
}
