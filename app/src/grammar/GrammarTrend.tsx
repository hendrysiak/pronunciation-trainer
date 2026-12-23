import type { GrammarResponse, GrammarTrendRow } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import type { ApiResult } from "../api";
import { day, strings } from "../strings";
import { loadGrammar } from "./api";

/** The Grammar Profile over time, on the progress screen: the share of errors in each 4-week period, newest first. */
export function GrammarTrend({ apiUrl, signIn }: { apiUrl: string; signIn: string }) {
  const t = strings.grammar.trend;
  const [loaded, setLoaded] = useState<ApiResult<GrammarResponse> | "loading">("loading");
  const [load, setLoad] = useState(0);
  useEffect(() => {
    let live = true;
    setLoaded("loading");
    void loadGrammar(apiUrl).then((r) => live && setLoaded(r));
    return () => {
      live = false;
    };
  }, [apiUrl, load]);

  const trend = loaded !== "loading" && loaded.kind === "ok" ? loaded.body.trend : null;
  return (
    <section class="card">
      <h2>{t.title}</h2>
      {loaded === "loading" ? (
        <p aria-busy="true">{strings.grammar.loading}</p>
      ) : !trend ? (
        <>
          <p role="alert">{t.failed}</p>
          <div class="actions">
            {loaded.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
            <button type="button" onClick={() => setLoad((n) => n + 1)}>{strings.retry}</button>
          </div>
        </>
      ) : trend.periods.length === 0 ? (
        <p class="notice">{t.empty}</p>
      ) : (
        <>
          <p class="muted small">{t.intro}</p>
          {trend.periods.length === 1 && <p class="notice">{t.first}</p>}
          {/* Scrolls sideways on a phone; focusable so a keyboard can scroll it too. */}
          <div class="trend-table" role="region" aria-label={t.title} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{strings.trend.item}</th>
                  {[...trend.periods].reverse().map(({ from, to }, i) => (
                    <th key={to} scope="col">
                      {i === 0 ? t.now : t.until(day(to))}
                      <span class="muted small">{t.since(day(from))}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Row title={t.all} row={trend.total} />
                {trend.items.map((i) => <Row key={i.code} title={i.title} row={i} />)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Row({ title, row: { points, change } }: { title: string; row: GrammarTrendRow }) {
  const t = strings.trend;
  return (
    <tr>
      <th scope="row">{title}</th>
      {[...points].reverse().map(({ errors, opportunities, rate }, i) => (
        <td key={i}>
          {opportunities === 0 ? t.noData : rate === null ? <span class="muted">{t.counts(errors, opportunities)}</span> : `${Math.round(rate * 100)}%`}
          {i === 0 && change && (
            <span class={`change ${change}`}>
              <span aria-hidden="true">{t.mark[change]}</span> {t.change[change]}
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}
