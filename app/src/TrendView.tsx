import type { TrendRow, TrendSeries } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { day, strings } from "./strings";

/** Every completed diagnosis next to the others: error rates against the Baseline, the new text, Whisper and the two answers. */
export function TrendView({ trend, onBack }: { trend: TrendSeries[]; onBack: () => void }) {
  const t = strings.trend;
  return (
    <section class="card">
      <div class="diagnosis-head">
        <h2>{t.title}</h2>
        <button type="button" onClick={onBack}>{t.back}</button>
      </div>
      <p class="muted small">{t.intro}</p>
      {trend.map((series) => (
        <Series key={series.passageVersion} series={series} titled={trend.length > 1} />
      ))}
    </section>
  );
}

function Series({ series, titled }: { series: TrendSeries; titled: boolean }) {
  const t = strings.trend;
  const hard = series.items.filter((i) => i.measure === "hard");
  const indicative = series.items.filter((i) => i.measure === "indicative");
  const later = series.diagnoses.some((d) => d.role === "later");
  return (
    <>
      {titled && (
        <>
          <h3>{t.passage(series.passageVersion)}</h3>
          <p class="muted small">{t.newVersion}</p>
        </>
      )}
      {!later && <p class="notice">{series.baselineComplete ? t.noLater : t.noBaseline}</p>}

      <h3>{t.itemsTitle}</h3>
      <Table series={series} label={t.itemsTitle}>
        {hard.map((i) => <Row key={i.code} title={i.title} row={i} baseline={series.baselineComplete} />)}
      </Table>

      <h3>{t.freshTitle}</h3>
      <p class="muted small">{t.freshIntro}</p>
      <Table series={series} label={t.freshTitle}>
        <Row title={t.fresh} row={series.fresh} baseline={series.baselineComplete} />
        <Row title={t.whisper} row={series.whisper} baseline={series.baselineComplete} />
      </Table>

      <h3>{t.answersTitle}</h3>
      <Table series={series} label={t.answersTitle} withBaseline={false}>
        <tr>
          <th scope="row">{t.repeat}</th>
          {newestFirst(series.diagnoses).map((d) => (
            <td key={d.id}>{d.answers ? strings.diagnosis.repeatOptions[d.answers.repeatRequests] : t.noData}</td>
          ))}
        </tr>
        <tr>
          <th scope="row">{t.confidence}</th>
          {newestFirst(series.diagnoses).map((d) => <td key={d.id}>{d.answers?.confidence ?? t.noData}</td>)}
        </tr>
      </Table>

      {indicative.length > 0 && (
        <section class="indicative">
          <h3>
            {t.indicativeTitle} <span class="badge">{strings.indicativeBadge}</span>
          </h3>
          <p class="muted small">{strings.indicativeIntro}</p>
          <Table series={series} label={t.indicativeTitle}>
            {indicative.map((i) => <Row key={i.code} title={i.title} row={i} baseline={series.baselineComplete} />)}
          </Table>
        </section>
      )}
    </>
  );
}

function Table(props: { series: TrendSeries; label: string; withBaseline?: boolean; children: ComponentChildren }) {
  const { series, label, withBaseline = true, children } = props;
  const t = strings.trend;
  return (
    // Scrolls sideways on a phone; focusable so a keyboard can scroll it too.
    <div class="trend-table" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">{withBaseline ? t.item : ""}</th>
            {withBaseline && series.baselineComplete && <th scope="col">{t.baseline}</th>}
            {newestFirst(series.diagnoses).map((d) => (
              <th key={d.id} scope="col">
                {day(d.day)}
                <span class="muted small">{t.role[d.role]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Row({ title, row, baseline }: { title: string; row: TrendRow; baseline: boolean }) {
  const t = strings.trend;
  return (
    <tr>
      <th scope="row">{title}</th>
      {baseline && (
        <td>
          {row.band ? percent(row.band.rate) : t.noData}
          {row.band && <span class="muted small" title={t.noiseTitle(points(row.band.noise))}>±{points(row.band.noise)}</span>}
        </td>
      )}
      {newestFirst(row.points).map((p, i) => (
        <td key={i}>
          {!p ? t.noData : p.rate === null ? <span class="muted">{t.counts(p.errors, p.opportunities)}</span> : percent(p.rate)}
          {p?.change && (
            <span class={`change ${p.change}`}>
              <span aria-hidden="true">{t.mark[p.change]}</span> {t.change[p.change]}
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}

/** Next to the Baseline, so the latest result shows on a phone without scrolling sideways. */
function newestFirst<T>(list: readonly T[]): T[] {
  return [...list].reverse();
}

function points(share: number): number {
  return Math.round(share * 100);
}

function percent(rate: number): string {
  return `${points(rate)}%`;
}
