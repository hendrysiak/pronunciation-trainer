import { describe, expect, it } from "vitest";
import { parseRecord, type Attempt, type StateResponse } from "@pronunciation-trainer/core";
import { handle, type Deps } from "../src/app";
import { attemptsPath, createDataStore } from "../src/data-store";
import { dailyLimit, DEFAULT_DAILY_LIMIT } from "../src/limits";
import { LlmError } from "../src/llm";
import { asOwner, baseDeps, catalogue, config, content, fakeLlm, get, MemoryStorage, postJson } from "./helpers";

const NOW = new Date("2026-12-22T09:00:00.000Z");
const scenario = content.scenarios.scenarios[0]!;
const history = [
  { speaker: "partner", text: scenario.opening },
  { speaker: "learner", text: "I think I fixed the login bug." },
];

function setup(answers: unknown[] = [{ line: "Nice! What was wrong with it?" }]) {
  const storage = new MemoryStorage();
  const llm = fakeLlm(answers);
  const deps: Deps = {
    ...baseDeps,
    llm,
    data: createDataStore(storage, config.learnerId, { catalogue, sleep: async () => {}, now: () => NOW }),
    now: () => NOW,
  };
  return { storage, llm, deps };
}

describe("POST /conversation/turn", () => {
  it("answers with the partner's next line, in the scenario and after the history", async () => {
    const { llm, deps } = setup();
    const res = await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history }), deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ line: "Nice! What was wrong with it?", ended: false });
    const [request] = llm.requests;
    expect(request).toMatchObject({ model: "claude-haiku-5-5", system: content.partnerPrompt.system });
    expect(request!.prompt).toContain(scenario.partner);
    expect(request!.prompt).toContain(`You: ${scenario.opening}\nLearner: I think I fixed the login bug.`);
  });

  it("is 400 for a bad turn, 502 when Claude fails or answers badly, 503 without the key", async () => {
    const { llm, deps } = setup();
    expect((await handle(postJson("/conversation/turn", { scenarioId: "nope", history }), deps)).status).toBe(400);
    expect(llm.requests).toHaveLength(0);
    const body = { scenarioId: scenario.id, history };
    for (const bad of [new LlmError("unavailable", "529"), { line: "" }]) {
      const res = await handle(postJson("/conversation/turn", body), setup([bad]).deps);
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: "llm_unavailable" });
    }
    expect((await handle(postJson("/conversation/turn", body), baseDeps)).status).toBe(503);
  });

  it("tells the partner about each kind of opening, and not to say a phrase first", async () => {
    const { llm, deps } = setup();
    const ask = async (more: object) => {
      expect((await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history, ...more }), deps)).status).toBe(200);
      return llm.requests.at(-1)!.prompt;
    };
    const { phrases, grammar } = content.partnerPrompt;
    const phrase = content.phraseSets.sets[0]!.items[0]!;
    const point = content.grammar.items[0]!;
    const both = await ask({ phrases: [phrase.code], grammar: point.code });
    for (const text of [phrases[0]!, grammar[0]!, `- ${phrase.phrase} (`, phrase.plainer, point.title, point.opportunity]) expect(both).toContain(text);
    expect(phrases[0]).toContain("do not use any of them in your own line until the learner has said it");
    const onlyGrammar = await ask({ grammar: point.code });
    expect(onlyGrammar).not.toContain(phrases[0]);
    expect(await ask({ phrases: [phrase.code] })).not.toContain(grammar[0]);
  });

  it("gives the partner the behaviour of a Challenging Dialogue; without one nothing changes", async () => {
    const { llm, deps } = setup();
    const ask = async (more: object) => {
      expect((await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history, ...more }), deps)).status).toBe(200);
      return llm.requests.at(-1)!.prompt;
    };
    const { behaviours, interrupted, instructions } = content.partnerPrompt;
    const plain = await ask({});
    for (const { id } of content.behaviours.behaviours) {
      expect(behaviours[id].length).toBeGreaterThan(0);
      const prompt = await ask({ behaviour: id });
      for (const line of [...instructions, ...behaviours[id]]) expect(prompt).toContain(line);
      for (const line of [...behaviours[id], ...interrupted]) expect(plain).not.toContain(line);
      expect(prompt).not.toContain(interrupted[0]);
    }
    expect(await ask({ behaviour: "cuts-in", interrupted: true })).toContain(interrupted[0]);
  });

  it("puts together a sentence that a pause cut up", async () => {
    const { repunctuate } = content.partnerPrompt;
    const cutUp = [history[0], { speaker: "learner", text: "I was on a. Trip with my friend." }];
    const { llm, deps } = setup([{ said: "I was on a trip with my friend.", told: [], open: [], line: "Where to?", ended: false }]);
    const res = await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history: cutUp }), deps);
    expect(await res.json()).toEqual({ line: "Where to?", said: "I was on a trip with my friend.", ended: false });
    expect(llm.requests[0]!.prompt).toContain(repunctuate[0]);
    await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history }), deps);
    expect(llm.requests[1]!.prompt).not.toContain(repunctuate[0]);
  });

  it("lets the partner end the conversation, except in an audit task", async () => {
    const { ending, keepGoing } = content.partnerPrompt;
    const { llm, deps } = setup([{ line: "Great, see you Saturday!", ended: true }]);
    const res = await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history }), deps);
    expect(await res.json()).toEqual({ line: "Great, see you Saturday!", ended: true });
    expect(llm.requests[0]!.prompt).toContain(ending[0]);
    await handle(postJson("/conversation/turn", { scenarioId: scenario.id, history, keepGoing: true }), deps);
    expect(llm.requests[1]!.prompt).toContain(keepGoing[0]);
    expect(llm.requests[1]!.prompt).not.toContain(ending[0]);
  });

  it("has its own daily limit", () => {
    expect(dailyLimit("POST /conversation/turn")).toBeLessThan(DEFAULT_DAILY_LIMIT);
  });
});

