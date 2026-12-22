import { describe, expect, it } from "vitest";
import { startDiagnosis, updateDiagnosis } from "../src/diagnosis/api";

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
    expect(await startDiagnosis(API, fn)).toEqual({ kind: "ok", body });
    expect(calls[0]).toMatchObject({ url: `${API}/diagnoses`, init: { method: "POST", credentials: "include" } });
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
    expect(await startDiagnosis(API, fakeFetch(() => new Response(null, { status: 403 })).fn)).toEqual({ kind: "signed-out" });
    const offline = (async () => {
      throw new TypeError("offline");
    }) as typeof fetch;
    expect(await startDiagnosis(API, offline)).toEqual({ kind: "unreachable" });
    expect(await startDiagnosis(API, fakeFetch(() => Response.json({})).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
