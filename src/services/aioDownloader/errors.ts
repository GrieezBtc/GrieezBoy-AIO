import type { DownloadErrorCode, NormalizedDownloadError } from "./types";

type ErrorSpec = { message: string; retryable: boolean };

/**
 * User-facing copy. Raw upstream errors are NEVER surfaced; they are mapped
 * onto this fixed table first.
 */
export const ERROR_CATALOG: Record<DownloadErrorCode, ErrorSpec> = {
  INVALID_URL: {
    message:
      "That link couldn't be read. Open it in your browser, copy the full address from the address bar, and try again.",
    retryable: false,
  },
  UNSUPPORTED_PLATFORM: {
    message:
      "That source isn't supported yet. Supported: YouTube, TikTok, Instagram, Facebook, X, Pinterest, Threads, Snapchat.",
    retryable: false,
  },
  PRIVATE_CONTENT: {
    message:
      "This content is private or restricted. Only publicly accessible media can be processed.",
    retryable: false,
  },
  CONTENT_NOT_FOUND: {
    message: "Nothing was found at that address. It may have been deleted.",
    retryable: false,
  },
  RATE_LIMITED: {
    message: "Too many requests right now. Wait a few seconds and try again.",
    retryable: true,
  },
  TIMEOUT: {
    message: "The engine timed out while resolving this media. Try again.",
    retryable: true,
  },
  PROVIDER_QUOTA_EXCEEDED: {
    message:
      "The download provider has run out of credits. Please try again later.",
    retryable: false,
  },
  UPSTREAM_ERROR: {
    message: "The media engine is temporarily unavailable. Try again shortly.",
    retryable: true,
  },
  MALFORMED_RESPONSE: {
    message: "The engine returned an unreadable payload for this link.",
    retryable: true,
  },
  NO_MEDIA: {
    message: "No downloadable media was found on that page.",
    retryable: false,
  },
  NETWORK_ERROR: {
    message: "Network connection to the media engine failed.",
    retryable: true,
  },
  AUTH_REQUIRED: {
    message: "Create a free account to use this platform. Guests can use Snapchat and Threads.",
    retryable: false,
  },
  NO_COINS: {
    message: "You're out of coins 🪙. Top up or go premium to keep downloading.",
    retryable: false,
  },
  TRIAL_EXPIRED: {
    message: "Your free week has ended. Subscribe to premium to keep downloading.",
    retryable: false,
  },
  DAILY_LIMIT: {
    message: "You've used your 3 free downloads for today. Come back tomorrow or go premium.",
    retryable: false,
  },
  UNKNOWN: {
    message: "Something went wrong while processing that link.",
    retryable: true,
  },
};

export const ERROR_TITLES: Record<DownloadErrorCode, string> = {
  INVALID_URL: "Invalid link",
  UNSUPPORTED_PLATFORM: "Unsupported platform",
  PRIVATE_CONTENT: "Private content",
  CONTENT_NOT_FOUND: "Content not found",
  RATE_LIMITED: "Too many requests",
  TIMEOUT: "Request timed out",
  UPSTREAM_ERROR: "Service unavailable",
  PROVIDER_QUOTA_EXCEEDED: "Provider limit reached",
  MALFORMED_RESPONSE: "Unreadable response",
  NO_MEDIA: "No media found",
  NETWORK_ERROR: "Network error",
  AUTH_REQUIRED: "Sign in required",
  NO_COINS: "Out of coins",
  TRIAL_EXPIRED: "Free trial ended",
  DAILY_LIMIT: "Daily limit reached",
  UNKNOWN: "Unknown error",
};

export function downloadError(
  code: DownloadErrorCode,
  overrideMessage?: string,
): NormalizedDownloadError {
  const spec = ERROR_CATALOG[code];
  return {
    success: false,
    error: {
      code,
      message: overrideMessage ?? spec.message,
      retryable: spec.retryable,
    },
  };
}

/** Maps an HTTP status from the upstream provider onto a safe error code. */
export function codeFromHttpStatus(status: number): DownloadErrorCode {
  if (status === 400) return "INVALID_URL";
  if (status === 401 || status === 403) return "PRIVATE_CONTENT";
  if (status === 404 || status === 410) return "CONTENT_NOT_FOUND";
  if (status === 408 || status === 504) return "TIMEOUT";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "UPSTREAM_ERROR";
  return "UPSTREAM_ERROR";
}

const TEXT_PATTERNS: Array<[RegExp, DownloadErrorCode]> = [
  [/\b(no credits left|out of credits|credits exhausted|credits depleted|insufficient credits|quota exceeded|quota exhausted|quota depleted|credit balance is zero|no remaining credits)\b/i, "PROVIDER_QUOTA_EXCEEDED"],
  [/\b(private|restricted|login required|sign in|age.?restricted|protected)\b/i, "PRIVATE_CONTENT"],
  [/\b(service|temporarily|currently|server) (is )?unavailable\b/i, "UPSTREAM_ERROR"],
  [/\b(not found|deleted|removed|does not exist|no such|(video|content|snap|story|post|media) (is )?(unavailable|not available))\b/i, "CONTENT_NOT_FOUND"],
  [/\b(rate.?limit|too many requests|throttl)\b/i, "RATE_LIMITED"],
  [/\b(timed? ?out|timeout|deadline)\b/i, "TIMEOUT"],
  [/\b(invalid url|bad url|malformed url|unsupported url)\b/i, "INVALID_URL"],
  [/\b(unsupported|not supported)\b/i, "UNSUPPORTED_PLATFORM"],
  [/\b(no media|nothing to download|empty result)\b/i, "NO_MEDIA"],
];

/** Maps an arbitrary upstream error string onto a safe internal code. */
export function codeFromUpstreamText(text: string): DownloadErrorCode {
  for (const [pattern, code] of TEXT_PATTERNS) {
    if (pattern.test(text)) return code;
  }
  return "UPSTREAM_ERROR";
}
