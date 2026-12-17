import Link from "next/link";
import { Navigation, Footer } from "../components/Shell";
import { Icon } from "../components/ui/Icon";
import { CognitionCore } from "../components/landing/CognitionCore";
import s from "./Landing.module.css";

const STEPS = [
  ["01", "Hear the problem", "A familiar problem retold as a new story, so you solve it instead of recognising it. Ask questions before you code."],
  ["02", "Think aloud and code", "Write Python with no AI autocomplete. Run your code against the examples, ask for a hint, or keep going."],
  ["03", "Review the evidence", "After the interview: a report tied to moments from your session, and a reviewer you can question about it."],
] as const;

const FEATURES = [
  ["A conversation, not a quiz bot.", "You speak, it answers, and you can interrupt it. There is no button to hold and no turn to wait for."],
  ["Your problem or ours.", "Pick a difficulty from the bank, or paste a problem you are practising. Either way it is reworded for that session only."],
  ["Your code is your work.", "The interviewer is instructed never to state the algorithm or write code. Hints are limited by the style you choose: supportive, neutral or tough."],
  ["No grade during the interview.", "Scoring happens afterwards, separately, from the transcript and your code. The live interviewer never gives a score."],
] as const;

const QUESTIONS = [
  ["Does it execute my code?", "When a code sandbox is connected, Run executes your code against the examples. Otherwise the result is a model prediction, and the room labels it as one because it may be wrong."],
  ["What do I need?", "A desktop browser. Voice interviews need a microphone and speakers; chat interviews need neither. Chrome and Edge are the browsers this beta is tested in."],
  ["Can I skip the resume?", "Yes. Resume context is optional, and you confirm each extracted fact before the interviewer may use it."],
  ["Where does my audio go?", "From your browser straight to the voice provider for the live conversation. Master Leeter stores the text transcript, your code and run results, not the audio."],
] as const;

