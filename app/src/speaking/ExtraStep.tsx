import { STEP_PHRASES, type ExtraOffer } from "@pronunciation-trainer/core";
import { useRef, useState } from "preact/hooks";
import { PhraseRound } from "../phrases/PhraseRound";
import { dueTask } from "../phrases/PhrasesView";
import type { PhrasesState } from "../phrases/use-phrases";
import type { SpeakingExerciseProps } from "./exercise";
import { Retelling } from "./Retelling";
import { ThreeWays } from "./ThreeWays";
import { WithoutWord } from "./WithoutWord";

/** The speaking exercise the daily plan suggests after the conversation. */
export function ExtraStep({ offer, phrases, onRound, ...exercise }: SpeakingExerciseProps & { offer: ExtraOffer; phrases: PhrasesState; onRound: () => void }) {
  // Fixed for the step: each review makes one phrase less due.
  const [task] = useState(() => dueTask(phrases.listed, STEP_PHRASES));
  const reviewed = useRef(false);
  switch (offer.exercise) {
    case "phrases":
      return (
        <PhraseRound
          {...exercise}
          task={task}
          onReview={(next) => {
            reviewed.current = true;
            phrases.set(next);
          }}
          onRound={onRound}
          more={null}
          inPlan
          onDone={() => exercise.onDone(reviewed.current)}
        />
      );
    case "three-ways":
      return <ThreeWays {...exercise} inPlan />;
    case "without-word":
      return <WithoutWord {...exercise} inPlan />;
    case "retelling":
      return <Retelling {...exercise} story={exercise.state.speaking.stories.find((s) => s.id === offer.story) ?? null} inPlan />;
  }
}
