import { emptyWords, listedWords, loadCatalogue, loadWordList, wordStats, type LearnerWords, type ListedWord, type WordStats } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import catalogueJson from "../../../content/error-catalogue.v1.json";
import wordListJson from "../../../content/word-list.v1.json";
import { loadWords } from "./api";

const wordList = loadWordList(wordListJson, loadCatalogue(catalogueJson));

export interface WordListState {
  status: "loading" | "loaded" | "failed";
  /** The Learner's Word List; only the built-in words, without their reviews, until it is loaded. */
  words: ListedWord[];
  stats: WordStats;
  /** Takes in the list a change or a review answered with. */
  set: (words: LearnerWords) => void;
}

/** The Learner's Word List, read once and again after `reload` changes. */
export function useWords(apiUrl: string, reload: number): WordListState {
  const [learner, setLearner] = useState<LearnerWords | null>(null);
  const [status, setStatus] = useState<WordListState["status"]>("loading");

  useEffect(() => {
    let live = true;
    void loadWords(apiUrl).then((r) => {
      if (!live) return;
      if (r.kind === "ok") setLearner(r.body);
      // What was loaded before is still good to practise with.
      setStatus((old) => (r.kind === "ok" ? "loaded" : old === "loaded" ? old : "failed"));
    });
    return () => {
      live = false;
    };
  }, [apiUrl, reload]);

  const words = useMemo(() => listedWords(wordList, learner ?? emptyWords("")), [learner]);
  return {
    status,
    words,
    stats: wordStats(words, new Date()),
    set: (next) => {
      setLearner(next);
      setStatus("loaded");
    },
  };
}
