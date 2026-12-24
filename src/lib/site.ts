import { ACTIVE_PROFILE } from "./profiles";

/** Where the app is published, and what it is called there. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://jb-edu-map.vercel.app";
/**
 * VWorld's key for the road map and the buildings, registered for `SITE_URL`. The page uses it, so anyone can read it.
 * Built into the page; an empty string is the same as no key.
 */
export const VWORLD_KEY = process.env.NEXT_PUBLIC_VWORLD_KEY;
export const SITE_TITLE = `${ACTIVE_PROFILE.province.shortName}교육지도`;
