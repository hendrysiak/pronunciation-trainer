import { beforeAll, describe, expect, it } from "vitest";
import { createAccessVerifier, type Jwks } from "../src/access";
import { handle } from "../src/app";
import { baseDeps, config, get } from "./helpers";

// A real RS256 verifier, checked against tokens signed with a key made for the test.

const KID = "test-key";
const NOW = 1_800_000_000; // seconds
let signingKey: CryptoKey;
let otherKey: CryptoKey;
let jwks: Jwks;

const rsa = {
  name: "RSASSA-PKCS1-v1_5",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: "SHA-256",
} as const;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(rsa, true, ["sign", "verify"])) as CryptoKeyPair;
  const other = (await crypto.subtle.generateKey(rsa, true, ["sign", "verify"])) as CryptoKeyPair;
  signingKey = pair.privateKey;
  otherKey = other.privateKey;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  jwks = { keys: [{ ...jwk, kid: KID, alg: "RS256", use: "sig" }] };
});

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encode = (value: unknown) => b64url(new TextEncoder().encode(JSON.stringify(value)));

async function sign(
  claims: Record<string, unknown>,
  { key = signingKey, header = {} }: { key?: CryptoKey; header?: Record<string, unknown> } = {},
): Promise<string> {
  const input = `${encode({ alg: "RS256", kid: KID, typ: "JWT", ...header })}.${encode(claims)}`;
  const sig = await crypto.subtle.sign(rsa.name, key, new TextEncoder().encode(input));
  return `${input}.${b64url(new Uint8Array(sig))}`;
}

const validClaims = () => ({
  iss: config.accessTeamDomain,
  aud: [config.accessAudience],
  email: config.ownerEmail,
  sub: "user-id",
  iat: NOW - 60,
  nbf: NOW - 60,
  exp: NOW + 3600,
});

function verifier(
  fetchCount = { n: 0 },
  { clock = { t: NOW }, keys = () => jwks }: { clock?: { t: number }; keys?: () => Jwks } = {},
) {
  return createAccessVerifier({
    teamDomain: config.accessTeamDomain,
    audience: config.accessAudience,
    fetchJwks: async (url) => {
      expect(url).toBe("https://team.cloudflareaccess.com/cdn-cgi/access/certs");
      fetchCount.n++;
      return keys();
    },
    now: () => clock.t,
  });
}

describe("Access JWT verifier", () => {
  it("returns the email of a correctly signed token", async () => {
    expect(await verifier().verify(await sign(validClaims()))).toEqual({
      email: config.ownerEmail,
    });
  });

  it("accepts an audience given as a single string", async () => {
    const token = await sign({ ...validClaims(), aud: config.accessAudience });
    expect(await verifier().verify(token)).not.toBeNull();
  });

  it.each([
    ["another audience", { aud: ["someone-else"] }],
    ["another issuer", { iss: "https://evil.cloudflareaccess.com" }],
    ["an expired token", { exp: NOW - 1 }],
    ["a token not valid yet", { nbf: NOW + 600 }],
    ["no email", { email: undefined }],
  ])("rejects %s", async (_name, override) => {
    expect(await verifier().verify(await sign({ ...validClaims(), ...override }))).toBeNull();
  });

  it("logs why a token was rejected, never the token", async () => {
    const logged: Record<string, unknown>[] = [];
    const v = createAccessVerifier({
      teamDomain: config.accessTeamDomain,
      audience: config.accessAudience,
      fetchJwks: async () => jwks,
      now: () => NOW,
      log: (_message, details) => logged.push(details),
    });
    const token = await sign({ ...validClaims(), aud: ["someone-else"] });
    await v.verify(token);
    await v.verify(await sign({ ...validClaims(), iss: "https://other.cloudflareaccess.com" }));
    expect(logged).toEqual([
      { reason: "wrong_audience" },
      { reason: "wrong_issuer", iss: "https://other.cloudflareaccess.com" },
    ]);
    expect(JSON.stringify(logged)).not.toContain(token.split(".")[2]);
  });

  it("rejects a token signed with another key", async () => {
    expect(await verifier().verify(await sign(validClaims(), { key: otherKey }))).toBeNull();
  });

  it("rejects a token whose claims were changed after signing", async () => {
    const [h, , s] = (await sign(validClaims())).split(".");
    const forged = `${h}.${encode({ ...validClaims(), email: "intruder@example.com" })}.${s}`;
    expect(await verifier().verify(forged)).toBeNull();
  });

  it.each([
    ["alg none", { alg: "none" }],
    ["HS256", { alg: "HS256" }],
    ["an unknown key id", { kid: "unknown" }],
  ])("rejects %s", async (_name, header) => {
    expect(await verifier().verify(await sign(validClaims(), { header }))).toBeNull();
  });

  it.each(["", "abc", "a.b", "a.b.c.d", "!!.@@.##"])("rejects the malformed token %j", async (t) => {
    expect(await verifier().verify(t)).toBeNull();
  });

  it("caches the keys between requests", async () => {
    const count = { n: 0 };
    const v = verifier(count);
    await v.verify(await sign(validClaims()));
    await v.verify(await sign(validClaims()));
    expect(count.n).toBe(1);
  });

  it("refetches the keys for an unknown key id at most once a minute", async () => {
    const count = { n: 0 };
    const clock = { t: NOW };
    const v = verifier(count, { clock });
    await v.verify(await sign(validClaims()));
    const unknown = await sign(validClaims(), { header: { kid: "rotated" } });
    for (let i = 0; i < 5; i++) expect(await v.verify(unknown)).toBeNull();
    expect(count.n).toBe(1);
    clock.t += 61;
    await v.verify(unknown);
    expect(count.n).toBe(2);
  });

  it("shares one fetch of the keys between concurrent requests", async () => {
    const count = { n: 0 };
    const v = verifier(count);
    const token = await sign(validClaims());
    const results = await Promise.all([v.verify(token), v.verify(token), v.verify(token)]);
    expect(results.every((r) => r?.email === config.ownerEmail)).toBe(true);
    expect(count.n).toBe(1);
  });

  it("skips a published key it cannot import and still uses the good one", async () => {
    const broken = { kty: "RSA", kid: "broken", n: "AQAB", e: "" };
    const v = verifier({ n: 0 }, { keys: () => ({ keys: [broken, ...jwks.keys] }) });
    expect(await v.verify(await sign(validClaims()))).not.toBeNull();
  });

  it("rejects a token with an empty signature", async () => {
    const [h, p] = (await sign(validClaims())).split(".");
    expect(await verifier().verify(`${h}.${p}.`)).toBeNull();
  });

  it("drives GET /session end to end", async () => {
    const deps = { ...baseDeps, verifier: verifier() };
    const ok = await handle(get("/session", { "Cf-Access-Jwt-Assertion": await sign(validClaims()) }), deps);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ learnerId: config.learnerId, email: config.ownerEmail, azureUsage: null });

    const expired = await sign({ ...validClaims(), exp: NOW - 1 });
    const no = await handle(get("/session", { "Cf-Access-Jwt-Assertion": expired }), deps);
    expect(no.status).toBe(403);
  });
});
