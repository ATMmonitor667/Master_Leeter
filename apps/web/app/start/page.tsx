"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Navigation } from "../../components/Shell";
import { Button, Segmented } from "../../components/ui/Primitives";
import { Icon, type IconName } from "../../components/ui/Icon";
import { apiFetch, SignInRequired } from "../../lib/api-client";
import { apiUrl } from "../../lib/public-config";
import styles from "./Setup.module.css";

/**
 * Setup: one settings sheet, one Start.
 *
 * Mode, problem, interviewer style, length, and an optional resume on the left;
 * a summary of the actual choices and the one action on the right. The problem
 * is rewritten into a fresh story when the session is created, so the catalogue
 * shows only difficulty and topics.
 */

type Format = "VOICE" | "CHAT";
type Style = "SUPPORTIVE" | "NEUTRAL" | "TOUGH";
type Difficulty = "ANY" | "EASY" | "MEDIUM" | "HARD";
interface Catalogue { problems: Array<{ ref: string; difficulty: string; topics: string[] }>; pasteAvailable: boolean }
interface Fact { id: string; category: string; claim: string }
interface Preparation { id: string; status: string; analysis: { facts: Fact[] } | null }

const STYLES: Array<{ id: Style; title: string; text: string; hints: number }> = [
  { id: "SUPPORTIVE", title: "Supportive", text: "Confirms direction and nudges sooner.", hints: 3 },
  { id: "NEUTRAL", title: "Neutral", text: "Even and professional, like most real interviews.", hints: 2 },
  { id: "TOUGH", title: "Tough", text: "Terse, and pushes on weak reasoning.", hints: 1 },
];
const cap = (value: string) => value[0] + value.slice(1).toLowerCase();

/**
 * A group of wide radio rows. The inputs are native radios inside a labelled
 * fieldset; one backplate moves to the checked row while the labels stay put.
 */
function Rows<T extends string>({ legend, name, value, onChange, options, columns = 1 }: {
  legend: string; name: string; value: T; onChange: (value: T) => void; columns?: 1 | 2;
  options: ReadonlyArray<{ value: T; title: string; text: string; icon?: IconName; meta?: ReactNode }>;
}) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  return (
    <fieldset className={styles.rows} data-columns={columns} style={{ "--n": options.length, "--i": index } as CSSProperties}>
      <legend className="sr-only">{legend}</legend>
      <span className={styles.plate} aria-hidden />
      {options.map((option) => (
        <label key={option.value} className={styles.rowChoice} data-checked={option.value === value}>
          <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          {option.icon && <Icon name={option.icon} />}
          <span className={styles.rowText}>
            <strong>{option.title}</strong>
            <span>{option.text}</span>
          </span>
          {option.meta && <span className={styles.rowMeta}>{option.meta}</span>}
          <i className={styles.tick} aria-hidden />
        </label>
      ))}
    </fieldset>
  );
}