describe("the Learner's utterances", () => {
  const attempt: Attempt = {
    schemaVersion: 1,
    referenceText: "I think so.",
    recognizedText: "I think so.",
    scores: { pronunciation: 70, accuracy: 70, fluency: 90, completeness: null, prosody: 70 },
    words: [
      {
        word: "think",
        accuracy: 60,
        errorType: "None",
        phonemes: [
          { phoneme: "θ", accuracy: 20, alternatives: [{ phoneme: "s", score: 90 }] },
          { phoneme: "ɪ", accuracy: 95, alternatives: [] },
          { phoneme: "ŋ", accuracy: 95, alternatives: [] },
          { phoneme: "k", accuracy: 95, alternatives: [] },
        ],
      },
    ],
  };
  const utterance = (batchId: string) => postJson("/attempts", { batchId, attempts: [{ activity: "free-practice", audioSeconds: 4, attempt }] });

  it("are stored once each as Free Practice, also when sent again, and feed the Error Profile", async () => {
    const { storage, deps } = setup();
    expect((await handle(utterance("talk-0001-1"), deps)).status).toBe(201);
    const again = await handle(utterance("talk-0001-1"), deps);
    expect(again.status).toBe(201);
    expect(await again.json()).toMatchObject({ ids: ["talk-0001-1-0"], azureUsage: { seconds: 4 } });
    await handle(utterance("talk-0001-2"), deps);

    const records = storage.files.get(attemptsPath("2026-12-22"))!.content.trim().split("\n").map((l) => parseRecord(JSON.parse(l)));
    expect(records.map((r) => [r.id, r.activity])).toEqual([["talk-0001-1-0", "free-practice"], ["talk-0001-2-0", "free-practice"]]);
    const state = (await (await handle(get("/state", asOwner()), deps)).json()) as StateResponse;
    expect(state.errorProfile.hard.find((e) => e.code === "G11")).toMatchObject({ errors: 2, opportunities: 2 });
  });
});
