import type { MetadataRoute } from "next";
import { commsName } from "@/content/nav";

// Lets members install the site as an app (needed for alerts on iPhone).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ravenfall PMC",
    short_name: "Ravenfall",
    description: "Ravenfall: ops, the ORBAT and The Net.",
    start_url: "/me",
    scope: "/",
    display: "standalone",
    background_color: "#1b1c1f",
    theme_color: "#1b1c1f",
    icons: [
      { src: "/app-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: commsName, url: "/comms" }],
  };
}
