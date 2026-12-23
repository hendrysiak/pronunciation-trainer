import { emptySpeaking, type LearnerSpeaking } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { loadSpeaking } from "./api";

export interface SpeakingState {
  status: "loading" | "loaded" | "failed";
  /** Empty until it has loaded. */
  speaking: LearnerSpeaking;
  /** Takes in what an exercise answered with; null leaves it as it is. */
  set: (speaking: LearnerSpeaking | null) => void;
  reload: () => void;
}

const NOTHING = emptySpeaking("");

/** What was done of the speaking exercises, read again each time `shown` turns true. */
export function useSpeaking(apiUrl: string, shown: boolean): SpeakingState {
  const [speaking, setSpeaking] = useState<LearnerSpeaking | null>(null);
  const [status, setStatus] = useState<SpeakingState["status"]>("loading");
  const [load, setLoad] = useState(0);

  useEffect(() => {
    if (!shown) return;
    let live = true;
    setStatus((old) => (old === "failed" ? "loading" : old));
    void loadSpeaking(apiUrl).then((r) => {
      if (!live) return;
      if (r.kind === "ok") setSpeaking(r.body);
      // What was loaded before still tells what comes next.
      setStatus((old) => (r.kind === "ok" ? "loaded" : old === "loaded" ? old : "failed"));
    });
    return () => {
      live = false;
    };
  }, [apiUrl, shown, load]);

  return {
    status,
    speaking: speaking ?? NOTHING,
    set: (next) => {
      if (!next) return;
      setSpeaking(next);
      setStatus("loaded");
    },
    reload: () => setLoad((n) => n + 1),
  };
}
