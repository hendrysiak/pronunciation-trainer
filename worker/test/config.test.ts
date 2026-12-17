import { describe, expect, it } from "vitest";
import { readConfig, type Env } from "../src/config";

const good: Env = {
  ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
  ACCESS_AUD: "0123456789abcdef".repeat(4),
  OWNER_EMAIL: "owner@example.com",
  APP_URL: "https://hendrysiak.github.io/pronunciation-trainer/",
  LEARNER_ID: "learner-1",
};

describe("readConfig", () => {
  it("reads complete, well-formed settings", () => {
    expect(readConfig(good)).toMatchObject({
      accessTeamDomain: "https://team.cloudflareaccess.com",
      ownerEmail: "owner@example.com",
    });
  });

  it("trims stray whitespace and a trailing slash pasted with a secret", () => {
    const config = readConfig({
      ...good,
      ACCESS_TEAM_DOMAIN: " https://Team.cloudflareaccess.com/\n",
      ACCESS_AUD: `${good.ACCESS_AUD}\n`,
      OWNER_EMAIL: " owner@example.com ",
    });
    expect(config).toMatchObject({
      accessTeamDomain: "https://team.cloudflareaccess.com",
      accessAudience: good.ACCESS_AUD,
      ownerEmail: "owner@example.com",
    });
  });

  it.each([
    ["a team domain that is not Cloudflare's", { ACCESS_TEAM_DOMAIN: "https://evil.example.com" }],
    ["a look-alike team domain", { ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com.evil.io" }],
    ["a team domain over http", { ACCESS_TEAM_DOMAIN: "http://team.cloudflareaccess.com" }],
    ["a team domain with a path", { ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com/x" }],
    ["an AUD that is not a 64-hex tag", { ACCESS_AUD: "test-audience" }],
    ["an owner email without @", { OWNER_EMAIL: "owner" }],
    ["an app URL over http", { APP_URL: "http://hendrysiak.github.io/" }],
    ["a missing setting", { OWNER_EMAIL: "" }],
  ])("fails closed on %s", (_name, override: Partial<Env>) => {
    expect(readConfig({ ...good, ...override })).toBeNull();
  });
});
