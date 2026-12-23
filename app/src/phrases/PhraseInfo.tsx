import type { PhraseSetItem } from "@pronunciation-trainer/core";
import { Line } from "../grammar/Exercise";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";

/** What a phrase means, examples to listen to, and the typical mistake. */
export function PhraseInfo({ item, voice }: { item: PhraseSetItem; voice: ModelVoice }) {
  const p = strings.practice;
  const g = strings.grammar.practice;
  return (
    <>
      <p lang="pl">{item.explanation}</p>
      <ul class="focus-examples">
        {item.examples.map((example) => (
          <li key={example}>
            <span lang="en">{example}</span>
            <span class="replay small">
              <button type="button" class="link" aria-label={p.listenLabel(example)} onClick={() => void voice.play(example, false)}>▶ {p.listen}</button>
              <button type="button" class="link" aria-label={p.slowLabel(example)} onClick={() => void voice.play(example, true)}>🐢 {p.slow}</button>
            </span>
          </li>
        ))}
      </ul>
      <div class="mistakes">
        <Line right={false} text={item.mistake.wrong} label={g.wrongForm} />
        <Line right text={item.mistake.right} label={g.rightForm} />
      </div>
    </>
  );
}