export default function SetupPage() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [format, setFormat] = useState<Format>("VOICE");
  const [style, setStyle] = useState<Style>("NEUTRAL");
  const [minutes, setMinutes] = useState<30 | 45 | 60>(45);
  const [source, setSource] = useState<"BANK" | "PASTE">("BANK");
  const [difficulty, setDifficulty] = useState<Difficulty>("ANY");
  const [pasted, setPasted] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [consent, setConsent] = useState(false);
  const [preparation, setPreparation] = useState<Preparation | null>(null);
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [analyzing, setAnalyzing] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const key = useRef<string | null>(null);

  useEffect(() => {
    fetch(apiUrl("/v1/problems"), { redirect: "error" })
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data: Catalogue) => setCatalogue(data))
      .catch(() => setError("Could not reach the interview service. Start the API, then reload."));
    try {
      const saved = JSON.parse(localStorage.getItem("ml-setup") ?? "{}") as { format?: Format; style?: Style; minutes?: 30 | 45 | 60 };
      if (saved.format === "VOICE" || saved.format === "CHAT") setFormat(saved.format);
      if (saved.style && STYLES.some((item) => item.id === saved.style)) setStyle(saved.style);
      if (saved.minutes && [30, 45, 60].includes(saved.minutes)) setMinutes(saved.minutes);
    } catch { /* defaults */ }
  }, []);

  const handle = (cause: unknown, fallback: string, report: (message: string) => void = setError) => {
    if (cause instanceof SignInRequired) { window.location.assign("/login?next=/start"); return; }
    report(cause instanceof Error && cause.message ? cause.message : fallback);
  };

  async function analyzeResume() {
    setAnalyzing(true); setResumeError(null);
    try {
      const response = await apiFetch("/v1/preparations", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ resumeText, consent: true }),
      });
      if (!response.ok) throw new Error("The resume could not be analysed. You can start without it.");
      const next = (await response.json()) as Preparation;
      setPreparation(next);
      setConfirmed(new Set());
    } catch (cause) { handle(cause, "The resume could not be analysed. You can start without it.", setResumeError); }
    finally { setAnalyzing(false); }
  }

  async function start() {
    setStarting(true); setError(null); setActive(null);
    try {
      let preparationId: string | undefined;
      if (preparation && confirmed.size) {
        const response = await apiFetch(`/v1/preparations/${preparation.id}/facts`, {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ confirmedFactIds: [...confirmed] }),
        });
        if (response.ok) preparationId = preparation.id;
      }
      key.current ??= crypto.randomUUID();
      const response = await apiFetch("/v1/interview-sessions", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key.current },
        body: JSON.stringify({
          format, style, minutes,
          ...(source === "PASTE" ? { pastedProblem: pasted.trim() } : difficulty !== "ANY" ? { difficulty } : {}),
          ...(preparationId ? { preparationId } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { sessionId?: string; error?: string; message?: string; activeSessionId?: string };
      if (!response.ok || !body.sessionId) {
        key.current = null;
        if (body.error === "ACTIVE_SESSION_EXISTS" && body.activeSessionId) setActive(body.activeSessionId);
        throw new Error(body.message ?? "The interview could not be created. Please retry.");
      }
      try { localStorage.setItem("ml-setup", JSON.stringify({ format, style, minutes })); } catch { /* not persisted */ }
      window.location.assign(`/interview/${body.sessionId}`);
    } catch (cause) {
      handle(cause, "The interview could not be created. Please retry.");
      setStarting(false);
    }
  }

  async function endActive() {
    if (!active) return;
    setStarting(true);
    try {
      await apiFetch(`/v1/interview-sessions/${active}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      setActive(null); setError(null);
      await start();
    } catch (cause) { handle(cause, "That interview could not be ended."); setStarting(false); }
  }

  const pasteBlocked = catalogue ? !catalogue.pasteAvailable : false;
  const pasteShort = source === "PASTE" && pasted.trim().length < 40;
  const available = catalogue ? (["EASY", "MEDIUM", "HARD"] as const).filter((d) => catalogue.problems.some((p) => p.difficulty === d)) : [];
  const facts = preparation?.analysis?.facts ?? [];
  const problemSummary = source === "PASTE" ? "Your own problem" : difficulty === "ANY" ? "Surprise · any difficulty" : `Surprise · ${cap(difficulty)}`;
  const hints = STYLES.find((item) => item.id === style)?.hints ?? 0;

  return (
    <>
      <div className={styles.bar}><Navigation /></div>
      <div className={styles.page}>
        <header className={styles.header} data-enter>
          <h1>Set up the room</h1>
          <p>You talk through a coding problem with an AI interviewer, write Python, and get an evidence-based report afterwards.</p>
        </header>

        <div className={styles.sheet}>
          <div className={styles.groups} data-enter="1">
            <section className={styles.group} aria-labelledby="mode">
              <h2 id="mode">Mode</h2>
              <Rows legend="Mode" name="format" value={format} onChange={setFormat} columns={2} options={[
                { value: "VOICE", title: "Voice", icon: "mic", text: "Speak with the interviewer, like a real onsite. Needs a microphone." },
                { value: "CHAT", title: "Chat", icon: "notes", text: "Type with the interviewer. Same interviewer, no microphone." },
              ]} />
            </section>

            <section className={styles.group} aria-labelledby="problem">
              <h2 id="problem">Problem</h2>
              <Rows legend="Problem source" name="source" value={source} onChange={setSource} columns={2} options={[
                { value: "BANK", title: "Surprise me", text: "An original problem, retold in a fresh story each time." },
                { value: "PASTE", title: "Paste your own", text: "Practise a specific problem. Used for this session only." },
              ]} />
              {source === "BANK" ? (
                <Segmented legend="Difficulty" name="difficulty" value={difficulty} onChange={setDifficulty}
                  options={[{ value: "ANY" as Difficulty, label: "Any" }, ...available.map((d) => ({ value: d as Difficulty, label: cap(d) }))]} />
              ) : (
                <div className={styles.field}>
                  <label htmlFor="pasted">Problem statement, with at least one example</label>
                  <textarea id="pasted" value={pasted} onChange={(event) => setPasted(event.target.value)} rows={7} maxLength={12_000}
                    aria-describedby="pasted-help" aria-invalid={pasted.trim().length > 0 && pasteShort}
                    placeholder="Paste the full problem here." disabled={pasteBlocked} />
                  <p id="pasted-help" className={styles.fieldHelp} data-kind={pasteBlocked ? "warn" : undefined}>
                    {pasteBlocked
                      ? "Pasting needs the text model, which is not configured on the server."
                      : pasteShort
                        ? `It is rewritten into a new story, and only its examples are used as tests. At least 40 characters are needed (${pasted.trim().length} so far).`
                        : "It is rewritten into a new story, and only its examples are used as tests."}
                  </p>
                </div>
              )}
            </section>

            <section className={styles.group} aria-labelledby="style">
              <h2 id="style">Interviewer style</h2>
              <Rows legend="Interviewer style" name="style" value={style} onChange={setStyle} options={STYLES.map((item) => ({
                value: item.id, title: item.title, text: item.text, meta: `${item.hints} ${item.hints === 1 ? "hint" : "hints"}`,
              }))} />
            </section>

            <section className={styles.group} aria-labelledby="length">
              <h2 id="length">Length</h2>
              <Segmented legend="Interview length" hideLegend name="minutes" value={minutes} onChange={setMinutes}
                options={([30, 45, 60] as const).map((value) => ({ value, label: `${value} min` }))} />
            </section>

            <details className={`${styles.group} ${styles.resume}`}>
              <summary><h2>Resume warm-up</h2><small>Optional</small></summary>
              <div className={styles.resumeBody}>
                <p className={styles.help}>Paste your resume and the interviewer opens with one question about something you confirm. The text is deleted after 24 hours. You can start without it.</p>
                {resumeError && <p role="alert" className={styles.error}>{resumeError}</p>}
                {!preparation ? (
                  <>
                    <div className={styles.field}>
                      <label htmlFor="resume">Resume text</label>
                      <textarea id="resume" value={resumeText} onChange={(event) => setResumeText(event.target.value)} rows={5} maxLength={50_000} />
                    </div>
                    <label className={styles.check}>
                      <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                      <span>I agree to this text being processed by the AI model to prepare my interview.</span>
                    </label>
                    <div>
                      <Button onClick={() => void analyzeResume()} loading={analyzing} busyLabel="Finding talking points…" disabled={!consent || resumeText.trim().length < 40}>Find talking points</Button>
                    </div>
                  </>
                ) : facts.length > 0 ? (
                  <fieldset className={styles.facts}>
                    <legend>Tick what is true and fair to ask about</legend>
                    {facts.slice(0, 12).map((fact) => (
                      <label key={fact.id} className={styles.check}>
                        <input type="checkbox" checked={confirmed.has(fact.id)} onChange={(event) => {
                          const next = new Set(confirmed);
                          if (event.target.checked) next.add(fact.id); else next.delete(fact.id);
                          setConfirmed(next);
                        }} />
                        <span>{fact.claim}</span>
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <p className={styles.help}>No talking points were found. The interview will start with the problem.</p>
                )}
              </div>
            </details>
          </div>

          <aside className={styles.side} data-card="feature" data-enter="2" aria-labelledby="your-interview">
            <h2 id="your-interview">Your interview</h2>
            <dl className={styles.summary}>
              <div><dt>Mode</dt><dd>{format === "VOICE" ? "Voice" : "Chat"}</dd></div>
              <div><dt>Problem</dt><dd>{problemSummary}</dd></div>
              <div><dt>Style</dt><dd>{cap(style)} · {hints} {hints === 1 ? "hint" : "hints"}</dd></div>
              <div><dt>Length</dt><dd>{minutes} min</dd></div>
              {preparation && confirmed.size > 0 && <div><dt>Warm-up</dt><dd>{confirmed.size} talking {confirmed.size === 1 ? "point" : "points"}</dd></div>}
            </dl>
            {error && (
              <div role="alert" className={styles.error}>
                <p>{error}</p>
                {active && (
                  <p className={styles.activeActions}>
                    <a href={`/interview/${active}`}>Resume it</a>
                    <button type="button" onClick={() => void endActive()}>End it and start this one</button>
                  </p>
                )}
              </div>
            )}
            <Button variant="primary" size="lg" loading={starting} busyLabel="Preparing your problem…" disabled={!catalogue || pasteShort || (source === "PASTE" && pasteBlocked)} onClick={() => void start()}>
              Enter the room
            </Button>
            <small aria-live="polite">
              {starting ? "Writing a fresh version of the problem. This takes a few seconds."
                : !catalogue && !error ? "Loading the problem catalogue…"
                  : format === "VOICE" ? "You connect your microphone in the room; the clock starts when you press Start there."
                    : "The clock starts when you press Start in the room."}
            </small>
          </aside>
        </div>
      </div>
    </>
  );
}
