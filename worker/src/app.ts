import {
  azureUsage,
  errorProfile,
  InvalidSubmission,
  parseSubmissions,
  toRecord,
  type AzureUsage,
  type Catalogue,
  type LearnerState,
  type StateResponse,
  type SessionInfo,
} from "@pronunciation-trainer/core";
import type { AccessVerifier } from "./access";
import type { Config } from "./config";
import type { DataStore } from "./data-store";
import type { Limiter } from "./limits";
import type { SpeechTokens } from "./speech-tokens";

export interface Deps {
  verifier: AccessVerifier;
  config: Config;
  /** The Error Catalogue the profile is computed with. */
  catalogue: Catalogue;
  /** Null when the Azure key or region is not set. */
  speechTokens: SpeechTokens | null;
  /** Null when the GitHub token or the data repo is not set. */
  data: DataStore | null;
  limiter: Limiter;
  now?: () => Date;
  newId?: () => string;
}

type Handler = (req: Request, ctx: { email: string; deps: Deps }) => Response | Promise<Response>;

/** Far above any real submission (a few kB per Attempt), far below what could hold minutes of audio. */
const MAX_BODY_BYTES = 512 * 1024;

const routes: Record<string, Partial<Record<string, Handler>>> = {
  "/session": {
    GET: async (_req, { email, deps }) =>
      json({
        learnerId: deps.config.learnerId,
        email,
        azureUsage: await currentUsage(deps),
      } satisfies SessionInfo),
  },
  "/azure/token": {
    POST: async (_req, { deps }) => {
      if (!deps.speechTokens) return json({ error: "azure_not_configured" }, 503);
      try {
        return json(await deps.speechTokens.issue());
      } catch (error) {
        console.warn("azure: token request failed", String(error));
        return json({ error: "azure_unavailable" }, 502);
      }
    },
  },
  "/attempts": {
    POST: async (req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      const body = await readJson(req);
      if ("error" in body) return json({ error: body.error }, body.status);
      let submissions;
      try {
        submissions = parseSubmissions(body.value);
      } catch (error) {
        if (error instanceof InvalidSubmission) return json({ error: "invalid_attempts", details: error.message }, 400);
        throw error;
      }
      const createdAt = now(deps);
      const records = submissions.map((s) =>
        toRecord(s, { id: (deps.newId ?? (() => crypto.randomUUID()))(), learnerId: deps.config.learnerId, createdAt }),
      );
      let state;
      try {
        ({ state } = await deps.data.appendAttempts(records));
      } catch (error) {
        console.warn("data: attempts not stored", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
      return json(
        {
          ids: records.map((r) => r.id),
          // Null if the Attempts are stored but the state could not be updated; POST /state/rebuild fixes it.
          azureUsage: state ? azureUsage(state, createdAt) : null,
        },
        201,
      );
    },
  },
  "/state": {
    GET: async (_req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      try {
        const state = await deps.data.readState();
        return json(stateBody(state, deps));
      } catch (error) {
        console.warn("data: state not read", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
    },
  },
  "/state/rebuild": {
    POST: async (_req, { deps }) => {
      if (!deps.data) return json({ error: "storage_not_configured" }, 503);
      try {
        const state = await deps.data.rebuildState();
        return json(stateBody(state, deps));
      } catch (error) {
        console.warn("data: state not rebuilt", String(error));
        return json({ error: "storage_unavailable" }, 502);
      }
    },
  },
  // Opened as a page: Access signs the owner in on the way, then we go back to the app.
  "/login": {
    GET: (_req, { deps }) => Response.redirect(deps.config.appUrl.href, 302),
  },
};

/** Body of `GET /state`: the stored state and what is derived from it at this moment. */
function stateBody(state: LearnerState, deps: Deps): StateResponse {
  const at = now(deps);
  return { state, azureUsage: azureUsage(state, at), errorProfile: errorProfile(deps.catalogue, state, at) };
}

function now(deps: Deps): Date {
  return deps.now?.() ?? new Date();
}

/** This month's Azure usage, or null when the data repo is not set up or not reachable. */
async function currentUsage(deps: Deps): Promise<AzureUsage | null> {
  if (!deps.data) return null;
  try {
    return azureUsage(await deps.data.readState(), now(deps));
  } catch (error) {
    console.warn("data: usage not read", String(error));
    return null;
  }
}

async function readJson(
  req: Request,
): Promise<{ value: unknown } | { error: string; status: number }> {
  const type = req.headers.get("Content-Type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) return { error: "unsupported_media_type", status: 415 };
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (declared > MAX_BODY_BYTES) return { error: "too_large", status: 413 };
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { error: "too_large", status: 413 };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return { error: "invalid_json", status: 400 };
  }
}

/** The Worker's HTTP API. Every route needs the owner's Access JWT; preflights are the exception. */
export async function handle(req: Request, deps: Deps): Promise<Response> {
  const allowedOrigin = corsOrigin(req, deps.config.appUrl.origin);

  if (req.method === "OPTIONS") {
    // Browsers send preflights without credentials, so they cannot carry the JWT.
    if (!allowedOrigin) return json({ error: "forbidden" }, 403);
    return withCors(
      new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
        },
      }),
      allowedOrigin,
    );
  }

  let res: Response;
  try {
    res = await route(req, deps);
  } catch (error) {
    // Still JSON with CORS headers, so the app can tell a server error from being offline.
    console.error("worker: unhandled error", String(error));
    res = json({ error: "internal_error" }, 500);
  }
  return withCors(res, allowedOrigin);
}

async function route(req: Request, deps: Deps): Promise<Response> {
  const token = accessToken(req);
  const identity = token ? await deps.verifier.verify(token) : null;
  if (!token) console.warn("access: no token on the request");
  if (!identity || identity.email.toLowerCase() !== deps.config.ownerEmail.toLowerCase()) {
    if (identity) console.warn("access: signed-in email is not OWNER_EMAIL");
    return json({ error: "forbidden" }, 403);
  }

  const pathname = new URL(req.url).pathname;
  const methods = routes[pathname];
  if (!methods) return json({ error: "not_found" }, 404);
  const handler = methods[req.method];
  if (!handler) return json({ error: "method_not_allowed" }, 405);
  const endpoint = `${req.method} ${pathname}`;
  let limit;
  try {
    limit = await deps.limiter.take(endpoint);
  } catch (error) {
    // Fail closed: without the counter there is no cost guard.
    console.error("limits: counter unavailable", String(error));
    return json({ error: "limits_unavailable" }, 503);
  }
  if (!limit.allowed) {
    console.warn("limits: daily limit reached", endpoint, limit.limit);
    return json({ error: "daily_limit", limit: limit.limit }, 429);
  }
  return handler(req, { email: identity.email, deps });
}

/** The 500 for a Worker without its settings, readable by the app so it can say so. */
export function notConfigured(req: Request, appUrl: string | undefined): Response {
  let appOrigin: string | null = null;
  try {
    appOrigin = appUrl ? new URL(appUrl).origin : null;
  } catch {
    // No usable APP_URL: no CORS headers.
  }
  return withCors(json({ error: "not_configured" }, 500), corsOrigin(req, appOrigin));
}

function corsOrigin(req: Request, appOrigin: string | null): string | null {
  const origin = req.headers.get("Origin");
  return origin !== null && origin === appOrigin ? origin : null;
}

function accessToken(req: Request): string | null {
  const header = req.headers.get("Cf-Access-Jwt-Assertion");
  if (header) return header;
  const cookie = req.headers.get("Cookie") ?? "";
  for (const pair of cookie.split(";")) {
    const [name, ...value] = pair.trim().split("=");
    if (name === "CF_Authorization") return value.join("=") || null;
  }
  return null;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** On every response: nothing is cached, sniffed, framed or leaked in a Referer. */
const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
} as const;

function withCors(res: Response, origin: string | null): Response {
  // Response.redirect() gives immutable headers, so copy before changing.
  const out = new Response(res.body, res);
  out.headers.append("Vary", "Origin");
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  if (origin) {
    out.headers.set("Access-Control-Allow-Origin", origin);
    out.headers.set("Access-Control-Allow-Credentials", "true");
  }
  return out;
}
