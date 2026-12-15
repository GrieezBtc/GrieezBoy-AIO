import { codeFromHttpStatus, codeFromUpstreamText, downloadError } from "../errors";
import { normalizeAioResponse } from "../normalizer";
import type { AioResponse, SupportedPlatform } from "../types";

const ENDPOINT = "https://api.scrapecreators.com/v1/facebook/post";
const REQUEST_TIMEOUT_MS = 30_000;

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function key(): string | null {
  const value = process.env.SCRAPECREATORS_API_KEY?.trim();
  return value || null;
}

export function isScrapeCreatorsConfigured(): boolean {
  return key() !== null;
}

/** Facebook fallback. Only public posts/Reels; returns direct hd/sd file links. */
export async function resolveScrapeCreators(
  url: string,
  platform: SupportedPlatform,
  signal?: AbortSignal,
): Promise<AioResponse> {
  const apiKey = key();
  if (!apiKey) return downloadError("UPSTREAM_ERROR");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);

  try {
    const response = await fetch(`${ENDPOINT}?url=${encodeURIComponent(url)}`, {
      method: "GET",
      headers: { "x-api-key": apiKey, accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }

    if (!response.ok) {
      const hint = typeof body === "string" ? body : JSON.stringify(body ?? "");
      const textCode = codeFromUpstreamText(hint.slice(0, 500));
      const code =
        textCode === "UPSTREAM_ERROR" ? codeFromHttpStatus(response.status) : textCode;
      console.error(
        `[scrapecreators] ${platform} http=${response.status} -> ${code} url=${url.slice(0, 220)} body=${hint.slice(0, 300)}`,
      );
      return downloadError(code);
    }

    if (!isRec(body)) return downloadError("MALFORMED_RESPONSE");

    const video = isRec(body.video) ? body.video : null;
    const hd = typeof video?.hd_url === "string" ? video.hd_url : undefined;
    const sd = typeof video?.sd_url === "string" ? video.sd_url : undefined;

    if (!hd && !sd) {
      console.error(
        `[scrapecreators] ${platform} ok-response but no video url=${url.slice(0, 220)} body=${text.slice(0, 300)}`,
      );
      return downloadError("NO_MEDIA");
    }

    const title =
      typeof body.description === "string" && body.description.trim()
        ? body.description.trim().slice(0, 140)
        : "Facebook video";

    const normalized = normalizeAioResponse(
      {
        platform: "facebook",
        title,
        thumbnail: typeof video?.thumbnail === "string" ? video.thumbnail : undefined,
        duration: video?.length_in_second,
        hd,
        sd,
      },
      { url, platform },
    );

    if (!normalized.success) {
      console.error(
        `[scrapecreators] ${platform} normalize failed -> ${normalized.error.code} url=${url.slice(0, 220)}`,
      );
    }
    return normalized;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === "AbortError" || name === "TimeoutError") return downloadError("TIMEOUT");
    return downloadError("NETWORK_ERROR");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}
