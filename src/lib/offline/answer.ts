import { schoolIdFrom } from "@/lib/sheet/paths";

/** The map has all the data, so without a connection it stands in for the pages about one school or one 시군. */
function standIn(path: string) {
  const [, kind, slug] = /^\/(school|region)\/([^/]+)$/.exec(path) ?? [];
  if (kind === "region") return `/?region=${slug}`;
  if (kind !== "school") return "/";
  const id = schoolIdFrom(slug);
  // All schools that have closed since were open in the first survey.
  return `/?${id.startsWith("closed:") ? "year=2022&" : ""}school=${encodeURIComponent(id)}`;
}

/**
 * What the network says, and only where there is none the copy on this device.
 * Newer data must never wait for the copy to be renewed.
 */
export async function answer({ url, mode }: Pick<Request, "url" | "mode">, { ask, kept }: {
  ask: () => Promise<Response>;
  kept: (path: string) => Promise<Response | undefined>;
}): Promise<Response> {
  try {
    return await ask();
  } catch (error) {
    // The page needs it no longer, for example when a panel is closed. That says nothing about the network.
    if ((error as Error).name === "AbortError") throw error;
    const { pathname, origin } = new URL(url);
    if (mode === "navigate" && pathname !== "/") return Response.redirect(origin + standIn(pathname));
    const copy = await kept(pathname);
    if (copy) return copy;
    throw error;
  }
}
