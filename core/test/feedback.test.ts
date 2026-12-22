import { describe, expect, it } from "vitest";
import {
  InvalidSubmission,
  loadCatalogue,
  parseFeedbackRequest,
  readTip,
  recordingLinks,
  SCHEMA_VERSION,
  soundToFix,
  type Attempt,
  type PhonemeScore,
} from "../src/index";
import catalogueJson from "../../content/error-catalogue.v1.json" with { type: "json" };

const catalogue = loadCatalogue(catalogueJson);
const item = (code: string) => catalogue.items.find((i) => i.code === code)!;

type P = [phoneme: string, accuracy: number, heard?: string];
function attempt(...words: [string, P[]][]): Attempt {
  const phoneme = ([symbol, accuracy, heard]: P): PhonemeScore => ({
    phoneme: symbol,
    accuracy,
    alternatives: heard ? [{ phoneme: heard, score: 90 }, { phoneme: symbol, score: accuracy }] : [],
  });
  const text = words.map(([w]) => w).join(" ");
  return {
    schemaVersion: SCHEMA_VERSION,
    referenceText: text,
    recognizedText: text,
    scores: { pronunciation: 80, accuracy: 80, fluency: 80, completeness: 100, prosody: null },
    words: words.map(([word, phonemes]) => ({ word, accuracy: 80, errorType: "None", phonemes: phonemes.map(phoneme) })),
  };
}

describe("soundToFix", () => {
  it("is the Target's own weakest sound, even when another sound scored lower", () => {
    const a = attempt(["ship", [["ʃ", 20], ["ɪ", 70, "i"], ["p", 95]]], ["sheep", [["ʃ", 95], ["i", 90], ["p", 95]]]);
    expect(soundToFix([a], item("G3"))).toEqual({ word: "ship", phoneme: "ɪ", score: 70, heard: "i" });
  });

  it("falls back to the weakest sound below 60 when the Target's sounds were good", () => {
    const a = attempt(["ship", [["ʃ", 40], ["ɪ", 95], ["p", 55]]]);
    expect(soundToFix([a], item("G3"))).toEqual({ word: "ship", phoneme: "ʃ", score: 40, heard: null });
  });

  it("is null when there is nothing to fix", () => {
    expect(soundToFix([attempt(["ship", [["ʃ", 90], ["ɪ", 85], ["p", 90]]])], item("G3"))).toBeNull();
  });

  it("works without a Target, on any weak sound", () => {
    expect(soundToFix([attempt(["think", [["θ", 30, "s"], ["ɪ", 90]]])], null)).toMatchObject({ word: "think", phoneme: "θ", heard: "s" });
  });
});

describe("recordingLinks", () => {
  it("links the word in PlayPhrase and in YouGlish with a US accent", () => {
    expect(recordingLinks("Think")).toEqual({
      playPhrase: "https://www.playphrase.me/#/search?q=think",
      youGlish: "https://youglish.com/pronounce/think/english/us",
    });
    expect(recordingLinks("it's/?").youGlish).toBe("https://youglish.com/pronounce/it's%2F%3F/english/us");
  });
});

describe("parseFeedbackRequest", () => {
  const sent = { activity: "targeted-practice", audioSeconds: 2, attempt: attempt(["ship", [["ɪ", 50]]]) };

  it("reads one recording, with or without a catalogue item", () => {
    expect(parseFeedbackRequest({ scope: "recording", code: "G3", attempts: [sent] }, catalogue)).toMatchObject({ scope: "recording", code: "G3" });
    expect(parseFeedbackRequest({ scope: "recording", code: null, attempts: [sent] }, catalogue).code).toBeNull();
  });

  it("refuses unknown fields, items and scopes, and a session without its Target", () => {
    for (const bad of [
      { scope: "recording", code: "G3", attempts: [sent], audio: "x" },
      { scope: "recording", code: "G99", attempts: [sent] },
      { scope: "week", code: "G3", attempts: [sent] },
      { scope: "session", code: null, attempts: [sent] },
      { scope: "recording", code: "G3", attempts: [] },
      { scope: "recording", code: "G3", attempts: [sent, sent] },
    ]) {
      expect(() => parseFeedbackRequest(bad, catalogue)).toThrow(InvalidSubmission);
    }
  });
});

describe("readTip", () => {
  it("reads the tip, and the verdict only for a session", () => {
    expect(readTip({ tip: " Rozciągnij usta. " }, "recording")).toEqual({ tip: "Rozciągnij usta.", wentWell: null });
    expect(readTip({ tip: "Dobrze.", wentWell: true }, "session")).toEqual({ tip: "Dobrze.", wentWell: true });
  });

  it("is null for an answer that cannot be shown", () => {
    expect(readTip({ tip: "" }, "recording")).toBeNull();
    expect(readTip({ tip: "x".repeat(2000) }, "recording")).toBeNull();
    expect(readTip({ tip: "Dobrze." }, "session")).toBeNull();
    expect(readTip("Dobrze.", "recording")).toBeNull();
  });
});
