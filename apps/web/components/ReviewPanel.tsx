"use client";

import { useEffect, useState } from "react";
import type { ReviewTurn, TranscriptEntry } from "@master-leeter/contracts";
import { roomApi } from "../lib/room-client";
import { Button } from "./ui/Primitives";
import s from "./ReviewPanel.module.css";

/**
 * After the interview: the full transcript, and a professor you can ask about it.
 *
 * The professor teaches from what happened; it does not score. Nothing here is
 * available while an interview is live.
 */
export function ReviewPanel({ sessionId }: { sessionId: string }) {
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [turns, setTurns] = useState<ReviewTurn[]>([]);
  const [available, setAvailable] = useState(false);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    roomApi.review(sessionId)
      .then((data) => { setTranscript(data.transcript); setTurns(data.turns); setAvailable(data.available); })
      .catch(() => { /* the report above still stands on its own */ });
  }, [sessionId]);

  async function ask(text: string) {
    setBusy(true); setError(null);
    try {
      const data = await roomApi.ask(sessionId, crypto.randomUUID(), text);
      setTurns(data.turns);
      if (text) setQuestion("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The review could not be generated."); }
    finally { setBusy(false); }
  }

  if (!transcript.length && !available) return null;
  return (
    <>
      {available && (
        <section className={s.review} aria-labelledby="professor">
          <h2 id="professor">Review with a professor</h2>
          <p className={s.help}>A teaching conversation about this interview: what worked, where the reasoning slipped, and a strong solution. It does not change your scores.</p>
          {turns.length > 0 && (
            <ol className={s.thread}>
              {turns.map((turn) => (
                <li key={turn.requestId} className={s.turn}>
                  {turn.question && <p className={s.question}><small>You asked</small>{turn.question}</p>}
                  <p className={s.reply}>{turn.reply}</p>
                </li>
              ))}
            </ol>
          )}
          {error && <p role="alert" className={s.error}>{error}</p>}
          {turns.length === 0 ? (
            <div><Button variant="primary" loading={busy} busyLabel="Preparing the debrief…" onClick={() => void ask("")}>Get the debrief</Button></div>
          ) : (
            <form className={s.ask} onSubmit={(event) => { event.preventDefault(); if (question.trim() && !busy) void ask(question.trim()); }}>
              <label htmlFor="professor-question">Ask about this interview</label>
              <input id="professor-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={4_000} />
              <Button type="submit" loading={busy} busyLabel="Asking…" disabled={!question.trim()}>Ask</Button>
            </form>
          )}
        </section>
      )}
      {transcript.length > 0 && (
        <details className={s.transcriptPanel}>
          <summary><h2>Transcript</h2><small>{transcript.length} turns</small></summary>
          <ol className={s.transcript}>
            {transcript.map((entry) => (
              <li key={entry.seq} data-speaker={entry.speaker}>
                <small>{entry.speaker === "INTERVIEWER" ? "Interviewer" : "You"}</small>
                <p>{entry.text}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
