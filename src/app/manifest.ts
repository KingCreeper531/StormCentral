import type { MetadataRoute } from "next";
import { FRAME_COLOR } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Storm Central",
    short_name: "Storm Central",
    description: "Open-data weather, NEXRAD radar and a community spotter network.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: FRAME_COLOR.dark,
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
