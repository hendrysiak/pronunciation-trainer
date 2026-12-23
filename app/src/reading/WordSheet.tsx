import { findTerm, type TranslationRequest, type TranslationResponse } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { Failure } from "../grammar/Exercise";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import { addVocabularyWord } from "../vocabulary/api";
import type { VocabularyState } from "../vocabulary/use-vocabulary";
import { translate } from "./api";
import { addProblem, PracticeWord, type WordListActions } from "./PracticeWord";
import { Sheet } from "./Sheet";

/** Each word in its sentence is translated once while the app is open. */
const translations = new Map<string, Promise<ApiResult<TranslationResponse>>>();

function translated(apiUrl: string, request: TranslationRequest) {
  const key = `${request.word}\n${request.sentence}`;
  let answer = translations.get(key);
  if (!answer) {
    answer = translate(apiUrl, request);
    translations.set(key, answer);
    void answer.then((r) => r.kind !== "ok" && translations.delete(key));
  }
  return answer;
}

/**
 * A tapped word: what it means in its sentence, its sound, and two lists it can
 * go on. Nothing goes on a list by itself.
 */
export function WordSheet(props: {
  request: TranslationRequest;
  book: string;
  apiUrl: string;
  signIn: string;
  voice: ModelVoice;
  vocabulary: VocabularyState;
  list: WordListActions;
  /** What can be done from this paragraph on. */
  listen: () => void;
  aloud: () => void;
  shadow: (() => void) | null;
  close: () => void;
}) {
  const { request, book, apiUrl, signIn, voice, vocabulary, list, listen, aloud, shadow, close } = props;
  const s = strings.reading;
  const [answer, setAnswer] = useState<ApiResult<TranslationResponse> | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);

  useEffect(() => {
    let live = true;
    setAnswer(null);
    setProblem(null);
    void translated(apiUrl, request).then((r) => live && setAnswer(r));
    return () => {
      live = false;
    };
  }, [request.word, request.sentence, tries]);

  const meaning = answer?.kind === "ok" ? answer.body.translation : null;
  const known = meaning && findTerm(vocabulary.vocabulary, meaning.term);
  // A capital from the start of a sentence says nothing; one of a name stays.
  const spoken = meaning && /^\p{Ll}/u.test(meaning.term) ? request.word.toLowerCase() : request.word;

  async function keepMeaning() {
    if (!meaning) return;
    setBusy(true);
    setProblem(null);
    const result = await addVocabularyWord(apiUrl, { term: meaning.term, translation: meaning.translation, sentence: request.sentence, form: request.word, book });
    setBusy(false);
    if (result.kind === "ok") vocabulary.set(result.body);
    else setProblem(result);
  }

  return (
    <Sheet title={spoken} close={close}>
      <div class="word-sound">
        {answer?.kind === "ok" && answer.body.ipa && <span class="ipa">/{answer.body.ipa}/</span>}
        <button type="button" aria-label={strings.practice.listenLabel(spoken)} onClick={() => void voice.play(spoken, false)}>▶ {strings.practice.listen}</button>
        <button type="button" aria-label={strings.practice.slowLabel(spoken)} onClick={() => void voice.play(spoken, true)}>🐢 {strings.practice.slow}</button>
      </div>
      {answer === null ? (
        <p aria-busy="true">{s.translating}</p>
      ) : answer.kind !== "ok" ? (
        <Failure problem={answer} signIn={signIn} retry={() => setTries(tries + 1)} text={s.notTranslated} />
      ) : (
        <div role="status">
          <p class="meaning">
            {meaning!.term.toLowerCase() !== spoken.toLowerCase() && <><span lang="en">{meaning!.term}</span>: </>}
            <strong lang="pl">{meaning!.translation}</strong>
          </p>
          {meaning!.note && <p class="small" lang="pl">{meaning!.note}</p>}
        </div>
      )}
      <div class="actions">
        {known ? (
          <p class="small done-note" role="status">✓ {s.onVocabulary(known.term)}</p>
        ) : (
          <button type="button" class="primary" disabled={!meaning || busy} onClick={() => void keepMeaning()}>{s.practiseMeaning}</button>
        )}
        <PracticeWord key={spoken} word={spoken} list={list} label={s.practisePronunciation} />
      </div>
      {problem && <p class="small" role="alert">{addProblem(problem)}</p>}
      <h3>{s.fromHere}</h3>
      <div class="actions">
        <button type="button" onClick={listen}>▶ {s.listenFromHere}</button>
        <button type="button" onClick={aloud}>{s.readAloud}</button>
        {shadow && <button type="button" onClick={shadow}>{s.shadow}</button>}
      </div>
    </Sheet>
  );
}
