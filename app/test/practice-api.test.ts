import { describe, expect, it } from "vitest";
import type { PracticeSubmission } from "@pronunciation-trainer/core";
import { submitPractice } from "../src/practice/api";

const API = "https://api.example.com/";
const session: PracticeSubmission = { sessionId: "session-0001", code: "G3", attempts: [], selfAssessment: null, claudeAgrees: null };
const response = { session: { id: "session-0001", passed: true }, promotion: null, targets: [] };

function fakeFetch(respond: () => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return respond();
  }) as typeof fetch;
  return { fn, calls };
}

describe("submitPractice", () => {
  it("sends the session with POST /practice and the Access cookie", async () => {
    const { fn, calls } = fakeFetch(() => Response.json(response, { status: 201 }));
    expect(await submitPractice(API, session, fn)).toEqual({ kind: "ok", body: response });
    expect(calls[0]).toMatchObject({ url: `${API}practice`, init: { method: "POST", credentials: "include" } });
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual(session);
  });

  it("reports a Target that is no longer active, sign-out, being offline and an unreadable answer", async () => {
    const gone = fakeFetch(() => Response.json({ error: "not_active" }, { status: 409 }));
    expect(await submitPractice(API, session, gone.fn)).toEqual({ kind: "error", status: 409, error: "not_active" });
    expect(await submitPractice(API, session, fakeFetch(() => new Response(null, { status: 401 })).fn)).toEqual({ kind: "signed-out" });
    const offline = (async () => {
      throw new TypeError("offline");
    }) as typeof fetch;
    expect(await submitPractice(API, session, offline)).toEqual({ kind: "unreachable" });
    expect(await submitPractice(API, session, fakeFetch(() => Response.json({})).fn)).toMatchObject({ kind: "error", error: "unreadable" });
  });
});
