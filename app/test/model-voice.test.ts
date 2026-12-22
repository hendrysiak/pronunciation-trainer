import { describe, expect, it, vi } from "vitest";
import { BROWSER_SLOW_RATE, createModelVoice, SLOW_RATE } from "../src/practice/model-voice";

function deps(azureWorks = true) {
  return {
    synthesize: vi.fn(async (text: string) => {
      if (!azureWorks) throw new Error("azure_unavailable");
      return `mp3:${text}`;
    }),
    playAudio: vi.fn(async () => {}),
    speak: vi.fn(async () => {}),
  };
}

describe("createModelVoice", () => {
  it("plays Azure's audio at normal and slow speed, synthesising each text once", async () => {
    const d = deps();
    const voice = createModelVoice(d);
    await voice.play("ship", false);
    await voice.play("ship", true);
    expect(d.synthesize).toHaveBeenCalledTimes(1);
    expect(d.playAudio.mock.calls).toEqual([
      ["mp3:ship", 1],
      ["mp3:ship", SLOW_RATE],
    ]);
    expect(d.speak).not.toHaveBeenCalled();
  });

  it("falls back to the browser voice when Azure fails, and stays with it", async () => {
    const d = deps(false);
    const voice = createModelVoice(d);
    await voice.play("sheep", true);
    await voice.play("ship", false);
    expect(d.speak.mock.calls).toEqual([
      ["sheep", BROWSER_SLOW_RATE],
      ["ship", 1],
    ]);
    expect(d.synthesize).toHaveBeenCalledTimes(1);
  });

  it("falls back when the audio cannot be played", async () => {
    const d = deps();
    d.playAudio.mockRejectedValueOnce(new Error("NotAllowedError"));
    await createModelVoice(d).play("ship", false);
    expect(d.speak).toHaveBeenCalledWith("ship", 1);
  });
});
