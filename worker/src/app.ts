import type { SessionInfo } from "@pronunciation-trainer/core";
import type { AccessVerifier } from "./access";
import type { Config } from "./config";
import type { SpeechTokens } from "./speech-tokens";

export interface Deps {
  verifier: AccessVerifier;
  config: Config;
  /** Null when the Azure key or region is not set. */
  speechTokens: SpeechTokens | null;
}

type Handler = (req: Request, ctx: { email: string; deps: Deps }) => Response | Promise<Response>;

const routes: Record<string, Partial<Record<string, Handler>>> = {
  "/session": {
    GET: (_req, { email, deps }) =>
      json({ learnerId: deps.config.learnerId, email } satisfies SessionInfo),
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
  // Opened as a page: Access signs the owner in on the way, then we go back to the app.
  "/login": {
    GET: (_req, { deps }) => Response.redirect(deps.config.appUrl.href, 302),
  },
};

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

  return withCors(await route(req, deps), allowedOrigin);
}

async function route(req: Request, deps: Deps): Promise<Response> {
  const token = accessToken(req);
  const identity = token ? await deps.verifier.verify(token) : null;
  if (!token) console.warn("access: no token on the request");
  if (!identity || identity.email.toLowerCase() !== deps.config.ownerEmail.toLowerCase()) {
    if (identity) console.warn("access: signed-in email is not OWNER_EMAIL");
    return json({ error: "forbidden" }, 403);
  }

  const methods = routes[new URL(req.url).pathname];
  if (!methods) return json({ error: "not_found" }, 404);
  const handler = methods[req.method];
  if (!handler) return json({ error: "method_not_allowed" }, 405);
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
