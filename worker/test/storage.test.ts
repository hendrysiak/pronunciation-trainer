import { describe, expect, it } from "vitest";
import { bytesToBase64, createGitHubStorage, fromBase64, toBase64, WriteConflict } from "../src/storage";
import { untar } from "../src/tar";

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

  it("opens a file as raw bytes, without reading it as text", async () => {
    const { storage, calls } = fakeGitHub(() => new Response(TEXT));
    expect(await new Response(await storage.open("books/a/book.json")).text()).toBe(TEXT);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.get("Accept")).toBe("application/vnd.github.raw+json");
    const missing = fakeGitHub(() => Response.json({ message: "Not Found" }, { status: 404 }));
    expect(await missing.storage.open("books/a/book.json")).toBeNull();
  });

  it("writes bytes as they are", async () => {
    const { storage, calls } = fakeGitHub(() => Response.json({ content: { sha: "new" } }));
    await storage.write("books/a/book.json", new TextEncoder().encode(TEXT), null, "Import");
    expect(fromBase64(calls[0]!.body!.content as string)).toBe(TEXT);
  });

  it("gives null for a missing file", async () => {
    const { storage } = fakeGitHub(() => Response.json({ message: "Not Found" }, { status: 404 }));
    expect(await storage.read("state.json")).toBeNull();
  });

  it("reads no files from an empty repo", async () => {
    const { storage } = fakeGitHub(({ url }) =>
      url.endsWith("/contents/")
        ? Response.json({ message: "This repository is empty." }, { status: 404 })
        : Response.json({ message: "Not Found" }, { status: 404 }),
    );
    expect(await storage.readFolder("attempts")).toEqual([]);
  });

  it("fails, rather than reading nothing, when the archive is missing for another reason", async () => {
    const { storage } = fakeGitHub(() => Response.json({ message: "Not Found" }, { status: 404 }));
    await expect(storage.readFolder("attempts")).rejects.toThrow("HTTP 404");
  });

  it("lists a folder's files from its Git tree", async () => {
    const { storage, calls } = fakeGitHub(() =>
      Response.json({ truncated: false, tree: [{ path: "2026-12-17.jsonl", type: "blob" }, { path: "old", type: "tree" }] }),
    );
    expect(await storage.list("passages/fresh")).toEqual(["2026-12-17.jsonl"]);
    expect(calls.map((c) => c.url)).toEqual(["https://api.github.com/repos/owner/data/git/trees/HEAD:passages/fresh"]);
  });

  it("lists nothing for a missing folder or an empty repo, but fails when the repo cannot be read", async () => {
    const missing = (root: () => Response, status = 404) =>
      fakeGitHub(({ url }) => (url.endsWith("/contents/") ? root() : Response.json({ message: "Not Found" }, { status }))).storage.list("attempts");
    expect(await missing(() => Response.json([]))).toEqual([]);
    expect(await missing(() => Response.json({ message: "This repository is empty." }, { status: 404 }), 409)).toEqual([]);
    await expect(missing(() => Response.json({ message: "Not Found" }, { status: 404 }))).rejects.toThrow("HTTP 404");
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

  it("reads every file of a folder from one archive of the repo", async () => {
    const archive = await gzip(
      tar([
        { path: "owner-data-abc1234/README.md", content: "# data" },
        { path: "owner-data-abc1234/attempts/2026-12-17.jsonl", content: TEXT },
        { path: "owner-data-abc1234/attempts/2026-12-18.jsonl", content: "{}\n" },
        { path: "owner-data-abc1234/state.json", content: "{}" },
      ]),
    );
    const { storage, calls } = fakeGitHub(() => new Response(archive));
    expect(await storage.readFolder("attempts")).toEqual([
      { path: "attempts/2026-12-17.jsonl", content: TEXT },
      { path: "attempts/2026-12-18.jsonl", content: "{}\n" },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://api.github.com/repos/owner/data/tarball");
  });
});

describe("untar", () => {
  it("reads regular files, long paths from pax headers, and skips folders", () => {
    const long = `owner-data-abc1234/${"x".repeat(120)}.jsonl`;
    const entries = untar(
      tar([
        { path: "owner-data-abc1234/", content: "", type: "5" },
        { path: "pax", content: paxRecord("path", long), type: "x" },
        { path: "owner-data-abc1234/cut-name", content: "long" },
        { path: "owner-data-abc1234/a.txt", content: "a" },
      ]),
    );
    expect(entries.map((e) => [e.path, new TextDecoder().decode(e.data)])).toEqual([
      [long, "long"],
      ["owner-data-abc1234/a.txt", "a"],
    ]);
  });
});

/** "<length> key=value\n", where the length counts the whole record, itself included. */
function paxRecord(key: string, value: string): string {
  const rest = ` ${key}=${value}\n`.length;
  let length = rest + 1;
  while (String(length).length + rest !== length) length++;
  return `${length}${` ${key}=${value}\n`}`;
}

describe("base64", () => {
  it("encodes every byte value, also across the chunks it works in", () => {
    const bytes = Uint8Array.from({ length: 0x8000 * 2 + 5 }, (_, i) => i % 256);
    const decoded = atob(bytesToBase64(bytes));
    expect(decoded.length).toBe(bytes.length);
    expect(bytes.every((b, i) => decoded.charCodeAt(i) === b)).toBe(true);
  });

  it("reads back a long text with letters outside Latin-1", () => {
    const text = "zażółć /θɪŋk/ 🙂\n".repeat(5000);
    expect(fromBase64(toBase64(text))).toBe(text);
  });
});

/** A tar archive good enough for the reader (no checksums). */
function tar(entries: { path: string; content: string; type?: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const blocks: Uint8Array[] = [];
  for (const { path, content, type = "0" } of entries) {
    const data = encoder.encode(content);
    const header = new Uint8Array(512);
    header.set(encoder.encode(path.slice(0, 100)), 0);
    header.set(encoder.encode(data.length.toString(8).padStart(11, "0")), 124);
    header[156] = type.charCodeAt(0);
    blocks.push(header);
    const body = new Uint8Array(Math.ceil(data.length / 512) * 512);
    body.set(data);
    blocks.push(body);
  }
  blocks.push(new Uint8Array(1024));
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const block of blocks) {
    out.set(block, offset);
    offset += block.length;
  }
  return out;
}

async function gzip(bytes: Uint8Array): Promise<ArrayBuffer> {
  return new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
}
