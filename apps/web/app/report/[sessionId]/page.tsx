"use client";
import styles from "../../Screens.module.css";
import { Navigation, Footer } from "../../../components/Shell";
import { DIMENSION_LABELS, relativeTime } from "../../../lib/report";

import { use, useCallback, useEffect, useState } from "react";
import { DimensionCard } from "../../../components/DimensionCard";
import type { IndependentGrade, SessionReport } from "../../../lib/report";
import { apiFetch } from "../../../lib/api-client";
import { ReviewPanel } from "../../../components/ReviewPanel";
import { Icon } from "../../../components/ui/Icon";

/**
 * Post-session report: an annotated technical review.
 *
 * Shown only after the live round is over. Detailed coaching during the
 * interview would contaminate the thing being measured, which is why the
 * interviewer wraps up without feedback and this page exists separately.
 *
 * Two presentation rules the design report is firm about:
 *
 *   - Every score shows its evidence, expanded, not hidden behind a click.
 *   - Nothing here infers personality, aptitude, or employability. The rubric
 *     scores observable interview behaviour, and the copy says so plainly.
 *
 * The behaviour estimate, solution quality and interview reasoning are three
 * independent estimates. They are never combined, and none is a test result.
 */

const POLL_MS = 1500;

type State =
  | { kind: "loading" }
  | { kind: "pending"; status: string }
  | { kind: "ready"; report: SessionReport }
  | { kind: "error"; message: string };

