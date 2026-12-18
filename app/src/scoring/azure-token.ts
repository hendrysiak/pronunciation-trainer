import { ScoreError } from "./scorer";

export interface SpeechToken {
  token: string;
  region: string;
}

export interface TokenSource {
  /** A valid Azure token, from cache while it has at least a minute left. Throws ScoreError. */
  get(): Promise<SpeechToken>;
  /** Drops the cached token, e.g. after Azure refused it. */
  forget(): void;
}

/** Leaves a minute for a recording started just before the token expires. */
const MARGIN_MS = 60_000;

export function createTokenSource(
  apiUrl: string,
  fetchFn: typeof fetch = (...args) => fetch(...args),
  now: () => number = Date.now,
): TokenSource {
  const url = new URL("azure/token", apiUrl.endsWith("/") ? apiUrl : `${apiUrl}/`);
  let cached: { token: SpeechToken; until: number } | undefined;

  return {
    async get() {
      if (cached && now() < cached.until) return cached.token;
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        });
      } catch {
        throw new ScoreError({ kind: "unreachable" });
      }
      if (res.status === 401 || res.status === 403) throw new ScoreError({ kind: "signed-out" });
      const body: unknown = await res.json().catch(() => null);
      const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
      if (!res.ok) {
        const error = typeof fields.error === "string" ? fields.error : null;
        throw new ScoreError({ kind: "server", status: res.status, error });
      }
      const { token, region, expiresInSeconds } = fields;
      if (typeof token !== "string" || typeof region !== "string" || typeof expiresInSeconds !== "number") {
        throw new ScoreError({ kind: "server", status: res.status, error: "bad_token_response" });
      }
      cached = { token: { token, region }, until: now() + expiresInSeconds * 1000 - MARGIN_MS };
      return cached.token;
    },
    forget() {
      cached = undefined;
    },
  };
}
