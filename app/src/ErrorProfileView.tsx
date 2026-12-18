import {
  catalogueItem,
  loadCatalogue,
  MIN_OPPORTUNITIES,
  type ErrorExample,
  type ProfileEntry,
} from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import catalogueJson from "../../content/error-catalogue.v1.json";
import { loadProfile, splitByData, type ProfileState } from "./profile";
import { strings } from "./strings";

const catalogue = loadCatalogue(catalogueJson);

/** The Error Profile screen: what the Learner gets wrong, from the derived state. */
export function ErrorProfileView({ apiUrl, signIn }: { apiUrl: string; signIn: string }) {
  const [state, setState] = useState<ProfileState | "loading">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState("loading");
    loadProfile(apiUrl)
      .catch((): ProfileState => ({ kind: "unreachable" }))
      .then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [apiUrl, attempt]);

  const reload = () => setAttempt((n) => n + 1);
  if (state === "loading") return <p aria-busy="true">{strings.profileLoading}</p>;
  if (state.kind !== "loaded") return <Failure state={state} signIn={signIn} reload={reload} />;

  const { profile } = state;
  const hard = splitByData(profile.hard);
  const indicative = splitByData(profile.indicative);
  const empty = [...profile.hard, ...profile.indicative].every((e) => e.opportunities === 0);

  return (
    <section class="card profile">
      <h2>{strings.profileTitle}</h2>
      <p class="muted small">{strings.profileIntro(profile.from, profile.to)}</p>
      {empty && <p class="notice">{strings.profileEmpty}</p>}

      {hard.measured.length > 0 && (
        <>
          <h3>{strings.measuredTitle}</h3>
          <ol class="entries">
            {hard.measured.map((e) => <Entry key={e.code} entry={e} />)}
          </ol>
        </>
      )}

      {hard.waiting.length > 0 && (
        <>
          <h3>{strings.waitingTitle}</h3>
          <p class="muted small">{strings.waitingIntro(MIN_OPPORTUNITIES)}</p>
          <Waiting entries={hard.waiting} />
        </>
      )}

      <section class="indicative">
        <h3>
          {strings.indicativeTitle} <span class="badge">{strings.indicativeBadge}</span>
        </h3>
        <p class="muted small">{strings.indicativeIntro}</p>
        {indicative.measured.length > 0 && (
          <ol class="entries">
            {indicative.measured.map((e) => <Entry key={e.code} entry={e} />)}
          </ol>
        )}
        {indicative.waiting.length > 0 && <Waiting entries={indicative.waiting} />}
      </section>

      <div class="actions">
        <button type="button" onClick={reload}>{strings.reload}</button>
      </div>
    </section>
  );
}

function Entry({ entry }: { entry: ProfileEntry }) {
  const item = catalogueItem(catalogue, entry.code);
  const share = entry.opportunities > 0 ? entry.errors / entry.opportunities : 0;
  const band = share >= 0.4 ? "weak" : share >= 0.15 ? "fair" : "good";
  return (
    <li class={`entry ${band}`}>
      <details>
        <summary>
          <span class="entry-title">
            {entry.measure === "indicative" && <span class="badge">{strings.indicativeBadge}</span>} {item.title}
          </span>
          <span class="entry-freq">{strings.frequency(entry.errors, entry.opportunities)}</span>
        </summary>
        <p class="muted small">
          {entry.code} · {strings.priority(entry.priority)}
        </p>
        <h4>{strings.whatItIs}</h4>
        <p>{item.error}</p>
        {entry.examples.length > 0 && (
          <>
            <h4>{strings.examplesTitle}</h4>
            <ul class="examples">
              {entry.examples.map((x, i) => <Example key={i} example={x} />)}
            </ul>
          </>
        )}
      </details>
    </li>
  );
}

function Example({ example }: { example: ErrorExample }) {
  const feature = strings.exampleFeature[example.expected];
  const text = example.text.replace("_", " ");
  if (feature) {
    return (
      <li>
        “{text}”: {feature}
      </li>
    );
  }
  return (
    <li>
      “{text}”: <span class="ipa">{strings.exampleExpected(example.expected)}</span>,{" "}
      {example.heard ? <span class="ipa weak">{strings.exampleHeard(example.heard)}</span> : strings.exampleUnclear}
      {example.score !== null && <span class="muted"> ({strings.exampleScore(example.score)})</span>}
    </li>
  );
}

function Waiting({ entries }: { entries: ProfileEntry[] }) {
  return (
    <ul class="waiting">
      {entries.map((e) => (
        <li key={e.code}>
          <span>{catalogueItem(catalogue, e.code).title}</span>
          <span class="muted small">{strings.soFar(e.opportunities, MIN_OPPORTUNITIES)}</span>
        </li>
      ))}
    </ul>
  );
}

function Failure(props: { state: Exclude<ProfileState, { kind: "loaded" }>; signIn: string; reload: () => void }) {
  const { state, signIn, reload } = props;
  const f = strings.profileFailure;
  const message =
    state.kind === "signed-out"
      ? f["signed-out"]
      : state.kind === "unreachable"
        ? f.unreachable
        : state.error === "storage_not_configured"
          ? f.notConfigured
          : f.server(state.status);
  return (
    <section class="card problem" role="alert">
      <h2>{strings.profileTitle}</h2>
      <p>{message}</p>
      <div class="actions">
        {state.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
        <button type="button" onClick={reload}>{strings.retry}</button>
      </div>
    </section>
  );
}
