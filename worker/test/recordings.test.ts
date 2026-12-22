import { describe, expect, it } from "vitest";
import { createGitHubRecordings } from "../src/recordings";

const WAV = new Uint8Array([82, 73, 70, 70, 255]);
const WAV_BASE64 = "UklGRv8=";

/** Answers `METHOD path` from a table (the last answer repeats) and records the calls. */
function fakeGitHub(answers: Record<string, [number, unknown][]>) {
  const calls: { route: string; body: Record<string, unknown> | null }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const route = `${init?.method ?? "GET"} ${String(url).replace("https://api.github.com/repos/owner/data/", "")}`;
    calls.push({ route, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
    const list = answers[route];
    if (!list) throw new Error(`Unexpected call: ${route}`);
    const [status, body] = list.length > 1 ? list.shift()! : list[0]!;
    return status === 204 ? new Response(null, { status }) : Response.json(body, { status });
  }) as typeof fetch;
  return { recordings: createGitHubRecordings({ token: "t", repo: "owner/data", fetchFn }), calls };
}

const NO_BRANCH: [number, unknown] = [404, { message: "Branch recordings/d1 not found" }];

describe("GitHub recordings", () => {
  it("starts a diagnosis's branch with a commit that has no parents", async () => {
    const { recordings, calls } = fakeGitHub({
      "PUT contents/fresh-1.wav": [NO_BRANCH],
      "POST git/blobs": [[201, { sha: "b" }]],
      "POST git/trees": [[201, { sha: "t" }]],
      "POST git/commits": [[201, { sha: "c" }]],
      "POST git/refs": [[201, {}]],
    });
    await recordings.save("d1", "fresh-1", WAV);
    const body = (route: string) => calls.find((c) => c.route === route)!.body;
    expect(body("POST git/blobs")).toEqual({ content: WAV_BASE64, encoding: "base64" });
    expect(body("POST git/trees")).toEqual({ tree: [{ path: "fresh-1.wav", mode: "100644", type: "blob", sha: "b" }] });
    expect(body("POST git/commits")).toMatchObject({ tree: "t", parents: [] });
    expect(body("POST git/refs")).toEqual({ ref: "refs/heads/recordings/d1", sha: "c" });
  });

  it("adds later chunks to that branch, once more after a conflict", async () => {
    const { recordings, calls } = fakeGitHub({ "PUT contents/fresh-2.wav": [[409, {}], [201, {}]] });
    await recordings.save("d1", "fresh-2", WAV);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body).toMatchObject({ content: WAV_BASE64, branch: "recordings/d1" });
  });

  it("leaves a recording kept before, and reports other failures", async () => {
    await fakeGitHub({ "PUT contents/fresh-1.wav": [[422, { message: '"sha" wasn\'t supplied.' }]] }).recordings.save("d1", "fresh-1", WAV);
    const down = fakeGitHub({ "PUT contents/fresh-1.wav": [[502, {}]] });
    await expect(down.recordings.save("d1", "fresh-1", WAV)).rejects.toThrow("HTTP 502");
  });

  it("lists and deletes by branch; deleting one that is gone is fine", async () => {
    const { recordings, calls } = fakeGitHub({
      "GET git/matching-refs/heads/recordings/": [[200, [{ ref: "refs/heads/recordings/d1" }, { ref: "refs/heads/recordings/d2" }]]],
      "DELETE git/refs/heads/recordings/d1": [[204, null]],
      "DELETE git/refs/heads/recordings/d2": [[422, { message: "Reference does not exist" }]],
    });
    expect(await recordings.list()).toEqual(["d1", "d2"]);
    await recordings.remove("d1");
    await recordings.remove("d2");
    expect(calls).toHaveLength(3);
  });
});
