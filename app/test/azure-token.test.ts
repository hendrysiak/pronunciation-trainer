import { describe, expect, it } from "vitest";
import { createTokenSource } from "../src/scoring/azure-token";
import { ScoreError, type ScoreFailure } from "../src/scoring/scorer";

const API = "https://api.example.com";

function fakeFetch(respond: () => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

async function failureOf(promise: Promise<unknown>): Promise<ScoreFailure | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ScoreError) return error.failure;
    throw error;
  }
  return undefined;
}

const tokenBody = { token: "tok", region: "swedencentral", expiresInSeconds: 600 };

describe("Azure token source", () => {
  it("asks the Worker with the Access cookie and returns the token and region", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(tokenBody));
    expect(await createTokenSource(API, fn).get()).toEqual({ token: "tok", region: "swedencentral" });
    expect(calls[0]?.url).toBe("https://api.example.com/azure/token");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.credentials).toBe("include");
  });

  it("reuses a token until a minute before it expires", async () => {
    const clock = { t: 0 };
    const { fn, calls } = fakeFetch(() => Response.json(tokenBody));
    const tokens = createTokenSource(API, fn, () => clock.t);
    await tokens.get();
    clock.t = 8 * 60_000;
    await tokens.get();
    expect(calls).toHaveLength(1);
    clock.t = 9 * 60_000;
    await tokens.get();
    expect(calls).toHaveLength(2);
  });

  it("asks again after a refused token is forgotten", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(tokenBody));
    const tokens = createTokenSource(API, fn);
    await tokens.get();
    tokens.forget();
    await tokens.get();
    expect(calls).toHaveLength(2);
  });

  it.each<[string, () => Response, ScoreFailure]>([
    ["refused identity", () => Response.json({ error: "forbidden" }, { status: 403 }), { kind: "signed-out" }],
    [
      "Azure not set up",
      () => Response.json({ error: "azure_not_configured" }, { status: 503 }),
      { kind: "server", status: 503, error: "azure_not_configured" },
    ],
    [
      "Azure down",
      () => Response.json({ error: "azure_unavailable" }, { status: 502 }),
      { kind: "server", status: 502, error: "azure_unavailable" },
    ],
    ["an HTML page", () => new Response("<html>", { status: 200 }), { kind: "server", status: 200, error: "bad_token_response" }],
  ])("fails clearly on %s", async (_name, respond, failure) => {
    expect(await failureOf(createTokenSource(API, fakeFetch(respond).fn).get())).toEqual(failure);
  });

  it("is unreachable when the request fails", async () => {
    const fn = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await failureOf(createTokenSource(API, fn).get())).toEqual({ kind: "unreachable" });
  });
});
