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
    stop: vi.fn(),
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

  it("reads one text with the browser voice when only its playback fails, and keeps Azure", async () => {
    const d = deps();
    const voice = createModelVoice(d);
    d.playAudio.mockRejectedValueOnce(new DOMException("blocked", "NotSupportedError"));
    await voice.play("ship", false);
    await voice.play("sheep", false);
    expect(d.speak.mock.calls).toEqual([["ship", 1]]);
    expect(d.playAudio).toHaveBeenLastCalledWith("mp3:sheep", 1);
  });

  it("does not start a text that was stopped, or replaced by another one, while Azure was making it", async () => {
    const d = deps();
    const voice = createModelVoice(d);
    const stopped = voice.play("What did you do yesterday?", false);
    voice.stop();
    await stopped;
    expect(d.stop).toHaveBeenCalled();
    expect(d.playAudio).not.toHaveBeenCalled();

    await Promise.all([voice.play("ship", false), voice.play("sheep", false)]);
    expect(d.playAudio.mock.calls).toEqual([["mp3:sheep", 1]]);
    expect(d.speak).not.toHaveBeenCalled();
  });

  it("stays silent when stopped while Azure was failing", async () => {
    const d = deps(false);
    const voice = createModelVoice(d);
    const stopped = voice.play("ship", false);
    voice.stop();
    await stopped;
    expect(d.speak).not.toHaveBeenCalled();
  });

  it("does nothing more when another Listen interrupted the playback", async () => {
    const d = deps();
    d.playAudio.mockRejectedValueOnce(new DOMException("interrupted", "AbortError"));
    await createModelVoice(d).play("ship", false);
    expect(d.speak).not.toHaveBeenCalled();
  });
});
