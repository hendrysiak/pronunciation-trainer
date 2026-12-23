import { spokenText, VOCABULARY_GRADES, vocabularyQueue, type VocabularyGrade, type VocabularyWord } from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import type { VocabularyState } from "./use-vocabulary";

/**
 * Due words, each in the sentence it was met in, and whole sentences: recall the
 * meaning, look, and say how it went. A forgotten card comes once more at the end; only the
 * first grade counts.
 */
export function VocabularyRound(props: {
  state: VocabularyState;
  voice: ModelVoice;
  /** Cards at most. */
  limit: number;
  /** A step of the daily plan, which goes on afterwards. */
  inPlan?: boolean;
  /** Called when the round is finished, not stopped. */
  onRound: () => void;
  /** `did`: at least one card was graded. */
  onDone: (did: boolean) => void;
}) {
  const { state, voice, limit, inPlan = false, onRound, onDone } = props;
  const v = strings.vocabulary;
  // Fixed for the round: each grade makes one card less due.
  const [cards, setCards] = useState(() => vocabularyQueue(state.vocabulary.words, new Date()).slice(0, limit));
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [said, setSaid] = useState(false);
  const [counts, setCounts] = useState<Record<VocabularyGrade, number>>({ forgot: 0, hard: 0, knew: 0 });
  const graded = useRef(new Set<string>());
  const top = useRef<HTMLElement>(null);
  useEffect(() => top.current?.scrollIntoView({ block: "start" }), [index]);
  useEffect(() => () => voice.stop(), []);
  const card = cards[index];
  const total = counts.forgot + counts.hard + counts.knew;
  const finished = !card && total > 0;
  useEffect(() => {
    if (finished) onRound();
  }, [finished]);

  function grade(word: VocabularyWord, how: VocabularyGrade) {
    voice.stop();
    if (!graded.current.has(word.term)) {
      graded.current.add(word.term);
      state.review({ id: crypto.randomUUID(), term: word.term, grade: how });
      setCounts({ ...counts, [how]: counts[how] + 1 });
      if (how === "forgot") setCards([...cards, word]);
    }
    setShown(false);
    setSaid(false);
    setIndex(index + 1);
  }

  if (!card) {
    return (
      <section class="card check-card" ref={top}>
        <h2>{v.roundTitle}</h2>
        <p role="status">{total === 0 ? v.nothingDue : v.result(counts)}</p>
        <div class="actions">
          <button type="button" class="primary" onClick={() => onDone(total > 0)}>{inPlan ? strings.plan.continue : v.back}</button>
        </div>
      </section>
    );
  }
  return (
    <section class="card check-card" ref={top}>
      <h2>{v.roundTitle}</h2>
      <p class="muted small">{v.cardOf(index + 1, cards.length)}</p>
      <p class="sentence" lang="en">{card.whole ? card.term : withForm(card)}</p>
      {!shown ? (
        <>
          <p>{card.whole ? v.recallSentence : v.recall}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={() => setShown(true)}>{v.show}</button>
          </div>
        </>
      ) : (
        <>
          <p class="meaning" role="status">
            {!card.whole && <><span lang="en">{card.term}</span>: </>}<strong lang="pl">{card.translation}</strong>
          </p>
          <button
            type="button"
            class="link hint-button"
            onClick={() => {
              setSaid(true);
              void voice.play(card.whole ? spokenText(card.term) : card.term, false);
            }}
          >
            ▶ {v.sayIt}
          </button>
          {said && <p class="muted small">{v.sayHint}</p>}
          <div class="actions grades" role="group" aria-label={v.howWasIt}>
            {VOCABULARY_GRADES.map((g) => (
              <button key={g} type="button" onClick={() => grade(card, g)}>{v.grades[g]}</button>
            ))}
          </div>
        </>
      )}
      <div class="actions">
        <button type="button" class="link" onClick={() => onDone(total > 0)}>{inPlan && total === 0 ? strings.plan.skip : v.stop}</button>
      </div>
    </section>
  );
}

/** The sentence with the word in bold. */
function withForm({ sentence, form }: VocabularyWord) {
  const at = new RegExp(`(?<!\\p{L})${form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "u").exec(sentence)?.index ?? sentence.indexOf(form);
  if (at < 0) return sentence;
  return <>{sentence.slice(0, at)}<strong>{form}</strong>{sentence.slice(at + form.length)}</>;
}
