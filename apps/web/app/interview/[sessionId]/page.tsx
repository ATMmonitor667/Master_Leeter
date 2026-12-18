"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CueKind, RoomSnapshot, RunReport, Speaker } from "@master-leeter/contracts";
import { CodeEditor, type EditorStatus } from "../../../components/CodeEditor";
import { Brand } from "../../../components/Shell";
import { ThemeToggle } from "../../../components/Preferences";
import { InterviewerSignal, type SignalState } from "../../../components/signal/InterviewerSignal";
import { Button, Dialog, TabPanel, Tabs } from "../../../components/ui/Primitives";
import { Icon } from "../../../components/ui/Icon";
import { SignInRequired } from "../../../lib/api-client";
import { LiveSession, type LiveState } from "../../../lib/live/live-session";
import { roomApi, RoomError } from "../../../lib/room-client";
import s from "./Room.module.css";

/**
 * The interview room. One room for both formats:
 *
 *   left rail   voice: the interviewer signal, live captions, transcript
 *               chat:  message thread and composer
 *   right       problem, code editor (the largest surface), tests and notes
 *
 * In a voice interview the browser talks straight to the realtime model; this
 * page only renders what that conversation reports. Nothing here decides
 * whether the interviewer speaks, and no presentation delays or changes state.
 */

interface Line { id: string; speaker: Speaker; text: string; pending?: boolean }

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const BOTTOM_TABS = [{ id: "tests", label: "Tests" }, { id: "notes", label: "Notes" }] as const;
type BottomTab = (typeof BOTTOM_TABS)[number]["id"];
/** How close to the end of the transcript still counts as following it. */
const FOLLOW_PX = 48;

