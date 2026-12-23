import { chooseOpenings, type Opening, type RangeView, type Take } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { Conversation } from "../conversation/Conversation";
import { strings } from "../strings";
import { markIntroduced } from "./api";
import { FocusCard } from "./FocusCard";
import { usePractised } from "./use-practised";
import type { LearnerRangeState, RangeState } from "./use-range";

type Carried = RangeView["focus"];

/** The items a conversation started now carries, or those of the daily plan; null while they are loading. Without them it is a plain conversation. */
function carriedNow(range: RangeState, codes?: readonly string[]): Carried | null {
  if (range === "loading") return null;
  if (range === "failed") return [];
  return (codes ?? range.conversation).flatMap((code) => range.focus.find((f) => f.item.code === code) ?? []);
}

/**
 * A conversation with what was practised lately: the Focus Items whose turn it
 * is, the new ones after their card, a Grammar Target and phrases due soon. It
 * can be had again with the same openings, at once or, with `again`, from
 * another day.
 */
export function FocusStart(
  props: {
    state: LearnerRangeState;
    /** What the daily plan gave this conversation. */
    codes?: readonly string[];
    /** The conversation to have once more. */
    again?: Take | null;
  } & Omit<Parameters<typeof Conversation>[0], "openings" | "first" | "onAgain">,
) {
  const { state, codes, again = null, ...rest } = props;
  const t = strings.focus;
  const { apiUrl, scenario, inPlan, onDone } = rest;
  // Fixed once known: later changes are for the next conversation.
  const [carried, setCarried] = useState(() => (again ? [] : carriedNow(state.range, codes)));
  const practised = usePractised(apiUrl, again === null);
  const [openings, setOpenings] = useState<Opening[] | null>(again?.openings ?? null);
  const [card, setCard] = useState(0);
  /** The take before the one held now, and how many were held here. */
  const [takes, setTakes] = useState<{ first: Take | null; held: number }>({ first: again, held: 0 });
  useEffect(() => {
    if (carried === null) setCarried(carriedNow(state.range, codes));
  }, [state.range]);
  useEffect(() => {
    if (openings || !carried || !practised) return;
    setOpenings(chooseOpenings({ focusItems: carried.map((f) => f.item), ...practised, now: new Date() }));
  }, [openings, carried, practised]);

  const cards = (carried ?? []).filter((f) => f.isNew);
  const current = cards[card];
  if (current) {
    const { item } = current;
    return (
      <FocusCard
        key={item.code}
        {...rest}
        item={item}
        title={t.cardTitle(card + 1, cards.length)}
        next={(finished) => {
          if (finished) void state.change(markIntroduced(apiUrl, item.code));
          setCard(card + 1);
        }}
      />
    );
  }
  if (openings === null) {
    // The Focus Items may be there already; only what is still missing is left out.
    const without = () => {
      // Whatever still arrives must not put a card in the way of the conversation.
      if (carried === null) setCarried([]);
      setOpenings(chooseOpenings({ focusItems: (carried ?? []).map((f) => f.item), ...(practised ?? { grammar: null, phrases: [] }), now: new Date() }));
    };
    return (
      <section class="card">
        <h2>{scenario.title}</h2>
        <p class="muted" aria-busy="true">{t.loading}</p>
        <div class="actions">
          <button type="button" onClick={without}>{t.startWithout}</button>
          <button type="button" onClick={() => onDone(false)}>{inPlan ? strings.plan.skip : strings.talk.leave}</button>
        </div>
      </section>
    );
  }
  return (
    <Conversation
      key={takes.held}
      {...rest}
      openings={openings}
      first={takes.first}
      onAgain={(take) => setTakes({ first: take, held: takes.held + 1 })}
      onDone={(spoke) => onDone(spoke || takes.held > 0)}
    />
  );
}
