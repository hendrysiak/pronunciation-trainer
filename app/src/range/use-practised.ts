import { grammarOpening, listedPhrases, trustedPhraseSets, type ListedPhrase } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import phraseSetsJson from "../../../content/phrase-sets.v1.json";
import { loadGrammar } from "../grammar/api";
import { loadPhrases } from "../phrases/api";

const phraseSets = trustedPhraseSets(phraseSetsJson);

/** How long a conversation waits for them before it starts without. */
const WAIT_MS = 5000;

/** Practised lately, besides the Focus Items. */
export interface Practised {
  grammar: { code: string; title: string } | null;
  phrases: ListedPhrase[];
}

/** The Grammar Target and the Phrase Set items a conversation can make room for; null while they are loading. What cannot be loaded is left out. */
export function usePractised(apiUrl: string, wanted: boolean): Practised | null {
  const [practised, setPractised] = useState<Practised | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const inTime = <T>(request: Promise<T>) => Promise.race([request, new Promise<null>((done) => timers.push(setTimeout(() => done(null), WAIT_MS)))]);
    void Promise.all([inTime(loadGrammar(apiUrl)), inTime(loadPhrases(apiUrl))]).then(([grammar, phrases]) => {
      if (!live) return;
      const code = grammar?.kind === "ok" ? grammarOpening(grammar.body) : null;
      const target = grammar?.kind === "ok" ? grammar.body.targets.find((t) => t.code === code) : undefined;
      setPractised({
        grammar: target ? { code: target.code, title: target.title } : null,
        phrases: phrases?.kind === "ok" ? listedPhrases(phraseSets, phrases.body) : [],
      });
    });
    return () => {
      live = false;
      timers.forEach(clearTimeout);
    };
  }, [apiUrl, wanted]);
  return practised;
}
