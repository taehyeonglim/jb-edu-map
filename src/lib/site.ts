import { ACTIVE_PROFILE } from "./profiles";

/** Where the app is published, and what it is called there. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://jb-edu-map.vercel.app";
export const SITE_TITLE = `${ACTIVE_PROFILE.province.shortName}교육지도`;