export default function ReportPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);
  const [state, setState] = useState<State>({ kind: "loading" });

  const fetchReport = useCallback(async (): Promise<boolean> => {
    try {
      const res = await apiFetch(`/v1/interview-sessions/${sessionId}/report`);

      if (res.status === 202) {
        const body = await res.json();
        setState({ kind: "pending", status: body.status ?? "QUEUED" });
        return false;
      }
      if (res.status === 404) {
        setState({
          kind: "error",
          message: "This session has not been evaluated yet.",
        });
        return true;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setState({
          kind: "error",
          message: body.error ?? `Report failed (${res.status})`,
        });
        return true;
      }

      const body = await res.json();
      setState({ kind: "ready", report: body.report });
      return true;
    } catch {
      setState({ kind: "error", message: "Could not reach the API." });
      return true;
    }
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;

    // Evaluation is a queue job, so the endpoint answers 202 until it lands.
    // Poll rather than treating in-flight as an error.
    const tick = async () => {
      if (cancelled) return;
      const done = await fetchReport();
      if (!done && !cancelled) setTimeout(tick, POLL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
    };
  }, [fetchReport]);

  if (state.kind === "loading" || state.kind === "pending") {
    // Only what the server reports: not answered yet, queued, or running.
    const running = state.kind === "pending" && state.status === "RUNNING";
    const queued = state.kind === "pending" && !running;
    return (
      <Shell>
        <div className={styles.state} aria-busy="true">
          <h1>{running ? "Working through the session…" : "Preparing your report…"}</h1>
          <ol className={styles.steps} aria-label="Report progress">
            <li data-step={running ? "done" : queued ? "current" : undefined}>Preparing</li>
            <li data-step={running ? "current" : undefined}>Working through the session</li>
          </ol>
          <p>
            There is no time estimate. You can leave this page and return from
            History when the report is ready.
          </p>
          <div className="button-row">
            <a className="secondary-button" href="/history">
              Open history
            </a>
          </div>
        </div>
      </Shell>
    );
  }

  if (state.kind === "error") {
    return (
      <Shell>
        <div className={styles.state}>
          <h1>Your report is unavailable.</h1>
          <p role="alert">{state.message}</p>
          <div className="button-row">
            <button className="primary-button" onClick={() => void fetchReport()}>
              Retry report
            </button>
            <a className="secondary-button" href="/history">
              Open history
            </a>
          </div>
        </div>
      </Shell>
    );
  }

  const { report } = state;
  if (report.rubricId === "rubric-behavioral-v1") {
    return (
      <Shell>
        <header className={styles.head}>
          <h1>Behavioral interview debrief</h1>
          <a className="text-link" href="/start?mode=behavioral">Practice again <Icon name="arrow" /></a>
        </header>
        <Panel title="Your answers">
          {report.transcriptGrade
            ? <GradeCard title="Behavioral feedback" grade={report.transcriptGrade} />
            : <p>There wasn’t enough material for personalized feedback.</p>}
        </Panel>
        <Panel title="Practice next">
          <p>{report.drills.communication}</p>
          <ul className={styles.plain}>
            <li>Did you explain what you owned and which decisions you made?</li>
            <li>What evidence shows the impact of your work?</li>
            <li>What would you change if you faced the same situation again?</li>
          </ul>
        </Panel>
        <ReviewPanel sessionId={sessionId} />
      </Shell>
    );
  }
  const startedAt =
    report.dimensions
      .flatMap((d) => d.evidence)
      .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
      .at(0)?.occurredAt ??
    report.generatedAt;
  const ranked = [...report.dimensions].sort((a, b) => b.score - a.score);
  // "Supported" means there is captured evidence behind the estimate.
  const strongest = ranked.find((d) => d.evidence.length > 0);
  const focus = ranked.at(-1);
  const timeline = [
    ...new Map(
      report.dimensions.flatMap((d) => d.evidence).map((e) => [e.seq, e]),
    ).values(),
  ].sort((a, b) => a.seq - b.seq);
  const probes = report.probesAsked.length;
  const hints = report.hintsUsed.length;
  const interventions = probes + hints;
  const name = (dimension: string) => DIMENSION_LABELS[dimension] ?? dimension.replaceAll("_", " ");
  const grades: Array<[string, IndependentGrade]> = [];
  if (report.solutionGrade) grades.push(["Solution quality", report.solutionGrade]);
  if (report.transcriptGrade) grades.push(["Interview reasoning", report.transcriptGrade]);

  return (
    <Shell>
      <header className={styles.head} data-enter>
        <div>
          <h1>Interview debrief</h1>
          <p>
            Estimated feedback on observable practice behavior: what you asked,
            wrote, and said. It is evidence for your next session, not a
            prediction of an employer’s decision.
          </p>
        </div>
        <a className="text-link" href="/start">
          New interview <Icon name="arrow" />
        </a>
      </header>

      <p className={styles.meta}>
        <span>Session {sessionId.slice(0, 8).toUpperCase()}</span>
        <span>{report.dimensions.length} rubric dimensions</span>
        <span>
          {interventions} intervention{interventions === 1 ? "" : "s"} ({probes} probe{probes === 1 ? "" : "s"},{" "}
          {hints === 0 ? "no hints" : `${hints} hint${hints === 1 ? "" : "s"}`})
        </span>
        <span>
          {report.rubricId} · v{report.rubricVersion}
        </span>
      </p>

      <section className={styles.callouts} aria-label="Session highlights">
        <article className={styles.callout} data-tone="positive">
          <span>Strongest supported observation</span>
          <h2>{strongest ? name(strongest.dimension) : "Not enough evidence"}</h2>
          <p>
            {strongest
              ? strongest.rationale
              : "No estimate has captured evidence behind it, so none is singled out as a strength."}
          </p>
          {strongest && (
            <div className={styles.anchors}>
              <span>{strongest.score.toFixed(1)} / 4 · estimate</span>
              {strongest.evidence.map((moment) => (
                <a key={moment.seq} href={`#ev-${moment.seq}`} aria-label={`Evidence at ${relativeTime(moment.occurredAt, startedAt)}`}>
                  {relativeTime(moment.occurredAt, startedAt)}
                </a>
              ))}
            </div>
          )}
        </article>
        <article className={styles.callout} data-tone="focus">
          <span>Best next focus</span>
          <h2>{focus ? name(focus.dimension) : "Gather more evidence"}</h2>
          <p>{focus ? focus.rationale : "Complete another interview to get a focus."}</p>
          {focus && (
            <div className={styles.anchors}>
              <span>{focus.score.toFixed(1)} / 4 · estimate</span>
              {focus.evidence.length === 0 && <span className={styles.muted}>no captured evidence</span>}
              {focus.evidence.map((moment) => (
                <a key={moment.seq} href={`#ev-${moment.seq}`} aria-label={`Evidence at ${relativeTime(moment.occurredAt, startedAt)}`}>
                  {relativeTime(moment.occurredAt, startedAt)}
                </a>
              ))}
            </div>
          )}
        </article>
      </section>

      <Panel title="What happened">
        <p className={styles.lede}>
          Captured evidence, in session order. Times are measured from the first
          captured evidence, not the interview start.
        </p>
        {timeline.length > 0 ? (
          <ol className={styles.timeline}>
            {timeline.map((e) => (
              <li key={e.seq} id={`ev-${e.seq}`}>
                <span className={styles.time}>{relativeTime(e.occurredAt, startedAt)}</span>
                <blockquote>{e.summary}</blockquote>
                <cite>
                  Event {e.seq}
                  {e.codeRevision !== undefined ? ` · code revision ${e.codeRevision}` : ""}
                </cite>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.muted}>
            No evidence moments are available. Treat estimates as weak signals.
          </p>
        )}
      </Panel>

      <Panel title="Rubric">
        <p className={styles.lede}>
          Each row is a model estimate out of 4, with the evidence it rests on.
          Timestamps link to the moment above.
        </p>
        <div className={styles.rubric}>
          {report.dimensions.map((d) => (
            <DimensionCard key={d.dimension} dimension={d} startedAt={startedAt} />
          ))}
        </div>
      </Panel>

      {report.missedOpportunities.length > 0 && (
        <Panel title="Missed opportunities">
          <ul className={styles.plain}>
            {report.missedOpportunities.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Grades">
        <div className={styles.behavior}>
          <span className={styles.gradeScore}>
            {report.overall.toFixed(2)}
            <small> / 4</small>
          </span>
          <div>
            <strong>Behavior estimate</strong>
            <p>
              Model estimate of observed behavior. Read the evidence above
              alongside this number.
              {hints > 0 && ` Hints used: ${report.hintsUsed.map((l) => `L${l}`).join(", ")}.`}
            </p>
          </div>
        </div>
        {grades.length > 0 && (
          <>
            <p className={styles.lede} style={{ marginTop: 24 }}>
              Solution quality and interview reasoning are graded independently
              and are never combined into one score. Neither is a test result.
            </p>
            <div className={styles.grades} data-count={grades.length} role="group" aria-label="Independent grader results">
              {grades.map(([title, grade]) => (
                <GradeCard key={title} title={title} grade={grade} />
              ))}
            </div>
          </>
        )}
      </Panel>

      <Panel title="Practice next">
        <dl className={styles.drills}>
          {(
            [
              ["Communication", report.drills.communication],
              ["Algorithmic", report.drills.algorithmic],
              ["Testing", report.drills.testing],
            ] as const
          ).map(([label, drill]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{drill}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <ReviewPanel sessionId={sessionId} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section className={`${styles.page} ${styles.narrow}`}>
      <Navigation />
      {children}
      <Footer />
    </section>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function GradeCard({
  title,
  grade,
}: {
  title: string;
  grade: IndependentGrade;
}) {
  return (
    <article className={styles.grade}>
      <header>
        <h3>{title}</h3>
        <span className={styles.gradeScore}>
          {grade.score === null ? "—" : Math.round(grade.score)}
          <small> / 100</small>
        </span>
      </header>
      <span className={styles.estimate}>
        Model estimate ·{" "}
        {grade.status === "SCORED"
          ? `confidence ${Math.round(grade.confidence * 100)}%`
          : "insufficient evidence"}
      </span>
      <p>{grade.summary}</p>
      {grade.dimensions.length > 0 && (
        <dl className={styles.gradeRows}>
          {grade.dimensions.map((dimension) => (
            <div key={dimension.key}>
              <dt>{dimension.key.replace(/([A-Z])/g, " $1").toLowerCase()}</dt>
              <dd>{dimension.score === null ? "—" : Math.round(dimension.score)}</dd>
            </div>
          ))}
        </dl>
      )}
      {(grade.strengths.length > 0 || grade.improvements.length > 0) && (
        <div className={styles.feedback}>
          <div>
            <strong>Supported strengths</strong>
            <ul>
              {grade.strengths.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <strong>Next improvements</strong>
            <ul>
              {grade.improvements.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {grade.evidence.length > 0 && (
        <ul className={styles.gradeEvidence}>
          {grade.evidence.map((item) => (
            <li key={`${item.seq}:${item.claim}`}>
              <span className="mono">#{item.seq}</span> {item.claim}
              {item.quote ? <q>{item.quote}</q> : null}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
