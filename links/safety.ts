/**
 * Whether a destination is known to be unsafe, asked before a link is created or changed and
 * again by the sweep. Google Web Risk (`uris.search`) when `WEB_RISK_API_KEY` is set; without it
 * nothing is flagged, which development and specs rely on.
 */
export interface LinkSafety {
  check(url: string, signal?: AbortSignal): Promise<SafetyVerdict>;
}

export type SafetyVerdict = { readonly safe: true } | { readonly safe: false; readonly threats: readonly string[] };

const THREATS = ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"] as const;

export function webRiskSafety(apiKey: string, fetcher: typeof fetch = fetch): LinkSafety {
  return {
    check: async (url, signal) => {
      const query = new URLSearchParams([...THREATS.map((threat) => ["threatTypes", threat] as [string, string]), ["uri", url], ["key", apiKey]]);
      const response = await fetcher(`https://webrisk.googleapis.com/v1/uris:search?${query}`, { signal: signal ?? null });
      if (!response.ok) throw new Error(`Web Risk answered ${response.status}`);
      const body = (await response.json()) as { readonly threat?: { readonly threatTypes?: readonly string[] } };
      const threats = body.threat?.threatTypes ?? [];
      return threats.length === 0 ? { safe: true } : { safe: false, threats };
    },
  };
}

export const unconfiguredSafety: LinkSafety = { check: async () => ({ safe: true }) };