export default function InterviewRoom({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const revision = useRef(0);
  /** The highest revision the API has acknowledged storing (snapshot, a run, or a chat turn). */
  const [savedRevision, setSavedRevision] = useState(0);
  const [notes, setNotes] = useState("");
  const [run, setRun] = useState<RunReport | null>(null);
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [started, setStarted] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showProblem, setShowProblem] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>("tests");
  const [bottomOpen, setBottomOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<"talk" | "code">("talk");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [debug, setDebug] = useState(false);

  // Voice
  const live = useRef<LiveSession | null>(null);
  const [voice, setVoice] = useState<LiveState | null>(null);
  const [typeInVoice, setTypeInVoice] = useState(false);
  // Chat
  const [thread, setThread] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const retryTurn = useRef<{ requestId: string; text: string; cue?: CueKind } | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const sentRevision = useRef(-1);

  const fail = useCallback((error: unknown) => {
    if (error instanceof SignInRequired) {
      window.location.assign(`/login?next=${encodeURIComponent(`/interview/${sessionId}`)}`);
      return "";
    }
    return error instanceof Error ? error.message : "Something went wrong. Please retry.";
  }, [sessionId]);

  // ── Load / restore ────────────────────────────────────────────────────
  useEffect(() => {
    setDebug(new URLSearchParams(window.location.search).get("debug") === "1");
    let active = true;
    roomApi.snapshot(sessionId).then((snapshot) => {
      if (!active) return;
      if (snapshot.ended) { window.location.replace(`/report/${sessionId}`); return; }
      setRoom(snapshot);
      setCode(snapshot.code?.text ?? snapshot.problem?.starterCode ?? "");
      revision.current = snapshot.code?.revision ?? 0;
      sentRevision.current = snapshot.code?.revision ?? -1;
      setSavedRevision(snapshot.code?.revision ?? 0);
      setNotes(snapshot.notes);
      setRun(snapshot.lastRun);
      setRemaining(snapshot.remainingSeconds);
      setStarted(snapshot.started);
      setHintsUsed(snapshot.hintsUsed);
      const lines = snapshot.transcript.map((t) => ({ id: `s${t.seq}`, speaker: t.speaker, text: t.text }));
      if (snapshot.format === "CHAT") {
        setThread(lines);
        setShowProblem(true);
      }
      else {
        try { setShowProblem(localStorage.getItem("ml-oral-only") !== "1"); } catch { /* default on */ }
        const session = new LiveSession({
          mint: (handle) => roomApi.mint(sessionId, handle),
          upload: (events) => roomApi.upload(sessionId, events),
          reactToRuns: snapshot.style === "SUPPORTIVE",
          initialLines: lines,
          started: snapshot.started,
        });
        live.current = session;
        session.subscribe(setVoice);
        if (snapshot.code) session.setCode(snapshot.code.revision, snapshot.code.text);
      }
    }).catch((error) => { if (active) setLoadError(fail(error) || null); });
    return () => { active = false; live.current?.dispose(); live.current = null; };
  }, [sessionId, fail]);

  const isVoice = room?.format === "VOICE";
  const behavioral = room?.kind === "BEHAVIORAL";
  const voiceStarted = voice?.started ?? false;
  const liveStarted = isVoice ? voiceStarted : started;

  // ── Clock and time cues ───────────────────────────────────────────────
  const cued = useRef({ five: false, wrap: false, ended: false });
  useEffect(() => {
    if (!liveStarted || !room) return;
    const timer = setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1_000);
    return () => clearInterval(timer);
  }, [liveStarted, room]);

  const sendCue = useCallback((kind: CueKind, n?: number) => {
    if (!room) return;
    if (room.format === "VOICE") live.current?.cue(kind, n);
    else void chatTurn("", kind);
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!liveStarted || !room || room.expectedSeconds < 600) return;
    if (remaining <= 300 && remaining > 240 && !cued.current.five) { cued.current.five = true; sendCue("TIME", 5); }
    if (remaining <= 45 && remaining > 0 && !cued.current.wrap) { cued.current.wrap = true; sendCue("TIME", 0); }
    if (remaining === 0 && !cued.current.ended) { cued.current.ended = true; void finish(); }
  }, [remaining, liveStarted, room, sendCue]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Code ──────────────────────────────────────────────────────────────
  const onCode = useCallback((text: string) => {
    setCode(text);
    revision.current += 1;
    live.current?.setCode(revision.current, text);
  }, []);

  const runTests = useCallback(async () => {
    if (running || behavioral) return;
    setRunning(true); setNotice(null); setBottomTab("tests"); setBottomOpen(true);
    try {
      const report = await roomApi.run(sessionId, code, revision.current);
      setRun(report);
      // The run stored this revision.
      setSavedRevision((saved) => Math.max(saved, report.revision));
      if (isVoice) live.current?.runFinished(report.summary);
      else sentRevision.current = Math.max(sentRevision.current, report.revision);
    } catch (error) { setNotice(fail(error) || null); }
    finally { setRunning(false); }
  }, [running, sessionId, code, isVoice, fail, behavioral]);

  // ── Chat ──────────────────────────────────────────────────────────────
  async function chatTurn(text: string, cue?: CueKind, existing?: { requestId: string }) {
    if (busy) return;
    const requestId = existing?.requestId ?? crypto.randomUUID();
    retryTurn.current = { requestId, text, ...(cue ? { cue } : {}) };
    setBusy(true); setChatError(null);
    const replyId = `r-${requestId}`;
    setThread((lines) => [
      ...lines.filter((line) => line.id !== replyId && line.id !== `c-${requestId}`),
      ...(text ? [{ id: `c-${requestId}`, speaker: "CANDIDATE" as const, text }] : []),
      { id: replyId, speaker: "INTERVIEWER" as const, text: "", pending: true },
    ]);
    try {
      const attach = !behavioral && revision.current !== sentRevision.current && code.trim() !== "";
      const attached = revision.current;
      const snapshot = await roomApi.chat(sessionId, {
        requestId, text, ...(cue ? { cue } : {}),
        ...(attach ? { code: { revision: attached, text: code } } : {}),
      }, (piece) => setThread((lines) => lines.map((line) => line.id === replyId ? { ...line, text: line.text + piece } : line)));
      if (attach) { sentRevision.current = Math.max(sentRevision.current, attached); setSavedRevision((saved) => Math.max(saved, attached)); }
      retryTurn.current = null;
      setThread(snapshot.transcript.map((t) => ({ id: `s${t.seq}`, speaker: t.speaker, text: t.text })));
      setStarted(snapshot.started);
      setHintsUsed(snapshot.hintsUsed);
      if (cue === "START") setRemaining(snapshot.remainingSeconds);
      if (text) setDraft((current) => (current.trim() === text ? "" : current));
    } catch (error) {
      setThread((lines) => lines.filter((line) => line.id !== replyId));
      if (error instanceof RoomError && error.code === "SESSION_ENDED") { window.location.assign(`/report/${sessionId}`); return; }
      setChatError(fail(error) || null);
    } finally { setBusy(false); }
  }

  // ── Buttons shared by both formats ────────────────────────────────────
  const hintsLeft = room ? Math.max(0, room.hintsAllowed - hintsUsed) : 0;
  function hint() {
    if (!room || hintsLeft === 0) return;
    const n = hintsUsed + 1;
    setHintsUsed(n);
    sendCue("HINT", n);
  }

  async function finish() {
    if (ending) return;
    setEnding(true);
    try {
      if (notes.trim()) {
        await roomApi.upload(sessionId, [{ type: "NOTES", id: crypto.randomUUID(), text: notes.slice(0, 20_000), at: new Date().toISOString() }]).catch(() => {});
      }
      if (live.current) {
        if (!behavioral) live.current.setCode(revision.current, code);
        await live.current.stop();
      } else if (revision.current !== sentRevision.current && code.trim()) {
        await roomApi.upload(sessionId, [{ type: "CODE", id: crypto.randomUUID(), revision: revision.current, text: code, at: new Date().toISOString() }]).catch(() => {});
      }
      await roomApi.end(sessionId);
      window.location.assign(`/report/${sessionId}`);
    } catch (error) {
      setEnding(false); setConfirmEnd(false);
      setNotice(fail(error) || "The interview could not be ended. Retry.");
    }
  }

  // Ctrl/Cmd+M toggles the microphone; Ctrl/Cmd+Enter runs the tests, from the
  // editor too. The message and notes fields keep Enter for themselves.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "m" && live.current && voice) { event.preventDefault(); live.current.setMuted(!voice.muted); return; }
      if (event.key !== "Enter" || behavioral) return;
      const target = event.target;
      if (target instanceof HTMLTextAreaElement && !target.closest(".monaco-editor")) return;
      event.preventDefault();
      event.stopPropagation();
      void runTests();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [voice, runTests, behavioral]);

  const levels = useMemo(() => () => live.current?.levels() ?? { input: 0, output: 0 }, []);
  const lines: Line[] = isVoice ? (voice?.lines ?? []) : thread;

  // The transcript follows the end only while the reader is already there.
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [behind, setBehind] = useState(false);
  const onScroll = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    following.current = element.scrollHeight - element.scrollTop - element.clientHeight < FOLLOW_PX;
    if (following.current) setBehind(false);
  }, []);
  const jumpToLatest = useCallback(() => {
    const element = scroller.current;
    following.current = true;
    setBehind(false);
    element?.scrollTo({ top: element.scrollHeight });
  }, []);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (following.current) element.scrollTo({ top: element.scrollHeight });
    else if (element.scrollHeight > element.clientHeight) setBehind(true);
  }, [lines.length, voice?.caption?.text, thread.at(-1)?.text]);

  if (loadError) {
    return (
      <div className={s.blocked}>
        <Brand />
        <h1>This interview can't be opened</h1>
        <p role="alert">{loadError}</p>
        <div className={s.row}><a className={s.link} href="/start">Start a new interview</a><a className={s.link} href="/history">History</a></div>
      </div>
    );
  }
  if (!room) return <div className={s.blocked} aria-busy="true"><Brand /><p>Opening the room…</p></div>;

  const status: SignalState = voice?.status ?? "idle";
  const muted = voice?.muted ?? false;
  const connected = isVoice ? ["listening", "thinking", "speaking"].includes(status) : true;
  const low = liveStarted && remaining <= 300;
  const last = liveStarted && remaining <= 60;

  const rev = revision.current;
  const acknowledged = Math.max(savedRevision, voice?.savedRevision ?? -1);
  const editorStatus: EditorStatus = rev === 0 ? null : { kind: rev <= acknowledged ? "saved" : "edited", revision: rev };

  // Why the conversation actions are unavailable, in words.
  const blockedReason = !liveStarted ? null
    : isVoice && status === "reconnecting" ? "Reconnecting voice. Hints and typed messages resume when it is back; your code stays editable."
      : isVoice && !connected ? "Voice is not connected. Reconnect above to ask for a hint or type a message."
        : busy ? "Waiting for the interviewer’s reply."
          : !behavioral && hintsLeft === 0 ? `All ${room.hintsAllowed} hints for the ${room.style.toLowerCase()} style are used.`
            : null;
  const lastIndex = lines.length - 1;
  const caption = isVoice ? voice?.caption ?? null : null;

  return (
    <div className={s.room} data-mobile={mobileTab} data-speaking={status === "speaking"} data-behavioral={behavioral}>
      <h1 className="sr-only">{behavioral ? "Behavioral interview" : isVoice ? "Live voice interview" : "Chat interview"}</h1>
      <header className={s.top}>
        <div className={s.topLeft}>
          <Brand />
          <span className={s.badge}>{behavioral && "Behavioral · "}{isVoice ? "Gemini Live" : "Chat"} · {room.style.toLowerCase()}</span>
          {/* A compact, visual-only copy for when the conversation rail is hidden. */}
          {isVoice && mobileTab === "code" && (
            <span className={s.compactSignal}><InterviewerSignal state={status} muted={muted} size={22} levels={levels} compact /></span>
          )}
        </div>
        <div className={s.topRight}>
          <div className={s.timer} role="timer" data-level={!liveStarted ? "idle" : remaining <= 0 ? "zero" : low ? "low" : undefined}
            aria-label={`${Math.floor(remaining / 60)} minutes ${remaining % 60} seconds remaining`}>
            <span>{clock(remaining)}</span>
            <small>{!liveStarted ? "not started" : last ? "final minute" : low ? "under 5 min" : "remaining"}</small>
          </div>
          {isVoice && voice && connected && (
            <Button size="sm" variant={muted ? "primary" : "secondary"} aria-pressed={muted}
              onClick={() => live.current?.setMuted(!muted)} title="Stop sending audio so you can think aloud privately (Ctrl+M)">
              <Icon name={muted ? "mic-off" : "mic"} /> <span className={s.optional}>{muted ? "Mic muted" : "Mic on"}</span>
            </Button>
          )}
          <span className={s.themeSlot}><ThemeToggle /></span>
          <Button size="sm" variant="danger" onClick={() => setConfirmEnd(true)}>End</Button>
        </div>
      </header>

      {isVoice && status === "reconnecting" && <div className={s.strip} role="status">Reconnecting voice… Your code is still editable. This can take up to a minute.</div>}
      {notice && <div className={s.strip} data-kind="error" role="alert">{notice} <button onClick={() => setNotice(null)}>Dismiss</button></div>}

      <nav className={s.mobileTabs} aria-label="Room sections">
        <button aria-pressed={mobileTab === "talk"} onClick={() => setMobileTab("talk")}>Conversation</button>
        <button aria-pressed={mobileTab === "code"} onClick={() => setMobileTab("code")}>{behavioral ? "Prep & notes" : "Code"}</button>
      </nav>

      <div className={s.body}>
        {/* ── Left rail: the conversation ─────────────────────────────── */}
        <aside className={s.rail} aria-label="Conversation">
          {behavioral && <div className={s.behaviorHeader}><Icon name="notes" />Behavioral interview</div>}
          {isVoice && (
            <div className={s.presence}>
              <InterviewerSignal state={status} muted={muted} size={64} levels={levels} />
              {(status === "idle" || status === "failed") && (
                <div className={s.join}>
                  {voice?.error && <p role="alert" className={s.error}>{voice.error}</p>}
                  <Button variant="primary" size="lg" onClick={() => void live.current?.connect()}>
                    <Icon name="mic" /> {status === "failed" ? "Retry" : liveStarted ? "Resume voice" : "Start voice interview"}
                  </Button>
                  <small>Allow microphone access to speak with Gemini Live. You’ll hear the interviewer through your speakers. Only the transcript is saved.</small>
                  {status === "failed" && <a className={s.link} href="/start?mode=chat">Set up a chat interview</a>}
                </div>
              )}
              {voice?.stalled && (
                <p className={s.stalled} role="alert">The interviewer didn't respond. <button onClick={() => live.current?.retry()}>Retry</button></p>
              )}
            </div>
          )}

          <div className={s.threadWrap}>
            <div className={s.thread} ref={scroller} onScroll={onScroll} tabIndex={0} role="group" aria-label="Transcript" aria-live="off">
              {!lines.length && !caption && (
                <div className={s.empty}>
                  <p>{isVoice ? "Your conversation will appear here as live captions." : started ? "Send a message to the interviewer." : "Start chat to meet your interviewer."}</p>
                  {!isVoice && !started && <p>{behavioral ? "Share a specific experience and answer follow-up questions." : "Ask questions and explain your solution here."}</p>}
                </div>
              )}
              <ol className={s.turns}>
                {lines.map((line, index) => (
                  <li key={line.id} className={s.line} data-speaker={line.speaker}
                    data-current={index === lastIndex && !caption ? "true" : undefined}
                    data-fresh={line.id.startsWith("c-") || line.id.startsWith("r-") ? "true" : undefined}>
                    <small>{line.speaker === "INTERVIEWER" ? "Interviewer" : "You"}</small>
                    <p>{line.text || (line.pending ? <span className={s.typing} role="img" aria-label="Interviewer is typing"><i /><i /><i /></span> : null)}</p>
                  </li>
                ))}
                {caption && (
                  <li key={`live-${caption.speaker}`} className={s.line} data-speaker={caption.speaker} data-live="true" data-current="true" data-fresh="true">
                    <small>{caption.speaker === "INTERVIEWER" ? "Interviewer" : "You"}</small>
                    <p>{caption.text}</p>
                  </li>
                )}
              </ol>
            </div>
            {behind && <button className={s.jump} onClick={jumpToLatest}><Icon name="chevron" /> Jump to latest</button>}
          </div>

          {!isVoice && !started && (
            <div className={s.join}>
              {chatError && <p role="alert" className={s.error}>{chatError}</p>}
              <Button variant="primary" size="lg" loading={busy} busyLabel="Starting…" onClick={() => void chatTurn("", "START", retryTurn.current ?? undefined)}>
                <Icon name="captions" /> {chatError ? "Retry chat" : "Start chat"}
              </Button>
              <small>Replies appear here as text. Your microphone stays off.</small>
            </div>
          )}

          {liveStarted && (
            <div className={s.actions}>
              <div className={s.chips}>
                {!behavioral && <button onClick={hint} disabled={hintsLeft === 0 || busy || !connected} title="Ask for the next hint">
                  Hint <span>{hintsLeft} left</span>
                </button>}
                <button onClick={() => sendCue("REPEAT")} disabled={busy || !connected}>{behavioral ? "Repeat question" : "Repeat problem"}</button>
                <button onClick={() => sendCue("DONE")} disabled={busy || !connected}>{behavioral ? "Next question" : "Done"}</button>
              </div>
              {blockedReason && <p className={s.reason}>{blockedReason}</p>}
              {isVoice && connected && (
                <button className={s.typeToggle} aria-expanded={typeInVoice} onClick={() => setTypeInVoice(!typeInVoice)}>
                  <Icon name="captions" /> {typeInVoice ? "Hide keyboard" : "Type a question"}
                </button>
              )}
            </div>
          )}

          {liveStarted && (!isVoice || typeInVoice) && (
            <form className={s.composer} onSubmit={(event) => {
              event.preventDefault();
              const text = draft.trim();
              if (!text || !connected || busy) return;
              following.current = true;
              if (isVoice) { live.current?.typed(text); setDraft(""); }
              else void chatTurn(text);
            }}>
              {chatError && (
                <p role="alert" className={s.error}>{chatError}{" "}
                  {retryTurn.current && <button type="button" onClick={() => { const t = retryTurn.current!; void chatTurn(t.text, t.cue, t); }}>Retry</button>}
                </p>
              )}
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={isVoice ? 1 : 3}
                placeholder={isVoice ? "Get a spoken answer…" : "Message the interviewer. Enter sends, Shift+Enter adds a line."}
                aria-label={isVoice ? "Question for Gemini Live" : "Message the interviewer"}
                disabled={!connected}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
              <Button type="submit" variant="primary" size="sm" disabled={!draft.trim() || busy || !connected}>Send</Button>
            </form>
          )}
          {!behavioral && !isVoice && liveStarted && <p className={s.sees}>The interviewer can see your code (rev {rev}).</p>}
        </aside>

        {/* ── Right: problem, code, tests ─────────────────────────────── */}
        {room.kind === "BEHAVIORAL" ? (
          <section className={s.prep} aria-label="Prep and notes">
            <div>
              <h2>Shape your answer</h2>
              <dl>
                <div><dt>Situation</dt><dd>What was happening?</dd></div>
                <div><dt>Task</dt><dd>What were you responsible for?</dd></div>
                <div><dt>Action</dt><dd>What did you do and why?</dd></div>
                <div><dt>Result</dt><dd>What changed? What did you learn?</dd></div>
              </dl>
            </div>
            {room.resumeFacts.length > 0 && <div>
              <h2>Resume talking points</h2>
              <ul>{room.resumeFacts.map((claim, index) => <li key={index}>{claim}</li>)}</ul>
            </div>}
            <div>
              <h2><label htmlFor="story-notes">Private notes</label></h2>
              <textarea id="story-notes" value={notes} maxLength={20_000} onChange={event => setNotes(event.target.value)}
                placeholder="Names, decisions, results…" rows={6} />
              <small>Saved with the session. The interviewer can’t see these notes.</small>
            </div>
          </section>
        ) : <section className={s.work} aria-label="Workspace">
          <details className={s.problem} open={showProblem && liveStarted} onToggle={(event) => {
            const open = (event.currentTarget as HTMLDetailsElement).open;
            if (liveStarted) {
              setShowProblem(open);
              if (isVoice) { try { localStorage.setItem("ml-oral-only", open ? "0" : "1"); } catch { /* not persisted */ } }
            }
          }}>
            <summary>
              <h2>Problem</h2>
              <small>{!liveStarted ? "Shown once the interview starts" : !showProblem ? "Show problem" : isVoice ? "Hide for oral-only practice" : "Hide problem"}</small>
            </summary>
            {liveStarted && (
              <div className={s.problemBody} tabIndex={0} role="region" aria-label="Problem statement">
                <section>
                  <h3>Brief</h3>
                  <p>{room.problem.writtenBrief}</p>
                </section>
                <section>
                  <h3>Signature</h3>
                  <pre className={s.codeBlock}><code>{room.problem.starterCode.split("\n")[0]}</code></pre>
                </section>
                {room.problem.constraints.length > 0 && (
                  <section>
                    <h3>Constraints</h3>
                    <ul>{room.problem.constraints.map((c, i) => <li key={i}>{c}</li>)}</ul>
                  </section>
                )}
                <section>
                  <h3>Examples</h3>
                  <ol className={s.examples}>
                    {room.problem.examples.map((example, i) => (
                      <li key={i}>
                        <span className={s.exampleNumber}>{i + 1}</span>
                        <dl>
                          <div><dt>Input</dt><dd><pre className={s.codeBlock}><code>{example.input}</code></pre></dd></div>
                          <div><dt>Expected</dt><dd><pre className={s.codeBlock}><code>{example.output}</code></pre></dd></div>
                        </dl>
                        {example.note && <p>{example.note}</p>}
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            )}
          </details>

          <div className={s.editor}>
            <CodeEditor value={code} language={room.language} onChange={onCode} status={editorStatus} />
          </div>

          <div className={s.bottom} data-open={bottomOpen}>
            <div className={s.bottomBar}>
              <Tabs idBase="work" label="Tests and notes" items={BOTTOM_TABS} value={bottomTab}
                onChange={(tab) => { setBottomTab(tab); setBottomOpen(true); }} />
              <div className={s.bottomActions}>
                <button className={s.collapse} aria-expanded={bottomOpen} aria-controls="work-panels"
                  aria-label={bottomOpen ? "Collapse tests and notes" : "Expand tests and notes"}
                  title={bottomOpen ? "Collapse to give the editor more room" : "Expand"}
                  onClick={() => setBottomOpen((open) => !open)}>
                  <Icon name="chevron" />
                </button>
                <Button size="sm" variant="primary" loading={running} busyLabel="Running…" onClick={() => void runTests()} title="Run the tests (Ctrl+Enter)">
                  <Icon name="play" /> Run {room.problem.totalTests} tests
                </Button>
              </div>
            </div>
            <div id="work-panels" className={s.panels} hidden={!bottomOpen}>
              <TabPanel idBase="work" id="tests" active={bottomTab === "tests"} className={s.panel}>
                <RunPanel run={run} running={running} revision={rev} />
              </TabPanel>
              <TabPanel idBase="work" id="notes" active={bottomTab === "notes"} className={s.panel}>
                <label className="sr-only" htmlFor="private-notes">Private notes</label>
                <textarea id="private-notes" className={s.notes} value={notes} onChange={(event) => setNotes(event.target.value)} spellCheck={false}
                  placeholder="Private notes: constraints, examples, complexity…" />
              </TabPanel>
            </div>
          </div>
        </section>}
      </div>

      {debug && voice && (
        <div className={s.debug} aria-hidden>
          speech end → first audio · last {voice.latency.last ?? "–"} ms · p50 {voice.latency.p50 ?? "–"} · p95 {voice.latency.p95 ?? "–"} · {voice.latency.turns} turns · {status}
        </div>
      )}

      {confirmEnd && (
        <Dialog title="End this interview?" onClose={() => setConfirmEnd(false)}>
          <p>{behavioral ? "Your conversation will be saved and your feedback prepared." : "Your code and the conversation are saved and your report is prepared."} You can't reopen the room afterwards.</p>
          <div className={s.row}>
            <Button onClick={() => setConfirmEnd(false)} disabled={ending}>Keep going</Button>
            <Button variant="danger" loading={ending} busyLabel="Ending…" onClick={() => void finish()}>End interview</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/**
 * Test results, in terminal type. The verdict, the revision it ran and how it
 * ran sit together at the top, so a predicted run is never read as an executed
 * one. Hidden cases show an identifier and pass or fail, nothing else.
 */
function RunPanel({ run, running, revision }: { run: RunReport | null; running: boolean; revision: number }) {
  if (!run) {
    return (
      <p className={s.runEmpty} role="status">
        {running ? "Running your code against the tests…" : "Run the tests to see results here. Hidden tests report pass or fail only."}
      </p>
    );
  }
  const verdict = run.status === "PASSED" ? "All tests passed" : run.status === "ERROR" ? "The code did not run" : `${run.passed} of ${run.total} passed`;
  return (
    <div className={s.run} data-status={run.status} data-stale={running || revision !== run.revision} aria-live="polite">
      {!running && revision !== run.revision && <p className={s.stale}>Code changed since this run. Run the tests again for revision {revision}.</p>}
      {running && <p className={s.stale}>Previous run (rev {run.revision}). A new run is in progress.</p>}
      <div className={s.runHead}>
        <strong>{verdict}</strong>
        <span>rev {run.revision}</span>
        <span className={s.method} data-method={run.method}>
          {run.method === "EXECUTED" ? "Executed in sandbox" : "Model prediction · not executed, may be wrong"}
        </span>
      </div>
      {run.stderr && <pre className={s.stderr}>{run.stderr}</pre>}
      <ol className={s.cases}>
        {run.outcomes.map((outcome) => (
          <li key={outcome.index} data-passed={outcome.passed}>
            <span className={s.verdict}>{outcome.passed ? "Pass" : "Fail"}</span>
            {outcome.hidden ? <span className={s.hiddenCase}>Hidden test {outcome.index + 1}</span> : (
              <dl className={s.case}>
                <div><dt>Input</dt><dd>{outcome.input}</dd></div>
                <div><dt>Expected</dt><dd>{outcome.expected}</dd></div>
                <div><dt>Received</dt><dd>{outcome.error ? `raised ${outcome.error}` : outcome.got ?? "—"}</dd></div>
              </dl>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
