import type { RangeView } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { Conversation } from "../conversation/Conversation";
import { strings } from "../strings";
import { markIntroduced } from "./api";
import { FocusCard } from "./FocusCard";
import type { LearnerRangeState, RangeState } from "./use-range";

type Carried = RangeView["focus"];

/** The items a conversation started now carries; null while they are loading. Without them it is a plain conversation. */
function carriedNow(range: RangeState): Carried | null {
  if (range === "loading") return null;
  if (range === "failed") return [];
  return range.conversation.flatMap((code) => range.focus.find((f) => f.item.code === code) ?? []);
}

/** A conversation with the Focus Items whose turn it is; the new ones open with their card first. */
export function FocusStart({ state, ...props }: { state: LearnerRangeState } & Omit<Parameters<typeof Conversation>[0], "focusItems">) {
  const t = strings.focus;
  const { apiUrl, scenario, inPlan, onDone } = props;
  // Fixed once known: later changes are for the next conversation.
  const [carried, setCarried] = useState(() => carriedNow(state.range));
  const [card, setCard] = useState(0);
  useEffect(() => {
    if (carried === null) setCarried(carriedNow(state.range));
  }, [state.range]);

  if (carried === null) {
    return (
      <section class="card">
        <h2>{scenario.title}</h2>
        <p class="muted" aria-busy="true">{t.loading}</p>
        <div class="actions">
          <button type="button" onClick={() => setCarried([])}>{t.startWithout}</button>
          <button type="button" onClick={() => onDone(false)}>{inPlan ? strings.plan.skip : strings.talk.leave}</button>
        </div>
      </section>
    );
  }

  const cards = carried.filter((f) => f.isNew);
  const current = cards[card];
  if (current) {
    const { item } = current;
    return (
      <FocusCard
        key={item.code}
        {...props}
        item={item}
        title={t.cardTitle(card + 1, cards.length)}
        next={(finished) => {
          if (finished) void state.change(markIntroduced(apiUrl, item.code));
          setCard(card + 1);
        }}
      />
    );
  }
  return <Conversation {...props} focusItems={carried.map((f) => f.item)} />;
}
