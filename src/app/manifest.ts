import type { MetadataRoute } from "next";
import { FRAME_COLOR } from "@/lib/theme-boot";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Storm Central",
    short_name: "Storm Central",
    description: "Open-data weather, NEXRAD radar and a community spotter network.",
    start_url: "/",
    display: "standalone",
    background_color: FRAME_COLOR.dark,
    theme_color: FRAME_COLOR.dark,
    // An installed app takes a new icon when these addresses change: a new picture needs a new file name.
    icons: [
      { src: "/icon-48.png", sizes: "48x48", type: "image/png" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // For phones that cut icons into their own shape.
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
