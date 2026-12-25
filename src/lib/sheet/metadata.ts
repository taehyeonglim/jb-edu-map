import type { Metadata } from "next";
import { SITE_TITLE } from "../site";

/** What search engines and messengers show of a page. It has to name everything: whatever is left out would come from the home page. */
export function sheetMetadata(path: string, name: string, description: string): Metadata {
  return {
    title: `${name} | ${SITE_TITLE}`,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", locale: "ko_KR", siteName: SITE_TITLE, url: path, title: name, description },
    twitter: { card: "summary_large_image", title: name, description },
  };
}
