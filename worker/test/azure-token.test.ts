import { describe, expect, it } from "vitest";
import { handle } from "../src/app";
import { readConfig } from "../src/config";
import { AZURE_TOKEN_SECONDS, createAzureSpeechTokens, type SpeechTokens } from "../src/speech-tokens";
import { asOwner, config, fakeVerifier, get, post } from "./helpers";

/** Hands out numbered tokens and counts how often it was asked. */
function fakeSpeechTokens(): SpeechTokens & { issued: number } {
  return {
    issued: 0,
    async issue() {
      this.issued++;
      return { token: `token-${this.issued}`, region: "swedencentral", expiresInSeconds: 600 };
    },
  };
}

describe("POST /azure/token", () => {
  it("gives the owner a short-lived token and the region", async () => {
    const speechTokens = fakeSpeechTokens();
    const res = await handle(post("/azure/token", asOwner()), { verifier: fakeVerifier, config, speechTokens });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ token: "token-1", region: "swedencentral", expiresInSeconds: 600 });
  });

  it.each([
    ["no Access JWT", {}],
    ["a JWT that does not verify", { "Cf-Access-Jwt-Assertion": "forged" }],
    ["someone else's JWT", { "Cf-Access-Jwt-Assertion": "valid:intruder@example.com" }],
  ])("is 403 with %s, and never asks Azure", async (_name, headers) => {
    const speechTokens = fakeSpeechTokens();
    const res = await handle(post("/azure/token", headers), { verifier: fakeVerifier, config, speechTokens });
    expect(res.status).toBe(403);
    expect(speechTokens.issued).toBe(0);
  });

  it("is POST only", async () => {
    const speechTokens = fakeSpeechTokens();
    const res = await handle(get("/azure/token", asOwner()), { verifier: fakeVerifier, config, speechTokens });
    expect(res.status).toBe(405);
  });

  it("says so when the Azure key or region is not set", async () => {
    const res = await handle(post("/azure/token", asOwner()), { verifier: fakeVerifier, config, speechTokens: null });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "azure_not_configured" });
  });

  it("is 502 when Azure refuses, without leaking the reason to the browser", async () => {
    const speechTokens: SpeechTokens = {
      async issue() {
        throw new Error("Azure STS: HTTP 401");
      },
    };
    const res = await handle(post("/azure/token", asOwner()), { verifier: fakeVerifier, config, speechTokens });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "azure_unavailable" });
  });
});

describe("Azure STS adapter", () => {
  it("asks the region's token service with the key and returns the token", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const tokens = createAzureSpeechTokens({
      key: "secret-key",
      region: "swedencentral",
      fetchFn: (async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), init });
        return new Response("eyJ.token.sig\n");
      }) as typeof fetch,
    });
    expect(await tokens.issue()).toEqual({
      token: "eyJ.token.sig",
      region: "swedencentral",
      expiresInSeconds: AZURE_TOKEN_SECONDS,
    });
    expect(calls[0]?.url).toBe("https://swedencentral.api.cognitive.microsoft.com/sts/v1.0/issueToken");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(new Headers(calls[0]?.init?.headers).get("Ocp-Apim-Subscription-Key")).toBe("secret-key");
  });

  it("fails with the status only, never the key", async () => {
    const tokens = createAzureSpeechTokens({
      key: "secret-key",
      region: "swedencentral",
      fetchFn: (async () => new Response("denied", { status: 401 })) as unknown as typeof fetch,
    });
    const error = await tokens.issue().catch((e: unknown) => e);
    expect(String(error)).toContain("HTTP 401");
    expect(String(error)).not.toContain("secret-key");
  });
});

describe("Azure settings", () => {
  const base = {
    ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
    ACCESS_AUD: "a".repeat(64),
    OWNER_EMAIL: "owner@example.com",
    APP_URL: "https://app.example.com/",
    LEARNER_ID: "learner-1",
  };

  it("are read with stray whitespace trimmed", () => {
    expect(readConfig({ ...base, AZURE_SPEECH_KEY: " key\n", AZURE_SPEECH_REGION: "SwedenCentral" })?.azureSpeech).toEqual({
      key: "key",
      region: "swedencentral",
    });
  });

  it.each([
    ["no key", { AZURE_SPEECH_REGION: "swedencentral" }],
    ["no region", { AZURE_SPEECH_KEY: "key" }],
    ["a region that would change the host", { AZURE_SPEECH_KEY: "key", AZURE_SPEECH_REGION: "evil.com/x" }],
  ])("are off with %s, while the rest of the Worker still runs", (_name, azure) => {
    const config = readConfig({ ...base, ...azure });
    expect(config).not.toBeNull();
    expect(config?.azureSpeech).toBeNull();
  });
});
