import { findTerm, MAX_WHOLE_SENTENCE, spokenText, type SentenceRequest, type SentenceTranslation } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { Failure } from "../grammar/Exercise";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import { addVocabularyWord } from "../vocabulary/api";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import { translateSentence } from "./api";
import { addProblem } from "./PracticeWord";
import { Sheet } from "./Sheet";
import { translatedOnce } from "./translated-once";

const translated = translatedOnce(translateSentence);

/** The sentence around a tapped word: what it means as a whole, its sound, and a card to learn it by. */
export function SentenceSheet(props: {
  request: SentenceRequest;
  book: string;
  apiUrl: string;
  signIn: string;
  voice: ModelVoice;
  vocabulary: VocabularyState;
  /** The choice between the word and the sentence. */
  unit: ComponentChildren;
  fromHere: ComponentChildren;
  close: () => void;
}) {
  const { request, book, apiUrl, signIn, voice, vocabulary, unit, fromHere, close } = props;
  const s = strings.reading;
  const { sentence } = request;
  const tooLong = sentence.length > MAX_WHOLE_SENTENCE;
  const [answer, setAnswer] = useState<ApiResult<SentenceTranslation> | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);

  useEffect(() => {
    let live = true;
    setAnswer(null);
    setProblem(null);
    if (!tooLong) void translated(apiUrl, request).then((r) => live && setAnswer(r));
    return () => {
      live = false;
    };
  }, [sentence, request.context, tries]);

  const meaning = answer?.kind === "ok" ? answer.body : null;

  async function keep() {
    if (!meaning) return;
    setBusy(true);
    setProblem(null);
    const result = await addVocabularyWord(apiUrl, { term: sentence, translation: meaning.translation, sentence: "", form: "", book, whole: true });
    setBusy(false);
    if (result.kind === "ok") vocabulary.set(result.body);
    else setProblem(result);
  }

  return (
    <Sheet title={s.units.sentence} close={close}>
      {unit}
      <p lang="en">{sentence}</p>
      {tooLong ? (
        <p class="notice">{s.sentenceTooLong}</p>
      ) : (
        <>
          <div class="word-sound">
            <button type="button" onClick={() => void voice.play(spokenText(sentence), false)}>▶ {strings.practice.listen}</button>
            <button type="button" onClick={() => void voice.play(spokenText(sentence), true)}>🐢 {strings.practice.slow}</button>
          </div>
          {answer === null ? (
            <p aria-busy="true">{s.translating}</p>
          ) : answer.kind !== "ok" ? (
            <Failure problem={answer} signIn={signIn} retry={() => setTries(tries + 1)} text={s.sentenceNotTranslated} />
          ) : (
            <div role="status">
              <p class="meaning"><strong lang="pl">{meaning!.translation}</strong></p>
              {meaning!.note && <p class="small" lang="pl">{meaning!.note}</p>}
            </div>
          )}
          <div class="actions">
            {findTerm(vocabulary.vocabulary, sentence) ? (
              <p class="small done-note" role="status">✓ {s.sentenceOnVocabulary}</p>
            ) : (
              <button type="button" class="primary" disabled={!meaning || busy} onClick={() => void keep()}>{s.practiseSentence}</button>
            )}
          </div>
          {problem && <p class="small" role="alert">{addProblem(problem)}</p>}
        </>
      )}
      {fromHere}
    </Sheet>
  );
}
