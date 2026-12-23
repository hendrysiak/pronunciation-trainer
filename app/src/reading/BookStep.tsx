import { currentBook, practiceParagraph, type ReadingExercise } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { SpeakingExerciseProps } from "../speaking/exercise";
import { strings } from "../strings";
import { readingApi } from "./api";
import type { WordListActions } from "./PracticeWord";
import { ReadAloud } from "./ReadAloud";
import { Shadowing } from "./Shadowing";
import type { ReadingState } from "./use-reading";

/** Sentences shadowed in a session. */
const STEP_SENTENCES = 4;

/** One paragraph of the book being read, from where the Learner is: read aloud, or its sentences shadowed. */
export function BookStep({ exercise, reading, list, ...props }: Omit<SpeakingExerciseProps, "state" | "inPlan"> & { exercise: ReadingExercise; reading: ReadingState; list: WordListActions }) {
  const { apiUrl, signIn, scorer, voice, save, onDone } = props;
  const s = strings.reading;
  // Fixed for the step: a report changes the reading log.
  const current = useMemo(() => reading.reading && currentBook(reading.reading), []);
  const [found, setFound] = useState<{ title: string; chapter: number; paragraph: number; text: string } | "loading" | null>("loading");

  useEffect(() => {
    if (!current) return setFound(null);
    let live = true;
    void readingApi(apiUrl)
      .book(current.id)
      .then((r) => {
        if (!live) return;
        const book = r.kind === "ok" ? r.value : null;
        const paragraphs = book?.chapters[current.chapter]?.paragraphs ?? [];
        const paragraph = practiceParagraph(paragraphs, Math.min(current.paragraph, Math.max(0, paragraphs.length - 1)), exercise);
        setFound(book && paragraph !== null ? { title: book.title, chapter: current.chapter, paragraph, text: paragraphs[paragraph]! } : null);
      });
    return () => {
      live = false;
    };
  }, []);

  /** Leaving after a recording is not skipping. */
  const [spoken, setSpoken] = useState(false);
  const step = {
    signIn,
    scorer,
    voice,
    save,
    list,
    doneLabel: strings.plan.continue,
    onDone,
    onSpoken() {
      setSpoken(true);
      // The place stays where the Learner stopped reading, not at this paragraph.
      reading.log.at({ book: current!.id, chapter: current!.chapter, paragraph: current!.paragraph });
      reading.log.exercise(exercise);
    },
  };
  return (
    <section class="card check-card">
      <h2>{strings.plan.extras[exercise === "aloud" ? "book-aloud" : "book-shadowing"]}</h2>
      {found === "loading" ? (
        <p aria-busy="true">{s.loading}</p>
      ) : found === null ? (
        <p role="alert">{s.noParagraph}</p>
      ) : (
        <>
          <p class="muted small" lang="en">{found.title}</p>
          {exercise === "aloud" ? <ReadAloud {...step} paragraph={found.text} /> : <Shadowing {...step} paragraph={found.text} apiUrl={apiUrl} narrated={null} limit={STEP_SENTENCES} />}
        </>
      )}
      {(found === null || (found !== "loading" && exercise === "aloud")) && (
        <div class="actions">
          <button type="button" class="link" onClick={() => onDone(spoken)}>{spoken ? s.stopHere : strings.plan.skip}</button>
        </div>
      )}
    </section>
  );
}
