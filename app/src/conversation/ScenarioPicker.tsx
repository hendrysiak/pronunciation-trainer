import { loadScenarios, MAX_TOPIC_LENGTH, SCENARIO_AREAS, type Behaviour, type OwnScenario, type ScenarioLibraryView, type Take } from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import scenariosJson from "../../../content/scenarios.v1.json";
import type { ApiProblem } from "../api";
import { strings } from "../strings";
import { behaviourOf, behaviours } from "./behaviours";
import { createScenario, loadLibrary, removeScenario, suggestScenarios, type AnyScenario } from "./api";

const { scenarios: builtIn } = loadScenarios(scenariosJson);

/** A conversation to start. */
export interface PickedTalk {
  scenario: AnyScenario;
  /** How the partner makes it harder; null: they don't. */
  behaviour: Behaviour | null;
  /** The earlier conversation it repeats. */
  again: Take | null;
}

/**
 * Where a conversation starts: the last one again, the Learner's own topic, Claude's suggestions,
 * scenarios made from earlier topics, and the built-in ones, which also work
 * when the library cannot be loaded. The Learner can make any of them harder;
 * that is off each time this screen opens.
 */
export function ScenarioPicker(props: { apiUrl: string; /** The latest conversation, while it can be had again. */ last: Take | null; pick: ((talk: PickedTalk) => void) | null }) {
  const { apiUrl, last } = props;
  const [behaviour, setBehaviour] = useState<Behaviour | null>(null);
  const pick = props.pick && ((scenario: AnyScenario) => props.pick?.({ scenario, behaviour, again: null }));
  const t = strings.talk;
  const [library, setLibrary] = useState<ScenarioLibraryView | "loading" | "failed">("loading");
  const [suggesting, setSuggesting] = useState<"no" | "yes" | "failed">("no");
  const live = useRef(true);
  const asking = useRef(false);

  /** Shows the library and, when suggestions are due, has Claude write them. */
  async function show(view: ScenarioLibraryView) {
    setLibrary(view);
    // One request at a time; what a removal leaves open meanwhile is filled on the next visit.
    if (view.suggestionsDue === 0 || asking.current) return;
    asking.current = true;
    setSuggesting("yes");
    const result = await suggestScenarios(apiUrl);
    asking.current = false;
    if (!live.current) return;
    if (result.kind === "ok") setLibrary(result.body);
    setSuggesting(result.kind === "ok" ? "no" : "failed");
  }

  useEffect(() => {
    live.current = true;
    void loadLibrary(apiUrl).then((r) => {
      if (!live.current) return;
      if (r.kind === "ok") void show(r.body);
      else setLibrary("failed");
    });
    return () => {
      live.current = false;
    };
  }, [apiUrl]);

  async function remove(id: string) {
    const result = await removeScenario(apiUrl, id);
    if (live.current && result.kind === "ok") await show(result.body);
  }

  const loaded = typeof library === "object" ? library : null;
  const talks = (s: AnyScenario) => loaded?.talkCounts[s.id] ?? 0;
  const own = loaded?.scenarios ?? [];
  // A suggestion that was tried moves to the end, so the new ones stay on top.
  const suggested = own.filter((s) => s.origin === "suggestion").sort((a, b) => Number(talks(a) > 0) - Number(talks(b) > 0));
  const topics = own.filter((s) => s.origin === "topic");
  const lastScenario = last && [...builtIn, ...own].find((s) => s.id === last.scenarioId);
  const lastBehaviour = last && behaviourOf(last.behaviour);

  const ownItem = (s: OwnScenario) => (
    <li key={s.id} class="own-scenario">
      <ScenarioButton scenario={s} talks={talks(s)} pick={pick} />
      <button type="button" class="link small" aria-label={t.removeLabel(s.title)} onClick={() => void remove(s.id)}>{t.remove}</button>
    </li>
  );

  return (
    <>
      {last && lastScenario && (
        <section class="card">
          <h2>{t.again.title}</h2>
          <p><strong>{lastScenario.title}</strong>{lastBehaviour && <span class="muted small"> · {lastBehaviour.title}</span>}</p>
          <p class="muted small">{t.again.body}</p>
          <div class="actions">
            <button type="button" disabled={!props.pick} onClick={() => props.pick?.({ scenario: lastScenario, behaviour: lastBehaviour, again: last })}>{t.again.start}</button>
          </div>
        </section>
      )}
      <section class="card">
        <h2>{t.title}</h2>
        <p class="muted small">{t.intro}</p>
        <BehaviourChoice chosen={behaviour} choose={setBehaviour} />
        <TopicForm apiUrl={apiUrl} pick={pick} />
        {library === "failed" && <p class="muted small" role="status">{t.libraryFailed}</p>}
        {(suggested.length > 0 || suggesting !== "no") && (
          <>
            <h3>{t.suggested}</h3>
            <ul class="books">{suggested.map(ownItem)}</ul>
            {suggesting !== "no" && (
              <p class="muted small" aria-busy={suggesting === "yes"} role="status">{suggesting === "yes" ? t.suggesting : t.noSuggestions}</p>
            )}
          </>
        )}
        {topics.length > 0 && (
          <>
            <h3>{t.own}</h3>
            <ul class="books">{topics.map(ownItem)}</ul>
          </>
        )}
        {SCENARIO_AREAS.map((area) => {
          const list = builtIn.filter((s) => s.area === area).sort((a, b) => Number(talks(a) > 0) - Number(talks(b) > 0));
          return (
            <details key={area} class="area">
              <summary>
                <span>{t.areas[area]}</span> <span class="muted small">{list.length}</span>
              </summary>
              <ul class="books">
                {list.map((s) => (
                  <li key={s.id}>
                    <ScenarioButton scenario={s} talks={talks(s)} pick={pick} />
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </section>
    </>
  );
}

/** Makes the next conversation a Challenging Dialogue. */
function BehaviourChoice({ chosen, choose }: { chosen: Behaviour | null; choose: (behaviour: Behaviour | null) => void }) {
  const t = strings.talk.harder;
  const option = (behaviour: Behaviour | null, title: string, brief: string) => (
    <label class="check">
      <input type="radio" name="behaviour" checked={chosen === behaviour} onChange={() => choose(behaviour)} />
      <span>{title}<span class="muted small behaviour-brief">{brief}</span></span>
    </label>
  );
  return (
    <details class="area">
      <summary>
        <span>{t.title}</span> <span class="muted small">{chosen?.title ?? t.off}</span>
      </summary>
      <fieldset class="behaviours" aria-label={t.title}>
        {option(null, t.off, t.offBrief)}
        {behaviours.map((b) => option(b, b.title, b.brief))}
      </fieldset>
    </details>
  );
}

function ScenarioButton({ scenario, talks, pick }: { scenario: AnyScenario; talks: number; pick: ((scenario: AnyScenario) => void) | null }) {
  return (
    <button type="button" class="book" disabled={!pick} onClick={() => pick?.(scenario)}>
      <span class="book-title">{scenario.title}</span>
      <span class="muted small">{scenario.brief}</span>
      {talks > 0 && <span class="muted small">{strings.talk.talked(talks)}</span>}
    </button>
  );
}

function TopicForm({ apiUrl, pick }: { apiUrl: string; pick: ((scenario: AnyScenario) => void) | null }) {
  const t = strings.talk;
  const [topic, setTopic] = useState("");
  const [state, setState] = useState<"idle" | "creating" | ApiProblem>("idle");
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  async function create(event: Event) {
    event.preventDefault();
    setState("creating");
    const result = await createScenario(apiUrl, topic);
    // Gone to another screen meanwhile: the scenario waits in the list.
    if (!live.current) return;
    if (result.kind === "ok") pick?.(result.body);
    else setState(result);
  }

  const creating = state === "creating";
  return (
    <form class="topic-form" onSubmit={(e) => void create(e)}>
      <label class="field">
        <strong>{t.topicLabel}</strong>
        <span class="muted small">{t.topicHint}</span>
        <textarea rows={2} maxLength={MAX_TOPIC_LENGTH} value={topic} disabled={creating} onInput={(e) => setTopic(e.currentTarget.value)} />
      </label>
      <div class="actions">
        <button type="submit" class="primary" disabled={creating || !pick || topic.trim() === ""}>{t.topicCreate}</button>
      </div>
      {creating && <p class="muted small" aria-busy="true">{t.topicCreating}</p>}
      {typeof state === "object" && <p class="small" role="alert">{topicProblem(state)}</p>}
    </form>
  );
}

function topicProblem(problem: ApiProblem): string {
  const f = strings.talk.topicFailure;
  if (problem.kind !== "error") return f[problem.kind];
  return problem.error === "topic_refused" || problem.error === "daily_limit" ? f[problem.error] : f.other;
}
