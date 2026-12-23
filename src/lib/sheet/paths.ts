/**
 * Addresses of the pages about one school or one 시군. A few ids carry a colon
 * ("kedi:450061771"), which some hosts and tools rewrite in a path.
 */
export const schoolPath = (id: string) => `/school/${id.replace(":", "-")}`;
export const schoolIdFrom = (slug: string) => slug.replace(/^(kedi|closed)-/, "$1:");
export const regionPath = (code: string) => `/region/${code}`;
