"use client";
import styles from "../Screens.module.css";
import { Navigation, Footer } from "../../components/Shell";
import { useCallback, useEffect, useRef, useState } from "react";
import { Skeleton } from "../../components/ui/Primitives";
import { usePreferences } from "../../components/Preferences";
import { Icon } from "../../components/ui/Icon";
import { apiFetch, SignInRequired } from "../../lib/api-client";

interface SessionSummary {
  kind?: "CODING" | "BEHAVIORAL";
  format?: "VOICE" | "CHAT";
  sessionId: string;
  style?: "SUPPORTIVE" | "NEUTRAL" | "TOUGH" | null;
  state: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  expectedSeconds: number;
  remainingSeconds: number;
}

interface SessionPage {
  sessions: SessionSummary[];
  nextCursor: string | null;
}

export default function HistoryPage() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const deletionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { announce } = usePreferences();
  useEffect(
    () => () => {
      if (deletionTimer.current) clearTimeout(deletionTimer.current);
    },
    [],
  );
  function queueDelete(sessionId: string) {
    if (deletionTimer.current) clearTimeout(deletionTimer.current);
    setPendingDelete(sessionId);
    announce("Interview queued for deletion. Undo within five seconds.", 2);
    deletionTimer.current = setTimeout(() => {
      setPendingDelete(null);
      void remove(sessionId);
    }, 5000);
  }
  function undoDelete() {
    if (deletionTimer.current) clearTimeout(deletionTimer.current);
    setPendingDelete(null);
    announce("Deletion cancelled", 2);
  }

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        limit: "20",
        ...(next ? { cursor: next } : {}),
      });
      const response = await apiFetch(`/v1/interview-sessions?${query}`);
      if (!response.ok)
        throw new Error(`History is unavailable (${response.status}).`);
      const page = (await response.json()) as SessionPage;
      setSessions((current) =>
        next ? [...current, ...page.sessions] : page.sessions,
      );
      setCursor(page.nextCursor);
    } catch (cause) {
      if (cause instanceof SignInRequired) {
        window.location.replace("/login?next=%2Fhistory");
        return;
      }
      setError(
        cause instanceof Error ? cause.message : "History is unavailable.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function download(sessionId: string) {
    setBusyId(sessionId);
    setError(null);
    try {
      const response = await apiFetch(
        `/v1/privacy/sessions/${sessionId}/export`,
      );
      if (!response.ok) throw new Error(`Export failed (${response.status}).`);
      const data: unknown = await response.json();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `master-leeter-${sessionId.slice(0, 8)}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      if (cause instanceof SignInRequired)
        window.location.replace("/login?next=%2Fhistory");
      else setError(cause instanceof Error ? cause.message : "Export failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(sessionId: string) {
    setBusyId(sessionId);
    setError(null);
    try {
      const response = await apiFetch(`/v1/privacy/sessions/${sessionId}`, {
        method: "DELETE",
      });
      const receipt = (await response.json().catch(() => ({}))) as {
        unreachable?: string[];
        error?: string;
      };
      if (!response.ok)
        throw new Error(
          receipt.error ?? `Deletion failed (${response.status}).`,
        );
      setSessions((current) =>
        current.filter((session) => session.sessionId !== sessionId),
      );
      if (receipt.unreachable?.length)
        setError(
          "The interview was hidden, but some deletion systems could not be reached. Contact support with the session reference.",
        );
    } catch (cause) {
      if (cause instanceof SignInRequired)
        window.location.replace("/login?next=%2Fhistory");
      else
        setError(cause instanceof Error ? cause.message : "Deletion failed.");
    } finally {
      setBusyId(null);
    }
  }

  // Real month groups, in the order the API returned the sessions.
  const monthOf = (iso: string) => new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(iso));
  const groups: Array<{ month: string; sessions: SessionSummary[] }> = [];
  for (const session of sessions) {
    const month = monthOf(session.createdAt);
    const group = groups.at(-1);
    if (group && group.month === month) group.sessions.push(session);
    else groups.push({ month, sessions: [session] });
  }
  const day = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
  const hour = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

  return (
    <section className={styles.page}>
      <Navigation />
      <header className={styles.head} data-enter>
        <div>
          <h1>History</h1>
          <p>Every interview on this account. Export or delete any of them here.</p>
        </div>
        <a className="primary-button" href="/start">
          New interview <Icon name="arrow" />
        </a>
      </header>

      {pendingDelete && (
        <div className={styles.notice} role="status">
          <span>This interview will be permanently deleted in five seconds.</span>
          <button className="secondary-button" onClick={undoDelete}>
            Undo deletion
          </button>
        </div>
      )}

      <section aria-busy={loading} aria-label="Interview history">
        {error && (
          <div className="error-banner" role="alert" style={{ marginBottom: 16 }}>
            {error}{" "}
            {sessions.length === 0 && (
              <button className="secondary-button" onClick={() => void load()}>
                Retry
              </button>
            )}
          </div>
        )}
        {!loading && sessions.length === 0 && !error && (
          <div className={styles.state}>
            <h2>No interviews yet.</h2>
            <p>Your active and completed interviews will appear here.</p>
            <div className="button-row">
              <a className="secondary-button" href="/start">
                Set up your first interview
              </a>
            </div>
          </div>
        )}

        <div className={styles.months}>
          {groups.map((group) => (
            <section key={group.month} className={styles.month} aria-label={group.month}>
              <h2>{group.month}</h2>
              <ol className={styles.ledger}>
                {group.sessions.map((session) => {
                  const completed = Boolean(session.endedAt);
                  const reference = session.sessionId.slice(0, 8).toUpperCase();
                  const queued = pendingDelete === session.sessionId;
                  const working = busyId === session.sessionId;
                  const created = new Date(session.createdAt);
                  return (
                    <li key={session.sessionId} className={styles.entry} data-pending={queued || working} aria-busy={working}>
                      <time className={styles.entryDate} dateTime={session.createdAt}>
                        {day.format(created)} <span>{hour.format(created)}</span>
                      </time>
                      <span className={styles.entryKind}>
                        <Icon name={session.format === "CHAT" ? "notes" : "mic"} />
                        <span>
                          {session.kind === "BEHAVIORAL" ? "Behavioral · " : ""}{session.format === "CHAT" ? "Chat" : "Voice"} interview
                          {session.style ? ` · ${session.style.toLowerCase()}` : ""}
                        </span>
                      </span>
                      <span className={styles.entryState} data-active={!completed}>
                        <strong>{queued ? "Queued for deletion" : working ? "Working…" : completed ? "Completed" : "In progress"}</strong>
                        <span>
                          {completed
                            ? session.format === "CHAT" ? "Conversation saved" : "Report ready or processing"
                            : `${Math.ceil(session.remainingSeconds / 60)} min remaining`}{" "}
                          · <span className={styles.ref}>{reference}</span>
                        </span>
                      </span>
                      <span className={styles.entryActions}>
                        <button
                          aria-label={`Export interview ${reference}`}
                          disabled={working}
                          onClick={() => void download(session.sessionId)}
                        >
                          Export
                        </button>
                        {completed && (
                          <button
                            data-danger
                            aria-label={`Delete interview ${reference}`}
                            disabled={working || queued}
                            onClick={() => queueDelete(session.sessionId)}
                          >
                            Delete
                          </button>
                        )}
                        <a href={completed ? `/report/${session.sessionId}` : `/interview/${session.sessionId}`}>
                          {completed ? session.format === "CHAT" ? "View conversation" : "View report" : "Resume"} <Icon name="arrow" />
                        </a>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
        {loading && (
          <div className={styles.loadingRows}>
            <span className="sr-only">Loading interview history…</span>
            {[0, 1, 2].map((row) => (
              <div key={row}>
                <Skeleton height={18} width="38%" />
                <Skeleton height={18} width="20%" />
              </div>
            ))}
          </div>
        )}
      </section>
      {cursor && !loading && (
        <button className={`secondary-button ${styles.more}`} onClick={() => void load(cursor)}>
          Load older interviews
        </button>
      )}
      <Footer />
    </section>
  );
}
