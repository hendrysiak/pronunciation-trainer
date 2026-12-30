import type { FailedRecording } from "@pronunciation-trainer/core";
import { describe, expect, it } from "vitest";
import { failedRecording, sendFailure, withFailureLog } from "../src/scoring/failure-log";
import { ScoreError, type Scorer } from "../src/scoring/scorer";

const failing = (error: unknown): Scorer => ({
  score: () => Promise.reject(error),
  scoreFreeSpeech: () => Promise.reject(error),
});
const signal = new AbortController().signal;

describe("withFailureLog", () => {
  it("reports why a recording got no score and still throws", async () => {
    const reports: FailedRecording[] = [];
    const times = [1_000, 7_540];
    const error = new ScoreError({ kind: "other-words", heard: "Colonial." });
    const scorer = withFailureLog(failing(error), (f) => reports.push(f), () => times.shift()!);
    await expect(scorer.score("colonel", signal)).rejects.toBe(error);
    expect(reports).toEqual([{ kind: "other-words", referenceText: "colonel", seconds: 6.5, heard: "Colonial." }]);
  });

  it("does not report a cancelled recording", async () => {
    const reports: FailedRecording[] = [];
    const scorer = withFailureLog(failing(new DOMException("Recording cancelled", "AbortError")), (f) => reports.push(f));
    await expect(scorer.score("colonel", signal)).rejects.toThrow("Recording cancelled");
    expect(reports).toEqual([]);
  });
});

describe("failedRecording", () => {
  it("keeps Azure's code and message without the connection's address", () => {
    const failure = { kind: "azure", code: "ConnectionFailure", details: "Unable to contact server wss://x.example/speech?a=b code 1006" } as const;
    expect(failedRecording(failure, "nurse", 2)?.details).toBe("ConnectionFailure: Unable to contact server <address> code 1006");
  });

  it("is null when the server is the one not reached", () => {
    expect(failedRecording({ kind: "unreachable" }, "nurse", 2)).toBeNull();
    expect(failedRecording({ kind: "signed-out" }, "nurse", 2)).toBeNull();
  });
});

describe("sendFailure", () => {
  it("posts the failure to the Worker", () => {
    const calls: { url: string; body: unknown }[] = [];
    const failed: FailedRecording = { kind: "no-speech", referenceText: "nurse", seconds: 5 };
    sendFailure("https://api.example.com", failed, (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return Response.json({ id: "a" }, { status: 201 });
    }) as unknown as typeof fetch);
    expect(calls).toEqual([{ url: "https://api.example.com/attempts/failed", body: failed }]);
  });
});