export default function Home() {
  return (
    <section className={s.page}>
      <Navigation />
      <header className={s.hero}>
        <div className={s.heroCopy}>
          <div className="eyebrow" data-enter>Voice-first technical interviews · Beta</div>
          <h1 data-enter="1">
            The room
            <br />
            is ready.
            <br />
            <span>Are you?</span>
          </h1>
          <p data-enter="2">
            Hear the problem. Think aloud. Write your solution. Get feedback
            grounded in what actually happened.
          </p>
          <div className={s.actions} data-enter="3">
            <Link href="/start" className={`primary-button ${s.cta}`}>
              Enter practice room <Icon name="arrow" />
            </Link>
            <a href="#flow" className="text-link">
              See how it works
            </a>
          </div>
          <div className={s.proof} data-enter="4">
            <span>
              <Icon name="mic" />
              Voice or chat
            </span>
            <span>
              <Icon name="clock" />
              30, 45 or 60 minutes
            </span>
            <span>
              <Icon name="notes" />
              Feedback after the interview
            </span>
          </div>
          <p className={s.note} data-enter="5">
            Best with sound. Microphone permission is requested only when you
            start a voice interview.
          </p>
        </div>
        <div className={s.stage}>
          <div className={s.stageGrid} data-grid aria-hidden="true" />
          <CognitionCore />
        </div>
      </header>

      <section className={s.statement} data-reveal>
        <p>
          You think. <span>The interviewer listens.</span>
        </p>
        <small>
          Talk to it the way you would talk to a person across the table. It
          stays quiet while you work and answers when you ask.
        </small>
      </section>

      <section className={`${s.section} ${s.demo}`}>
        <div data-reveal>
          <div className="eyebrow">Inside the room</div>
          <h2>The editor is the room. The voice stays out of the way.</h2>
          <ul className={s.points}>
            <li>
              <strong>Spoken brief.</strong> The interviewer presents the
              problem out loud. A written card is there too, with an oral-only
              switch for hard mode.
            </li>
            <li>
              <strong>Quiet while you think.</strong> Half-sentences and
              reading code aloud are not questions. Mute the microphone to
              think in complete silence.
            </li>
            <li>
              <strong>It can see your code.</strong> Ask “does this look
              right?” and the answer refers to what is in the editor now.
            </li>
          </ul>
        </div>
        {/* A static drawing of the current workspace: rail, editor, tests. */}
        <figure className={s.sample} data-reveal>
          <div className={s.frame} aria-hidden="true">
            <div className={s.frameTop}>
              <span>Voice · neutral</span>
              <span className={s.mono}>38:24</span>
            </div>
            <div className={s.frameBody}>
              <div className={s.frameRail}>
                <span className={s.signal}>
                  <svg viewBox="0 0 64 64">
                    <circle cx="32" cy="32" r="29" pathLength="360" strokeDasharray="140 220" strokeDashoffset="170" />
                    <circle cx="32" cy="32" r="22.5" pathLength="360" strokeDasharray="130 230" strokeDashoffset="-20" />
                    <circle cx="32" cy="32" r="16" pathLength="360" strokeDasharray="120 240" strokeDashoffset="120" />
                    <path d="M28.5 25v6a3.5 3.5 0 0 0 7 0v-6a3.5 3.5 0 0 0-7 0M24.5 31.5a7.5 7.5 0 0 0 15 0M32 39v4" />
                  </svg>
                  <span><small>Interviewer</small>Listening</span>
                </span>
                <p><small>Interviewer</small>Walk me through your approach before you write it.</p>
                <p data-you><small>You</small>I’ll keep a running total and look back as I go…</p>
              </div>
              <div className={s.frameWork}>
                <div className={s.frameBar}><span>solution.py</span><span>Edited · rev 7</span></div>
                <pre className={s.sampleCode}>
                  <span className={s.lineNumber}>1</span> <b>def</b> solve(values):{"\n"}
                  <span className={s.lineNumber}>2</span>     # Your approach starts here.{"\n"}
                  <span className={s.lineNumber}>3</span>     # No autocomplete. No rush.{"\n"}
                  <span className={s.lineNumber}>4</span>     <b>pass</b>{"\n"}
                </pre>
                <div className={s.frameBar}><span className={s.tab}>Tests</span><span>Notes</span><i>Run 8 tests</i></div>
                <div className={s.frameRun}>2 of 8 passed · rev 6 · Executed in sandbox</div>
              </div>
            </div>
          </div>
          <figcaption>
            Example layout. An illustration, not a recording of a real session.
          </figcaption>
        </figure>
      </section>

      <section id="flow" className={s.section}>
        <div className="eyebrow" data-reveal>The interview, without the guesswork</div>
        <h2 data-reveal>One room. Three parts.</h2>
        <ol className={s.steps}>
          {STEPS.map(([n, title, copy]) => (
            <li key={n} data-reveal>
              <span className={s.stepNumber}>{n}</span>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`${s.section} ${s.split}`}>
        <div className={s.splitHead} data-reveal>
          <div className="eyebrow">Designed for deliberate practice</div>
          <h2>Less assistance. More room to think.</h2>
          {/* The one piece of interface that moves in the room, drawn at rest. */}
          <figure className={s.diagram}>
            <svg viewBox="0 0 240 96" aria-hidden="true">
              <path className={s.wave} d="M4 48h44l6-18 8 36 8-44 8 52 8-36 6 10h142" />
              <path className={s.tickMark} d="M48 80v8M100 80v8" />
            </svg>
            <figcaption>
              The signal moves only while the interviewer’s audio is audible.
              When it stops speaking, it stops.
            </figcaption>
          </figure>
        </div>
        <dl className={s.features}>
          {FEATURES.map(([title, copy]) => (
            <div key={title} data-reveal>
              <dt>{title}</dt>
              <dd>{copy}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="sample" className={`${s.section} ${s.evidence}`}>
        <div data-reveal>
          <div className="eyebrow">Illustrative report fragment</div>
          <h2>Feedback with a reason.</h2>
          <p>
            Reports connect feedback to captured moments. This example
            demonstrates the format; it is not a real user’s session or a
            measured result.
          </p>
        </div>
        <figure className={s.review} data-reveal>
          <span className={s.label}>Illustration</span>
          <div className={s.moment}>
            <span className={s.mono}>08:42</span>
            <blockquote>
              “I’ll compare the single-pass approach with the simpler
              nested-loop version, then check the edge cases.”
            </blockquote>
            <cite>Event 31 · code revision 4</cite>
          </div>
          <div className={s.annotation}>
            <strong>Technical communication · 3.0 / 4 · estimate</strong>
            <p>
              The candidate explained a trade-off before implementation. A
              useful next drill is to state the time and space costs
              explicitly.
            </p>
          </div>
          <figcaption>
            Synthetic example. AI assessments are estimates, not executed
            tests.
          </figcaption>
        </figure>
      </section>

      <section className={`${s.section} ${s.faq}`} data-accordion>
        <div className="eyebrow">Before you begin</div>
        <h2>A few things to know.</h2>
        {QUESTIONS.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
        <p className={s.all}>
          <Link className="text-link" href="/faq">
            Read all questions <Icon name="arrow" />
          </Link>
        </p>
      </section>

      <section className={s.finale} data-reveal>
        <h2>Ready to practice the room?</h2>
        <Link href="/start" className="primary-button">
          Start an interview <Icon name="arrow" />
        </Link>
        <p>
          <Link href="/privacy">Privacy</Link> · <Link href="/support">Help</Link>
        </p>
      </section>
      <Footer />
    </section>
  );
}
