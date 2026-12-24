import { fetchBuildingTile } from "@/lib/buildings/server";
import { validBuildingTile } from "@/lib/buildings/tiles";

export const runtime = "nodejs";
export const maxDuration = 15;
const fail = (status: number, why?: { reason: string; code?: string }) => Response.json({ error: "건물 정보를 불러오지 못했습니다", ...why }, { status, headers: { "Cache-Control": "no-store" } });
// VWorld's own codes, then those of the connection.
const CODES = ["INVALID_KEY", "INCORRECT_KEY", "UNAVAILABLE_KEY", "INVALID_DOMAIN", "OVER_REQUEST_LIMIT", "PARAM_REQUIRED", "INVALID_TYPE", "INVALID_RANGE", "SYSTEM_ERROR", "UNKNOWN_ERROR",
  "ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPROTO", "CERT_HAS_EXPIRED", "UND_ERR_CONNECT_TIMEOUT", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY"];
export async function GET(request: Request, context: { params: Promise<{ z: string; x: string; y: string }> }) {
  const { z, x, y } = await context.params;
  if (![z, x, y].every((part) => /^\d+$/.test(part)) || !validBuildingTile(Number(z), Number(x), Number(y))) return fail(400);
  const key = process.env.VWORLD_BUILDING_KEY;
  if (!key || process.env.BUILDINGS_ENABLED === "false") return fail(503);
  try {
    const tile = await fetchBuildingTile(Number(x), Number(y), { key, domain: process.env.VWORLD_BUILDING_DOMAIN, signal: request.signal });
    return Response.json(tile, { headers: {
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
    } });
  } catch (error) {
    if (request.signal.aborted) return fail(502, { reason: "cancelled" }); // Normal viewport cancellation.
    // Only fixed words, in the log and in the answer: fetch errors can contain the credential-bearing URL.
    const known = ["Building source invalid JSON","Building source invalid key", "Building source invalid domain", "Building source HTTP failure", "Building source unavailable", "Incomplete building source", "Invalid building geometry", "Repeated building page"];
    const reason = error instanceof Error && known.includes(error.message) ? error.message
      : error instanceof Error && error.name === "TimeoutError" ? "timeout" : "transport";
    const thrown = error as { code?: unknown; cause?: { code?: unknown } } | undefined;
    const given = String(thrown?.code ?? thrown?.cause?.code);
    const code = CODES.includes(given) || /^HTTP_\d{3}$/.test(given) ? given : undefined;
    const redact = (message: string) => message.replaceAll(key, "[redacted]").replaceAll(encodeURIComponent(key), "[redacted]").replace(/https?:\/\/\S+/g, "[upstream]").slice(0, 240);
    console.warn("Building tile unavailable", { reason,
      detail: error instanceof Error ? redact(error.message) : undefined,
      cause: error instanceof Error && error.cause instanceof Error ? redact(error.cause.message) : undefined,
      kind: error instanceof TypeError ? "TypeError" : error instanceof SyntaxError ? "SyntaxError" : "Error",
      code,
    });
    return fail(502, { reason, code });
  }
}
