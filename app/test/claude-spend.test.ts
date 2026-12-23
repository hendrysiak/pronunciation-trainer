import { claudeSpend } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { loadClaudeSpend } from "../src/claude-spend";
import { dollars } from "../src/strings";

const API = "https://api.example.com";
const respond = (res: () => Response) => (async () => res()) as unknown as typeof fetch;

describe("loadClaudeSpend", () => {
  it("reads the month's spend", async () => {
    const body = claudeSpend(new Date("2026-12-23T10:00:00Z"), { tips: { calls: 3, usd: 0.02 } }, null);
    expect(await loadClaudeSpend(API, respond(() => Response.json(body)))).toEqual({ kind: "ok", body });
  });

  it("reports an older server and an unreadable answer as errors", async () => {
    expect(await loadClaudeSpend(API, respond(() => Response.json({ error: "not_found" }, { status: 404 })))).toMatchObject({ kind: "error", status: 404 });
    expect(await loadClaudeSpend(API, respond(() => Response.json({ month: "2026-12", usd: 1, since: null, purposes: {} })))).toMatchObject({ error: "unreadable" });
  });
});

describe("dollars", () => {
  it("shows cents, and says when there is less than one", () => {
    expect([0, 0.0004, 0.01, 1.234].map(dollars)).toEqual(["$0.00", "under $0.01", "$0.01", "$1.23"]);
  });
});
