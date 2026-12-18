import { describe, expect, it } from "vitest";
import { createGitHubStorage, toBase64, WriteConflict } from "../src/storage";

interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: Record<string, unknown> | null;
}

/** Answers GitHub API calls from a list of handlers, recording each call. */
function fakeGitHub(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = {
      url: String(url),
      method: init?.method ?? "GET",
      headers: new Headers(init?.headers),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { storage: createGitHubStorage({ token: "secret-token", repo: "owner/data", fetchFn }), calls };
}

const TEXT = "Azure heard: “think” – ćwiczenie\n";

describe("GitHub storage", () => {
  it("reads a file's UTF-8 text and SHA with the token", async () => {
    const { storage, calls } = fakeGitHub(() =>
      Response.json({ type: "file", sha: "abc", encoding: "base64", content: toBase64(TEXT).replace(/(.{20})/g, "$1\n") }),
    );
    expect(await storage.read("attempts/2026-12-18.jsonl")).toEqual({ content: TEXT, sha: "abc" });
    expect(calls[0]!.url).toBe("https://api.github.com/repos/owner/data/contents/attempts/2026-12-18.jsonl");
    expect(calls[0]!.headers.get("Authorization")).toBe("Bearer secret-token");
  });

  it("reads a file over 1 MB through its blob", async () => {
    const { storage, calls } = fakeGitHub(({ url }) =>
      url.includes("/git/blobs/")
        ? Response.json({ encoding: "base64", content: toBase64(TEXT) })
        : Response.json({ type: "file", sha: "big", encoding: "none", content: "" }),
    );
    expect(await storage.read("attempts/2026-12-18.jsonl")).toEqual({ content: TEXT, sha: "big" });
    expect(calls[1]!.url).toBe("https://api.github.com/repos/owner/data/git/blobs/big");
  });

  it("gives null for a missing file and an empty list for a missing folder", async () => {
    const { storage } = fakeGitHub(() => Response.json({ message: "Not Found" }, { status: 404 }));
    expect(await storage.read("state.json")).toBeNull();
    expect(await storage.list("attempts")).toEqual([]);
  });

  it("writes base64 UTF-8 over the SHA it read, and returns the new SHA", async () => {
    const { storage, calls } = fakeGitHub(() => Response.json({ content: { sha: "new" } }, { status: 200 }));
    expect(await storage.write("state.json", TEXT, "old", "Update state")).toBe("new");
    expect(calls[0]!.method).toBe("PUT");
    expect(calls[0]!.body).toEqual({ message: "Update state", content: toBase64(TEXT), sha: "old" });
  });

  it("creates a file without a SHA", async () => {
    const { storage, calls } = fakeGitHub(() => Response.json({ content: { sha: "first" } }, { status: 201 }));
    expect(await storage.write("state.json", "{}", null, "Create")).toBe("first");
    expect(calls[0]!.body).not.toHaveProperty("sha");
  });

  it("reports a changed file as a WriteConflict", async () => {
    const stale = fakeGitHub(() => Response.json({ message: "does not match" }, { status: 409 }));
    await expect(stale.storage.write("state.json", "{}", "old", "m")).rejects.toBeInstanceOf(WriteConflict);
    const created = fakeGitHub(() => Response.json({ message: '"sha" wasn\'t supplied.' }, { status: 422 }));
    await expect(created.storage.write("state.json", "{}", null, "m")).rejects.toBeInstanceOf(WriteConflict);
  });

  it("fails with the status, never the token, on other errors", async () => {
    const { storage } = fakeGitHub(() => Response.json({ message: "Bad credentials" }, { status: 401 }));
    const error = await storage.read("state.json").catch((e: unknown) => e as Error);
    expect(String(error)).toContain("HTTP 401");
    expect(String(error)).not.toContain("secret-token");
  });

  it("lists only the files of a folder", async () => {
    const { storage } = fakeGitHub(() =>
      Response.json([
        { type: "file", path: "attempts/2026-12-17.jsonl" },
        { type: "dir", path: "attempts/old" },
        { type: "file", path: "attempts/2026-12-18.jsonl" },
      ]),
    );
    expect(await storage.list("attempts")).toEqual(["attempts/2026-12-17.jsonl", "attempts/2026-12-18.jsonl"]);
  });
});
