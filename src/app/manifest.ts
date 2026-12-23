import type { MetadataRoute } from "next";

import { SITE_TITLE } from "@/lib/site";
import { THEME } from "@/lib/theme";

/** Lets the map be put on a home screen, where it opens without the bars of the browser. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_TITLE,
    short_name: SITE_TITLE,
    lang: "ko",
    start_url: "/",
    display: "standalone",
    background_color: THEME.paper,
    theme_color: THEME.paper,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
