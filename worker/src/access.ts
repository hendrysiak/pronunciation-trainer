// Verifies the Cloudflare Access JWT on each request (RS256, signature, issuer,
// audience, expiry). Uses WebCrypto only, no JWT library.
// https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/

export interface AccessIdentity {
  email: string;
}

export interface AccessVerifier {
  /** The identity in a valid token, or null for any token that does not verify. */
  verify(token: string): Promise<AccessIdentity | null>;
}

export interface Jwks {
  keys: (JsonWebKey & { kid?: string })[];
}

export interface AccessVerifierOptions {
  /** e.g. https://<team>.cloudflareaccess.com; also the expected `iss`. */
  teamDomain: string;
  /** The Access application's AUD tag. */
  audience: string;
  fetchJwks?: (url: string) => Promise<Jwks>;
  /** Current time in seconds. */
  now?: () => number;
  /** Where the reason for a rejected token goes (never the token itself); visible in `wrangler tail`. */
  log?: (message: string, details: Record<string, unknown>) => void;
}

const KEYS_TTL_SECONDS = 3600;
/** An unknown `kid` refetches the keys at most this often, so junk tokens cannot flood the certs URL. */
const REFETCH_COOLDOWN_SECONDS = 60;
/** Leeway for `nbf` only; an expired token is never accepted. */
const CLOCK_SKEW_SECONDS = 60;
const ALGORITHM = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;

export function createAccessVerifier(options: AccessVerifierOptions): AccessVerifier {
  const teamDomain = options.teamDomain.replace(/\/+$/, "");
  const certsUrl = `${teamDomain}/cdn-cgi/access/certs`;
  const fetchJwks = options.fetchJwks ?? defaultFetchJwks;
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));
  const log = options.log ?? ((message, details) => console.warn(message, JSON.stringify(details)));

  function reject(reason: string, details: Record<string, unknown> = {}): null {
    log("access: token rejected", { reason, ...details });
    return null;
  }

  let cached: { keys: Map<string, CryptoKey>; fetchedAt: number } | undefined;
  // Concurrent requests share one fetch of the keys.
  let loading: Promise<Map<string, CryptoKey>> | undefined;

  async function fetchKeys(): Promise<Map<string, CryptoKey>> {
    const jwks = await fetchJwks(certsUrl);
    const keys = new Map<string, CryptoKey>();
    for (const jwk of jwks.keys) {
      if (!jwk.kid || jwk.kty !== "RSA") continue;
      const { kid, key_ops: _ops, ...material } = jwk;
      try {
        keys.set(kid, await crypto.subtle.importKey("jwk", material, ALGORITHM, false, ["verify"]));
      } catch {
        // Skip a key WebCrypto refuses rather than lose every key.
      }
    }
    cached = { keys, fetchedAt: now() };
    return keys;
  }

  function loadKeys(): Promise<Map<string, CryptoKey>> {
    loading ??= fetchKeys().finally(() => {
      loading = undefined;
    });
    return loading;
  }

  async function keyFor(kid: string): Promise<CryptoKey | undefined> {
    const age = cached ? now() - cached.fetchedAt : Infinity;
    if (age >= KEYS_TTL_SECONDS) return (await loadKeys()).get(kid);
    const key = cached?.keys.get(kid);
    if (key) return key;
    // Unknown kid: Access may have rotated its keys, so refetch, but not too often.
    return age >= REFETCH_COOLDOWN_SECONDS ? (await loadKeys()).get(kid) : undefined;
  }

  return {
    async verify(token) {
      const parts = token.split(".");
      if (parts.length !== 3) return reject("malformed");
      const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

      const header = decodeJson(headerPart);
      const claims = decodeJson(payloadPart);
      const signature = decodeBase64Url(signaturePart);
      if (!header || !claims || !signature) return reject("malformed");
      if (header.alg !== "RS256" || typeof header.kid !== "string") return reject("bad_header");

      let key: CryptoKey | undefined;
      try {
        key = await keyFor(header.kid);
      } catch (error) {
        return reject("keys_unavailable", { certsUrl, error: String(error) });
      }
      if (!key) return reject("unknown_key");

      const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
      try {
        if (!(await crypto.subtle.verify(ALGORITHM, key, signature, signed))) return reject("bad_signature");
      } catch {
        return reject("bad_signature");
      }

      const t = now();
      if (claims.iss !== teamDomain) return reject("wrong_issuer", { iss: claims.iss });
      const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
      if (!aud.includes(options.audience)) return reject("wrong_audience");
      if (typeof claims.exp !== "number" || claims.exp <= t) return reject("expired");
      if (typeof claims.nbf === "number" && claims.nbf > t + CLOCK_SKEW_SECONDS) return reject("not_yet_valid");
      if (typeof claims.email !== "string" || claims.email === "") return reject("no_email");

      return { email: claims.email };
    },
  };
}

async function defaultFetchJwks(url: string): Promise<Jwks> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Access certs: HTTP ${res.status}`);
  const body = await res.text();
  try {
    return JSON.parse(body) as Jwks;
  } catch {
    throw new Error(`Access certs: not JSON (${res.headers.get("Content-Type")}): ${body.slice(0, 80)}`);
  }
}

function decodeBase64Url(part: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(part)) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeJson(part: string): Record<string, unknown> | null {
  const bytes = decodeBase64Url(part);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
