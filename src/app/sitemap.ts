import type { MetadataRoute } from "next";

import { REGION_CODES } from "@/lib/geo/regions";
import { MANIFEST } from "@/lib/sheet/data";
import { regionPath } from "@/lib/sheet/paths";
import { schoolSlugs } from "@/lib/sheet/school";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", ...REGION_CODES.map(regionPath), ...schoolSlugs().map((slug) => `/school/${slug}`)];
  return pages.map((path) => ({ url: `${SITE_URL}${path}`, lastModified: MANIFEST.builtAt }));
}
