import { describe, expect, it } from "vitest";
import { checkFreshChunk, startDiagnosis, updateDiagnosis } from "../src/diagnosis/api";

const API = "https://api.example.com";
const body = { diagnosis: { id: "d1" }, passage: { version: 1, title: "T", chunks: ["A."] } };

function fakeFetch(respond: () => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

describe("diagnosis API", () => {
  it("starts or resumes with POST /diagnoses, sending the Access cookie", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(body, { status: 201 }));
    expect(await startDiagnosis(API, false, fn)).toEqual({ kind: "ok", body });
    expect(calls[0]).toMatchObject({ url: `${API}/diagnoses`, init: { method: "POST", credentials: "include" } });
  });

  it("asks for the whole Word List for a Skills Audit", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(body, { status: 201 }));
    await startDiagnosis(API, true, fn);
    expect(calls[0]!.url).toBe(`${API}/diagnoses?words=all`);
  });

  it("sends a part with PATCH /diagnoses/:id", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(body));
    await updateDiagnosis(API, "d1", { answers: { repeatRequests: "often", confidence: 2 } }, fn);
    expect(calls[0]!.url).toBe(`${API}/diagnoses/d1`);
    expect(calls[0]!.init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ answers: { repeatRequests: "often", confidence: 2 } });
  });

  it("reports conflicts, sign-out and being offline", async () => {
    const conflict = fakeFetch(() => Response.json({ error: "already_done" }, { status: 409 }));
    expect(await updateDiagnosis(API, "d1", { complete: true }, conflict.fn)).toEqual({ kind: "error", status: 409, error: "already_done" });
    expect(await startDiagnosis(API, false, fakeFetch(() => new Response(null, { status: 403 })).fn)).toEqual({ kind: "signed-out" });
    const offline = (async () => {
      throw new TypeError("offline");
    }) as typeof fetch;
    expect(await startDiagnosis(API, false, offline)).toEqual({ kind: "unreachable" });
    expect(await startDiagnosis(API, false, fakeFetch(() => Response.json({})).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});

describe("checkFreshChunk", () => {
  const wav = new Blob(["RIFF"], { type: "audio/wav" });

  it("sends the recording as WAV with its diagnosis and chunk", async () => {
    const { fn, calls } = fakeFetch(() => Response.json({}, { status: 201 }));
    expect(await checkFreshChunk(API, "d1", 2, wav, { fetchFn: fn })).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: `${API}/whisper?diagnosis=d1&chunk=2`,
      init: { method: "POST", credentials: "include", headers: { "Content-Type": "audio/wav" }, body: wav },
    });
  });

  it("tries once more after an outage, but not after a refusal", async () => {
    const answers = [502, 201];
    const flaky = fakeFetch(() => Response.json({}, { status: answers.shift()! }));
    expect(await checkFreshChunk(API, "d1", 0, wav, { fetchFn: flaky.fn, retryMs: 0 })).toBe(true);
    const down = fakeFetch(() => Response.json({}, { status: 502 }));
    expect(await checkFreshChunk(API, "d1", 0, wav, { fetchFn: down.fn, retryMs: 0 })).toBe(false);
    expect(down.calls).toHaveLength(2);
    const limited = fakeFetch(() => Response.json({}, { status: 429 }));
    expect(await checkFreshChunk(API, "d1", 0, wav, { fetchFn: limited.fn, retryMs: 0 })).toBe(false);
    expect(limited.calls).toHaveLength(1);
  });
});
