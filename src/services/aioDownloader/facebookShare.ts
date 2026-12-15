/**
 * Facebook "share" links (facebook.com/share/v/ID/, /share/r/ID/ ...) are redirect links.
 * Providers often reject them, so we follow the redirect on the server and hand the
 * provider the real video address instead. If anything goes wrong we return the
 * original link unchanged, so behaviour is never worse than before.
 */

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const FB_HOST = /(^|\.)(facebook\.com|fb\.com)$/i;
const MAX_HOPS = 5;
const TIMEOUT_MS = 6_000;

export function isFacebookShareLink(url: URL): boolean {
  return FB_HOST.test(url.hostname) && url.pathname.startsWith("/share/");
}

function isUsable(next: URL): boolean {
  return (
    FB_HOST.test(next.hostname) &&
    !next.pathname.startsWith("/share/") &&
    !next.pathname.startsWith("/login") &&
    !next.pathname.startsWith("/checkpoint")
  );
}

function decodeEntities(value: string): string {
  return value.replace(/&amp;/g, "&").replace(/&#38;/g, "&");
}

export async function resolveFacebookShare(url: URL): Promise<URL> {
  try {
    let current = new URL(url.toString());

    for (let hop = 0; hop < MAX_HOPS; hop += 1) {
      const response = await fetch(current.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          "user-agent": BROWSER_UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });

      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        const next = new URL(location, current);
        // never follow a redirect that leaves Facebook
        if (!FB_HOST.test(next.hostname)) return url;
        if (isUsable(next)) return next;
        if (next.pathname.startsWith("/login") || next.pathname.startsWith("/checkpoint")) return url;
        current = next;
        continue;
      }

      if (response.ok) {
        // some responses are a 200 page that names the real address
        const html = (await response.text()).slice(0, 200_000);
        const match = html.match(/property=["']og:url["'][^>]*content=["']([^"']+)["']/i);
        if (match) {
          const og = new URL(decodeEntities(match[1]), current);
          if (isUsable(og)) return og;
        }
      }
      return url;
    }
  } catch {
    /* fall through to the original link */
  }
  return url;
}
