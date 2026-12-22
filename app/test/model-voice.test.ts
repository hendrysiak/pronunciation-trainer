import { describe, expect, it, vi } from "vitest";
import { BROWSER_SLOW_RATE, createModelVoice, playThrough, SLOW_RATE, type ModelVoice } from "../src/practice/model-voice";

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

describe("stop", () => {
  it("also silences a text that is still being synthesised", async () => {
    const d = deps();
    const voice = createModelVoice(d);
    const played = voice.play("ship", false);
    voice.stop();
    await played;
    expect(d.stop).toHaveBeenCalled();
    expect(d.playAudio).not.toHaveBeenCalled();
    expect(d.speak).not.toHaveBeenCalled();
  });
});

describe("playThrough", () => {
  const stop = vi.fn();
  const voice = (play: ModelVoice["play"]): ModelVoice => ({ play, stop });
  const live = new AbortController().signal;

  it("waits until the model has finished", async () => {
    let end = () => {};
    let over = false;
    const played = playThrough(voice(async (_text, _slow, onEnd) => void (end = onEnd!)), "ship", live).then(() => (over = true));
    await Promise.resolve();
    expect(over).toBe(false);
    end();
    await played;
    expect(over).toBe(true);
  });

  it("goes on when there is no voice, or one that never says it has finished", async () => {
    await playThrough(voice(() => Promise.reject(new Error("no browser voice"))), "ship", live);
    await playThrough(voice(async () => {}), "ship", live, 5);
  });

  it("silences the voice and stops waiting when the recording is cancelled", async () => {
    const controller = new AbortController();
    const played = playThrough(voice(async () => {}), "ship", controller.signal);
    controller.abort();
    await expect(played).rejects.toMatchObject({ name: "AbortError" });
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
