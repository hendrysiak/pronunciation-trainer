import { narratedSpan, shadowSentences, spokenText, type NarratedChapter } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { SavingNote } from "../conversation/SavingNote";
import { useRecordings } from "../grammar/Speech";
import { Card } from "../practice/Card";
import { SLOW_RATE, type ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import { playStretch } from "./player";
import type { BookExerciseProps } from "./ReadAloud";

/** The narrator says the sentences they have read; the model voice says any other text, and steps in when the recording does not play. */
export function narratorVoice(base: ModelVoice, spans: ReadonlyMap<string, { url: string; from: number; to: number }>, player: HTMLAudioElement): ModelVoice {
  /** Counts plays and stops, so a sentence knows it is no longer wanted. */
  let latest = 0;
  const stop = () => {
    latest++;
    player.pause();
    base.stop();
  };
  return {
    stop,
    play(text, slow, onEnd) {
      stop();
      const span = spans.get(text);
      if (!span) return base.play(text, slow, onEnd);
      const mine = latest;
      return new Promise<void>((resolve, reject) => {
        playStretch(player, { ...span, rate: slow ? SLOW_RATE : 1, onStart: resolve }).then(
          (ended) => {
            resolve();
            if (ended && mine === latest) onEnd?.();
          },
          (error) => {
            if (mine !== latest) return resolve();
            console.warn("reading: narrator not played, using the model voice", String(error));
            base.play(text, slow, onEnd).then(resolve, reject);
          },
        );
      });
    },
  };
}

/**
 * The sentences of a paragraph, one by one: heard, then repeated after the
 * narrator or together with them. The recordings count as Free Practice.
 */
export function Shadowing(
  props: BookExerciseProps & {
    apiUrl: string;
    /** The narrator's reading of the chapter, when there is one, and which paragraph this is. */
    narrated: { chapter: NarratedChapter; paragraph: number } | null;
    /** Sentences at most. */
    limit?: number;
  },
) {
  const { paragraph, signIn, scorer, save, apiUrl, narrated, limit = Infinity, doneLabel, onDone, onSpoken } = props;
  const s = strings.reading;
  const sentences = useMemo(() => shadowSentences(paragraph).slice(0, limit), [paragraph]);
  const [index, setIndex] = useState(0);
  const spoken = useRef(false);
  const recordings = useRecordings(save, useMemo(() => crypto.randomUUID(), []));
  const voice = useMemo(() => {
    if (!narrated) return props.voice;
    const spans = sentences.flatMap(({ text, start, end }) => {
      const span = narratedSpan(narrated.chapter, narrated.paragraph, start, end);
      return span ? [[spokenText(text), { ...span, from: Math.max(0, span.from - 100), to: span.to + 250 }] as const] : [];
    });
    return narratorVoice(props.voice, new Map(spans), new Audio());
  }, []);
  useEffect(() => () => voice.stop(), []);

  const sentence = sentences[index];
  const leave = (
    <div class="actions">
      <button type="button" class={sentence ? "link" : "primary"} onClick={() => onDone(spoken.current)}>{sentence ? s.stopHere : doneLabel}</button>
    </div>
  );
  return (
    <div>
      {sentence ? (
        <Card
          key={index}
          card={{ kind: "shadow", text: spokenText(sentence.text) }}
          title={s.sentence(index + 1, sentences.length)}
          nextLabel={index + 1 === sentences.length ? s.finish : s.nextSentence}
          item={null}
          apiUrl={apiUrl}
          scorer={scorer}
          voice={voice}
          signIn={signIn}
          keep={(submission) => {
            recordings.keep([{ ...submission, activity: "free-practice" }]);
            if (!spoken.current) onSpoken();
            spoken.current = true;
          }}
          next={() => setIndex(index + 1)}
        />
      ) : (
        <p role="status">{sentences.length === 0 ? s.noSentences : s.shadowed}</p>
      )}
      {leave}
      <SavingNote status={recordings.status} retry={recordings.retry} />
    </div>
  );
}
