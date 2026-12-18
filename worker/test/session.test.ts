import { describe, expect, it } from "vitest";
import { exports } from "cloudflare:workers";
import { handle } from "../src/app";
import { asOwner, config, fakeVerifier, get } from "./helpers";

const deps = { verifier: fakeVerifier, config, speechTokens: null };

describe("GET /session", () => {
  it("answers with the learner id for the owner", async () => {
    const res = await handle(get("/session", asOwner()), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(await res.json()).toEqual({ learnerId: "learner-1", email: "owner@example.com" });
  });

  it("accepts the Access cookie when the header is missing", async () => {
    const res = await handle(
      get("/session", { Cookie: `theme=dark; CF_Authorization=valid:${config.ownerEmail}` }),
      deps,
    );
    expect(res.status).toBe(200);
  });

  it("matches the owner's email case-insensitively", async () => {
    const res = await handle(
      get("/session", { "Cf-Access-Jwt-Assertion": "valid:Owner@Example.com" }),
      deps,
    );
    expect(res.status).toBe(200);
  });

  it("is 403 without an Access JWT", async () => {
    const res = await handle(get("/session"), deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  it("is 403 when the JWT does not verify", async () => {
    const res = await handle(get("/session", { "Cf-Access-Jwt-Assertion": "forged" }), deps);
    expect(res.status).toBe(403);
  });

  it("is 403 for a valid JWT of someone else", async () => {
    const res = await handle(
      get("/session", { "Cf-Access-Jwt-Assertion": "valid:intruder@example.com" }),
      deps,
    );
    expect(res.status).toBe(403);
  });
});

describe("routing", () => {
  it("is 404 for an unknown path, after auth", async () => {
    expect((await handle(get("/nope", asOwner()), deps)).status).toBe(404);
    expect((await handle(get("/nope"), deps)).status).toBe(403);
  });

  it("is 405 for a known path with the wrong method", async () => {
    const res = await handle(
      new Request("https://api.example.com/session", { method: "POST", headers: asOwner() }),
      deps,
    );
    expect(res.status).toBe(405);
  });

  it("GET /login sends the signed-in owner back to the app", async () => {
    const res = await handle(get("/login", asOwner()), deps);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("https://app.example.com/trainer/");
  });
});

describe("CORS", () => {
  const app = config.appUrl.origin;

  it("allows the app's origin with credentials", async () => {
    const res = await handle(get("/session", asOwner({ Origin: app })), deps);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(app);
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(res.headers.get("Vary")).toContain("Origin");
  });

  it("adds CORS headers to errors too, so the app can read them", async () => {
    const res = await handle(get("/session", { Origin: app }), deps);
    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(app);
  });

  it("gives no CORS headers to another origin", async () => {
    const res = await handle(get("/session", asOwner({ Origin: "https://evil.example" })), deps);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers the app's preflight without a JWT", async () => {
    const res = await handle(
      new Request("https://api.example.com/session", {
        method: "OPTIONS",
        headers: { Origin: app, "Access-Control-Request-Method": "GET" },
      }),
      deps,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(app);
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("GET");
  });

  it("refuses a preflight from another origin", async () => {
    const res = await handle(
      new Request("https://api.example.com/session", {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" },
      }),
      deps,
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("deployed entry point", () => {
  it("fails closed with 500 when the Access secrets are not set", async () => {
    const res = await exports.default.fetch("https://api.example.com/session", {
      headers: { "Cf-Access-Jwt-Assertion": "anything" },
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "not_configured" });
  });

  it("lets the app read that 500, so it can show an error instead of 'unreachable'", async () => {
    const res = await exports.default.fetch("https://api.example.com/session", {
      headers: { Origin: "https://hendrysiak.github.io" },
    });
    expect(res.status).toBe(500);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://hendrysiak.github.io");
  });
});

describe("security headers", () => {
  it("are on success, refusal and preflight responses", async () => {
    const responses = [
      await handle(get("/session", asOwner()), deps),
      await handle(get("/session"), deps),
      await handle(
        new Request(`https://api.example.com/session`, {
          method: "OPTIONS",
          headers: { Origin: config.appUrl.origin },
        }),
        deps,
      ),
    ];
    for (const res of responses) {
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(res.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
      expect(res.headers.get("Strict-Transport-Security")).toContain("max-age=");
    }
  });
});
