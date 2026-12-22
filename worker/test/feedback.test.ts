import { describe, expect, it } from "vitest";
import type { Attempt, FeedbackResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { createDataStore, feedbackPath } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { baseDeps, catalogue, config, content, fakeLlm, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");
const TIP = "Rozciągnij wargi jak do polskiego „i” i przytrzymaj dźwięk dłużej.";

const ship: Attempt = {
  schemaVersion: 1,
  referenceText: "ship sheep",
  recognizedText: "ship ship",
  scores: { pronunciation: 70, accuracy: 70, fluency: 90, completeness: 100, prosody: null },
  words: [
    {
      word: "sheep",
      accuracy: 55,
      errorType: "None",
      phonemes: [
        { phoneme: "ʃ", accuracy: 95, alternatives: [] },
        { phoneme: "i", accuracy: 40, alternatives: [{ phoneme: "ɪ", score: 90 }] },
        { phoneme: "p", accuracy: 95, alternatives: [] },
      ],
    },
  ],
};
const recording = { activity: "targeted-practice", audioSeconds: 3, attempt: ship };

function setup(answers: unknown[]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    now: () => NOW,
    newId: () => "tip-1",
  };
  return { storage, llm, deps };
}

describe("POST /feedback", () => {
  it("returns a Polish tip for one recording and stores it with the prompt version", async () => {
    const { storage, llm, deps } = setup([{ tip: TIP }]);
    const res = await handle(postJson("/feedback", { scope: "recording", code: "G3", attempts: [recording] }), deps);
    expect(res.status).toBe(201);
    const { feedback } = (await res.json()) as FeedbackResponse;
    expect(feedback).toEqual({
      id: "tip-1",
      learnerId: "learner-1",
      schemaVersion: 1,
      createdAt: NOW.toISOString(),
      promptVersion: content.tipPrompt.version,
      model: "claude-haiku-5-5",
      scope: "recording",
      code: "G3",
      sound: { word: "sheep", phoneme: "i", score: 40, heard: "ɪ" },
      tip: TIP,
      wentWell: null,
    });
    expect(storage.files.get(feedbackPath("2026-12-22"))!.content).toBe(`${JSON.stringify(feedback)}\n`);
    // Haiku is told the sound to fix and what was heard instead.
    expect(llm.requests[0]!.system).toBe(content.tipPrompt.system);
    expect(llm.requests[0]!.prompt).toContain("/i/ w słowie „sheep”; program usłyszał raczej /ɪ/");
  });

  it("gives a verdict on a whole session", async () => {
    const { deps } = setup([{ tip: "Dobra sesja.", wentWell: true }]);
    const res = await handle(postJson("/feedback", { scope: "session", code: "G1", attempts: [recording, recording] }), deps);
    expect(((await res.json()) as FeedbackResponse).feedback).toMatchObject({ scope: "session", code: "G1", wentWell: true });
  });

  it("still gives the tip when it cannot be stored", async () => {
    const { storage, deps } = setup([{ tip: TIP }]);
    storage.beforeWrite = () => {
      throw new Error("GitHub is down");
    };
    const res = await handle(postJson("/feedback", { scope: "recording", code: null, attempts: [recording] }), deps);
    expect(res.status).toBe(201);
    expect(((await res.json()) as FeedbackResponse).feedback.tip).toBe(TIP);
  });

  it("is 400 for a bad request, 502 when Claude fails or answers badly, 503 without the key", async () => {
    const body = { scope: "recording", code: "G3", attempts: [recording] };
    const { llm, deps } = setup([{ tip: "" }]);
    expect((await handle(postJson("/feedback", { ...body, code: "G99" }), deps)).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    expect((await handle(postJson("/feedback", body), deps)).status).toBe(502);
    const down = await handle(postJson("/feedback", body), setup([new LlmError("unavailable", "529")]).deps);
    expect(down.status).toBe(502);
    expect(await down.json()).toEqual({ error: "llm_unavailable" });
    expect((await handle(postJson("/feedback", body), baseDeps)).status).toBe(503);
  });

  it("has its own daily limit", async () => {
    expect(dailyLimit("POST /feedback")).toBeLessThan(DEFAULT_DAILY_LIMIT);
    const { llm, deps } = setup([{ tip: TIP }]);
    const asked: string[] = [];
    const limiter = { take: async (endpoint: string) => (asked.push(endpoint), { allowed: false, used: 150, limit: 150 }) };
    const res = await handle(postJson("/feedback", { scope: "recording", code: "G3", attempts: [recording] }), { ...deps, limiter });
    expect(res.status).toBe(429);
    expect(asked).toEqual(["POST /feedback"]);
    expect(llm.requests).toHaveLength(0);
  });

  it("needs the owner's sign-in", async () => {
    const { deps } = setup([{ tip: TIP }]);
    const req = postJson("/feedback", {});
    req.headers.delete("Cf-Access-Jwt-Assertion");
    expect((await handle(req, deps)).status).toBe(403);
  });
});
