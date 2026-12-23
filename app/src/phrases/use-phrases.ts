import { emptyPhrases, listedPhrases, phraseStats, trustedPhraseSets, type LearnerPhrases, type ListedPhrase, type PhraseStats } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import phraseSetsJson from "../../../content/phrase-sets.v1.json";
import { loadPhrases } from "./api";

/** Validated by the content tests. */
const phraseSets = trustedPhraseSets(phraseSetsJson);

export interface PhrasesState {
  status: "loading" | "loaded" | "failed";
  /** The items of every set taken. */
  listed: ListedPhrase[];
  stats: PhraseStats;
  /** Takes in what a change or a review answered with. */
  set: (phrases: LearnerPhrases) => void;
  reload: () => void;
}

/** The Learner's Phrase Sets, read again each time `shown` turns true. */
export function usePhrases(apiUrl: string, shown: boolean): PhrasesState {
  const [learner, setLearner] = useState<LearnerPhrases | null>(null);
  const [status, setStatus] = useState<PhrasesState["status"]>("loading");
  const [load, setLoad] = useState(0);

  useEffect(() => {
    if (!shown) return;
    let live = true;
    setStatus((old) => (old === "failed" ? "loading" : old));
    void loadPhrases(apiUrl).then((r) => {
      if (!live) return;
      if (r.kind === "ok") setLearner(r.body);
      // What was loaded before is still good to practise with.
      setStatus((old) => (r.kind === "ok" ? "loaded" : old === "loaded" ? old : "failed"));
    });
    return () => {
      live = false;
    };
  }, [apiUrl, shown, load]);

  const phrases = useMemo(() => learner ?? emptyPhrases(""), [learner]);
  return {
    status,
    listed: useMemo(() => listedPhrases(phraseSets, phrases), [phrases]),
    stats: phraseStats(phraseSets, phrases, new Date()),
    set: (next) => {
      setLearner(next);
      setStatus("loaded");
    },
    reload: () => setLoad((n) => n + 1),
  };
}
