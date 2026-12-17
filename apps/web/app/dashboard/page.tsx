"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Navigation, Footer } from "../../components/Shell";
import { CorePoster } from "../../components/landing/CognitionCore";
import { Icon } from "../../components/ui/Icon";
import { Skeleton } from "../../components/ui/Primitives";
import { apiFetch, SignInRequired } from "../../lib/api-client";
import s from "./Dashboard.module.css";

/**
 * Practice overview: the next action first, then measured numbers, then the
 * five most recent sessions.
 *
 * Everything here is computed from the session list the history page already
 * uses. A value that cannot be measured from that list is shown as unknown,
 * never as zero and never as an estimate. A failed request is not an empty
 * account, and is never presented as one.
 */

interface SessionSummary {
  sessionId: string;
  format?: "VOICE" | "CHAT";
  style?: "SUPPORTIVE" | "NEUTRAL" | "TOUGH" | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  remainingSeconds: number;
}

const PAGE = 50;
const mode = (session: SessionSummary) => (session.format === "CHAT" ? "Chat" : "Voice");
const style = (session: SessionSummary) => (session.style ? session.style[0] + session.style.slice(1).toLowerCase() : null);
const when = (iso: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

function practiced(sessions: SessionSummary[]): string | null {
  const timed = sessions.filter((session) => session.startedAt && session.endedAt);
  if (timed.length === 0) return null;
  const seconds = timed.reduce((sum, session) =>
    sum + Math.max(0, (Date.parse(session.endedAt ?? "") - Date.parse(session.startedAt ?? "")) / 1000), 0);
  if (seconds < 60) return "< 1 min";
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default function DashboardPage() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await apiFetch(`/v1/interview-sessions?limit=${PAGE}`);
      if (!response.ok) throw new Error(`Your sessions are unavailable (${response.status}).`);
      const page = (await response.json()) as { sessions: SessionSummary[]; nextCursor: string | null };
      setSessions(page.sessions);
      setPartial(Boolean(page.nextCursor));
    } catch (cause) {
      if (cause instanceof SignInRequired) { window.location.replace("/login?next=%2Fdashboard"); return; }
      setError(cause instanceof Error ? cause.message : "Your sessions are unavailable.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const list = sessions ?? [];
  const resumable = list.find((session) => !session.endedAt && session.remainingSeconds > 0);
  const completed = list.filter((session) => session.endedAt);
  const latest = completed[0];
  const time = practiced(completed);
  const pending = loading && !sessions;
  const failed = Boolean(error) && !sessions;

  return (
    <section className={s.page}>
      <Navigation />
      <header className={s.heading} data-enter>
        <h1>Dashboard</h1>
        {(resumable || failed) && <Link className="text-link" href="/start">New interview <Icon name="arrow" /></Link>}
      </header>

      <div className={s.grid}>
        {/* ── Feature: the one next action ─────────────────────────────── */}
        <article className={s.feature} data-card="feature" data-enter="1" aria-busy={pending} aria-labelledby="next-title">
          <div className={s.copy}>
            {pending ? (
              <>
                <span className="sr-only" id="next-title">Loading your next session…</span>
                <Skeleton height={14} width={120} />
                <Skeleton height={34} width="70%" />
                <Skeleton height={18} width="90%" />
                <Skeleton height={44} width={168} />
              </>
            ) : failed ? (
              <>
                <p className={s.kicker}>Resume status unavailable</p>
                <h2 id="next-title">Your sessions couldn’t be loaded</h2>
                <p role="alert">{error} We can’t tell whether an interview is waiting to be resumed. Nothing has been lost.</p>
                <div className="button-row">
                  <button className="primary-button" onClick={() => void load()}>Retry</button>
                </div>
              </>
            ) : resumable ? (
              <>
                <p className={s.kicker}><span className={s.live} aria-hidden />In progress</p>
                <h2 id="next-title">Continue interview</h2>
                <p>
                  {mode(resumable)}{style(resumable) ? ` · ${style(resumable)}` : ""} · about{" "}
                  <span className="mono">{Math.ceil(resumable.remainingSeconds / 60)}</span> min remaining
                </p>
                <div className="button-row">
                  <Link className="primary-button" href={`/interview/${resumable.sessionId}`}>Resume session <Icon name="arrow" /></Link>
                </div>
              </>
            ) : list.length === 0 ? (
              <>
                <p className={s.kicker}>Your next session</p>
                <h2 id="next-title">Start your first interview</h2>
                <p>Pick voice or chat, a problem, an interviewer style and a length. Setup takes under a minute, and the clock only starts in the room.</p>
                <div className="button-row">
                  <Link className="primary-button" href="/start">Set up an interview <Icon name="arrow" /></Link>
                </div>
              </>
            ) : (
              <>
                <p className={s.kicker}>Your next session</p>
                <h2 id="next-title">Start a new interview</h2>
                <p>Choose the format, problem, interviewer style and length. The clock only starts in the room.</p>
                <div className="button-row">
                  <Link className="primary-button" href="/start">New interview <Icon name="arrow" /></Link>
                </div>
              </>
            )}
          </div>
          <div className={s.art} data-spot aria-hidden="true">
            <div className={s.artGrid} data-grid />
            <div className={s.artCore}><CorePoster /></div>
            <i className={s.mark} /><i className={s.mark} />
          </div>
        </article>

        {/* ── Practice summary: measured, or marked unknown ─────────────── */}
        <section className={s.summary} data-enter="2" aria-labelledby="summary-title">
          <h2 id="summary-title">Practice summary</h2>
          <dl>
            <div>
              <dt>Completed sessions</dt>
              <dd className={`mono ${s.value}`}>{pending ? <Skeleton height={36} width={72} /> : sessions ? (partial ? `${completed.length}+` : completed.length) : "—"}</dd>
              <dd className={s.note}>
                {pending ? "Loading…"
                  : !sessions ? "Not loaded."
                    : partial ? `At least this many: counted in your ${list.length} most recent sessions.`
                      : "Interviews you finished."}
              </dd>
            </div>
            <div>
              <dt>Time practiced</dt>
              <dd className={`mono ${s.value}`}>{pending ? <Skeleton height={36} width={120} /> : sessions && time ? time : "—"}</dd>
              <dd className={s.note}>
                {pending ? "Loading…"
                  : !sessions ? "Not loaded."
                    : !time ? "Unknown until you complete an interview with a recorded start and end."
                      : partial ? `From your ${list.length} loaded sessions only; older ones are in History.`
                        : "Start to end of completed interviews."}
              </dd>
            </div>
          </dl>
          {latest && (
            <Link className="text-link" href={`/report/${latest.sessionId}`}>
              Open latest {latest.format === "CHAT" ? "conversation" : "report"} <Icon name="arrow" />
            </Link>
          )}
        </section>

        {/* ── Recent practice: a five-row ledger ───────────────────────── */}
        <section className={s.recent} data-enter="3" aria-labelledby="recent-title" aria-busy={pending}>
          <header>
            <h2 id="recent-title">Recent practice</h2>
            <Link className="text-link" href="/history">History <Icon name="arrow" /></Link>
          </header>
          {pending && (
            <div className={s.ledger}>
              <span className="sr-only">Loading recent practice…</span>
              {[0, 1, 2].map((row) => <div key={row} className={s.skeletonRow}><Skeleton height={18} width="34%" /><Skeleton height={18} width="22%" /></div>)}
            </div>
          )}
          {failed && (
            <p className={s.empty}>
              Recent practice couldn’t be loaded. <button className={s.inline} onClick={() => void load()}>Retry</button>
            </p>
          )}
          {sessions && list.length === 0 && (
            <p className={s.empty}>No interviews yet. Active and completed interviews will be listed here.</p>
          )}
          {sessions && list.length > 0 && (
            <ol className={s.ledger}>
              {list.slice(0, 5).map((session) => {
                const done = Boolean(session.endedAt);
                return (
                  <li key={session.sessionId} className={s.row}>
                    <span className={s.kind}>
                      <Icon name={session.format === "CHAT" ? "notes" : "mic"} />
                      <span>{mode(session)}{style(session) ? ` · ${style(session)}` : ""}</span>
                    </span>
                    <time className={s.date} dateTime={session.createdAt}>{when(session.createdAt)}</time>
                    <span className={s.state} data-done={done}>{done ? "Completed" : "In progress"}</span>
                    <Link className={s.action} href={done ? `/report/${session.sessionId}` : `/interview/${session.sessionId}`}>
                      {done ? (session.format === "CHAT" ? "View conversation" : "View report") : "Resume"} <Icon name="arrow" />
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
      <Footer />
    </section>
  );
}
