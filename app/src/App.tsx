import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ScoreTest } from "./ScoreTest";
import { createAzureScorer } from "./scoring/azure-scorer";
import { createTokenSource } from "./scoring/azure-token";
import type { Scorer } from "./scoring/scorer";
import { loadSession, loginUrl, type SessionState } from "./session";
import { strings } from "./strings";

export function App({ apiUrl }: { apiUrl: string | undefined }) {
  const [state, setState] = useState<SessionState | "loading">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!apiUrl) return;
    let live = true;
    setState("loading");
    loadSession(apiUrl)
      .catch((): SessionState => ({ kind: "unreachable" }))
      .then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [apiUrl, attempt]);

  const retry = () => setAttempt((n) => n + 1);
  const scorer = useMemo(() => (apiUrl ? createAzureScorer(createTokenSource(apiUrl)) : null), [apiUrl]);

  return (
    <main>
      <h1>{strings.appName}</h1>
      {!apiUrl ? (
        <p role="alert">{strings.notConfigured}</p>
      ) : state === "loading" ? (
        <p aria-busy="true">{strings.loading}</p>
      ) : (
        <Status state={state} signIn={loginUrl(apiUrl)} retry={retry} scorer={scorer} />
      )}
    </main>
  );
}

function Status(props: { state: SessionState; signIn: string; retry: () => void; scorer: Scorer | null }) {
  const { state, signIn, retry, scorer } = props;
  switch (state.kind) {
    case "signed-in":
      return (
        <>
          <section class="card ok">
            <p>{strings.signedInAs(state.session.email)}</p>
            <p class="muted">{strings.learnerId(state.session.learnerId)}</p>
          </section>
          {scorer && <ScoreTest scorer={scorer} signIn={signIn} />}
        </>
      );
    case "signed-out":
      return (
        <Problem title={strings.signedOutTitle} body={strings.signedOutBody}>
          <a class="button" href={signIn}>{strings.signIn}</a>
        </Problem>
      );
    case "unreachable": {
      const offline = !navigator.onLine;
      return (
        <Problem
          title={offline ? strings.offlineTitle : strings.unreachableTitle}
          body={offline ? strings.offlineBody : strings.unreachableBody}
        >
          {!offline && <a class="button" href={signIn}>{strings.signIn}</a>}
          <button type="button" onClick={retry}>{strings.retry}</button>
        </Problem>
      );
    }
    case "error":
      return (
        <Problem title={strings.errorTitle} body={strings.errorBody(state.status)}>
          <button type="button" onClick={retry}>{strings.retry}</button>
        </Problem>
      );
  }
}

function Problem(props: { title: string; body: string; children: ComponentChildren }) {
  return (
    <section class="card problem" role="alert">
      <h2>{props.title}</h2>
      <p>{props.body}</p>
      <div class="actions">{props.children}</div>
    </section>
  );
}
