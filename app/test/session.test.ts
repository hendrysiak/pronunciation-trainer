import { describe, expect, it } from "vitest";
import { loadSession, loginUrl } from "../src/session";

const API = "https://api.example.com";

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

describe("loadSession", () => {
  it("is signed in with the Worker's session, sending the Access cookie", async () => {
    const azureUsage = { month: "2026-12", seconds: 600, limitSeconds: 18_000 };
    const session = { learnerId: "learner-1", email: "owner@example.com", azureUsage };
    const { fn, calls } = fakeFetch(() => Response.json(session));
    expect(await loadSession(API, fn)).toEqual({ kind: "signed-in", session });
    expect(calls[0]?.url).toBe("https://api.example.com/session");
    expect(calls[0]?.init?.credentials).toBe("include");
  });

  it("has no Azure usage when the Worker gives none", async () => {
    const { fn } = fakeFetch(() => Response.json({ learnerId: "learner-1", email: "owner@example.com" }));
    expect(await loadSession(API, fn)).toEqual({
      kind: "signed-in",
      session: { learnerId: "learner-1", email: "owner@example.com", azureUsage: null },
    });
  });

  it("is signed out when the Worker refuses the identity", async () => {
    const { fn } = fakeFetch(() => Response.json({ error: "forbidden" }, { status: 403 }));
    expect(await loadSession(API, fn)).toEqual({ kind: "signed-out" });
  });

  it("is unreachable when the request fails (offline, or Access login redirect)", async () => {
    const { fn } = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await loadSession(API, fn)).toEqual({ kind: "unreachable" });
  });

  it("reports an error, not a crash, when a 200 is not the session", async () => {
    const html = fakeFetch(() => new Response("<html>portal</html>", { status: 200 }));
    expect(await loadSession(API, html.fn)).toEqual({ kind: "error", status: 200 });
    const wrongShape = fakeFetch(() => Response.json({ hello: "world" }));
    expect(await loadSession(API, wrongShape.fn)).toEqual({ kind: "error", status: 200 });
  });

  it("reports other server errors with their status", async () => {
    const { fn } = fakeFetch(() => Response.json({ error: "not_configured" }, { status: 500 }));
    expect(await loadSession(API, fn)).toEqual({ kind: "error", status: 500 });
  });
});

describe("loginUrl", () => {
  it("points at the Worker's login page, with or without a trailing slash", () => {
    expect(loginUrl(API)).toBe("https://api.example.com/login");
    expect(loginUrl(`${API}/`)).toBe("https://api.example.com/login");
  });
});
