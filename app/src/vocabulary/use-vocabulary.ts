import { emptyVocabulary, vocabularyStats, type LearnerVocabulary, type VocabularyReview, type VocabularyStats } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import { createTextQueue } from "../text-queue";
import { loadVocabulary, submitVocabularyReview } from "./api";

export interface VocabularyState {
  status: "loading" | "loaded" | "failed";
  /** Empty until it has loaded. */
  vocabulary: LearnerVocabulary;
  stats: VocabularyStats;
  /** Takes in what a change answered with. */
  set: (vocabulary: LearnerVocabulary) => void;
  /** Sends a grade; it waits on this device until the server has it. */
  review: (review: VocabularyReview) => void;
  reload: () => void;
}

const NOTHING = emptyVocabulary("");

/** The Vocabulary List, read again each time `shown` turns true. */
export function useVocabulary(apiUrl: string, shown: boolean): VocabularyState {
  const [vocabulary, setVocabulary] = useState<LearnerVocabulary | null>(null);
  const [status, setStatus] = useState<VocabularyState["status"]>("loading");
  const [load, setLoad] = useState(0);
  const set = (next: LearnerVocabulary) => {
    setVocabulary(next);
    setStatus("loaded");
  };
  const reviews = useMemo(
    () =>
      createTextQueue<VocabularyReview, LearnerVocabulary>({
        key: "vocabulary-reviews",
        isText: ({ term, grade }) => typeof term === "string" && typeof grade === "string",
        send: async (review) => {
          const result = await submitVocabularyReview(apiUrl, review);
          if (result.kind === "ok") set(result.body);
          return result;
        },
      }),
    [apiUrl],
  );

  useEffect(() => {
    if (!shown) return;
    let live = true;
    setStatus((old) => (old === "failed" ? "loading" : old));
    // Grades left from last time go first, so the list that comes back has them.
    void reviews
      .flush()
      .then(() => loadVocabulary(apiUrl))
      .then((r) => {
        if (!live) return;
        if (r.kind === "ok") set(r.body);
        else setStatus((old) => (old === "loaded" ? old : "failed"));
      });
    return () => {
      live = false;
    };
  }, [apiUrl, reviews, shown, load]);

  const known = vocabulary ?? NOTHING;
  return {
    status,
    vocabulary: known,
    stats: vocabularyStats(known.words, new Date()),
    set,
    review: (review) => void reviews.add(review),
    reload: () => setLoad((n) => n + 1),
  };
}
