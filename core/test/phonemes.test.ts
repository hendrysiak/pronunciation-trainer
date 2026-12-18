import { describe, expect, it } from "vitest";
import { AZURE_EN_US_PHONEMES, parseIpa, parsePronunciation } from "../src/index";

describe("AZURE_EN_US_PHONEMES", () => {
  it("is the 41-phoneme en-US set Azure reports (ʌ/ə and ɝ/ɚ apart), with ɹ and ASCII g", () => {
    expect(AZURE_EN_US_PHONEMES).toHaveLength(41);
    expect(AZURE_EN_US_PHONEMES).toContain("ɹ");
    expect(AZURE_EN_US_PHONEMES).toContain("g");
    expect(AZURE_EN_US_PHONEMES).not.toContain("r");
    expect(AZURE_EN_US_PHONEMES).not.toContain("ɾ");
  });
});

describe("parseIpa", () => {
  it("splits a transcription into phonemes and puts the stress on the next vowel", () => {
    expect(parseIpa("dɪˈvɛləp")).toEqual([
      { phoneme: "d", stress: null },
      { phoneme: "ɪ", stress: 0 },
      { phoneme: "v", stress: null },
      { phoneme: "ɛ", stress: 1 },
      { phoneme: "l", stress: null },
      { phoneme: "ə", stress: 0 },
      { phoneme: "p", stress: null },
    ]);
  });

  it("reads diphthongs and affricates as one phoneme", () => {
    expect(parseIpa("ˈtʃeɪndʒ").map((p) => p.phoneme)).toEqual(["tʃ", "eɪ", "n", "dʒ"]);
  });

  it("treats the only vowel of an unmarked word as stressed", () => {
    expect(parseIpa("pɪn")[1]).toEqual({ phoneme: "ɪ", stress: 1 });
  });

  it("reads secondary stress", () => {
    expect(parseIpa("ˈbækˌɛnd")[3]).toEqual({ phoneme: "ɛ", stress: 2 });
  });

  it("refuses a symbol outside Azure's en-US set, naming it", () => {
    expect(() => parseIpa("pɛr")).toThrow(/"r"/);
    expect(() => parseIpa("ˈdeɪɾə")).toThrow(/"ɾ"/);
    expect(() => parseIpa("ʃiːp")).toThrow(/"ː"/);
  });

  it("refuses a stress mark that no vowel follows", () => {
    expect(() => parseIpa("pɪnˈ")).toThrow(/stress/);
  });
});

describe("parsePronunciation", () => {
  it("reads the lexicon notation: space-separated phonemes, stress prefixed to vowels", () => {
    expect(parsePronunciation("d ɪ v ˈɛ l ə p")).toEqual(parseIpa("dɪˈvɛləp"));
  });

  it("keeps an unmarked vowel unstressed, even as the only vowel of a weak form", () => {
    expect(parsePronunciation("ð ə")[1]).toEqual({ phoneme: "ə", stress: 0 });
  });

  it("refuses a stress mark on a consonant", () => {
    expect(() => parsePronunciation("ˈd ɪ")).toThrow(/stress/);
  });

  it("refuses an unknown phoneme", () => {
    expect(() => parsePronunciation("p ɛ r")).toThrow(/"r"/);
  });
});
