import { describe, expect, it } from "vitest";
import { saveKeepRecordings } from "../src/settings";

const API = "https://api.example.com";

describe("saveKeepRecordings", () => {
  it("sends the choice and reports what the server stored", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return Response.json({ settings: { thresholds: {}, keepRecordings: false } });
    }) as typeof fetch;
    expect(await saveKeepRecordings(API, false, fetchFn)).toEqual({ kind: "saved", settings: { thresholds: {}, keepRecordings: false } });
    expect(calls[0]).toMatchObject({ url: `${API}/settings`, init: { method: "PATCH", credentials: "include", body: '{"keepRecordings":false}' } });
  });

  it("never reports an opt-out the server did not confirm", async () => {
    const answer = (res: Response) => (async () => res) as unknown as typeof fetch;
    expect(await saveKeepRecordings(API, false, answer(Response.json({ error: "storage_unavailable" }, { status: 502 })))).toEqual({ kind: "error", status: 502 });
    expect(await saveKeepRecordings(API, false, answer(Response.json({})))).toEqual({ kind: "error", status: 200 });
    expect(await saveKeepRecordings(API, false, answer(new Response(null, { status: 403 })))).toEqual({ kind: "signed-out" });
  });
});
