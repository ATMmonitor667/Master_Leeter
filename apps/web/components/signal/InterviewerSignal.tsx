"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { usePreferences } from "../Preferences";
import s from "./InterviewerSignal.module.css";

/**
 * The interviewer's whole presence: three nested arcs, a small waveform, and
 * one honest word.
 *
 * No face, no avatar. Each state is driven by a real signal. "Speaking" is
 * shown only in the speaking state, which the session enters only while
 * interviewer audio is audible; the arcs and bars then follow the level of that
 * audio. Captions and chat text never drive it. When playback drains, is
 * interrupted or disconnects, the state changes and the frame work stops at
 * once. Listening is a steady microphone, thinking a static dashed arc.
 *
 * Mic mute is its own state, shown next to whatever the interviewer is doing.
 *
 * Render one full signal per room. `compact` is a second, purely visual copy
 * for a toolbar: it has no status role and does not announce, so a state change
 * is announced once.
 */
export type SignalState = "idle" | "connecting" | "ready" | "listening" | "thinking" | "speaking" | "reconnecting" | "failed";

const COPY: Record<SignalState, { label: string; helper: string }> = {
  idle: { label: "Voice off", helper: "Connect your microphone to begin." },
  connecting: { label: "Connecting", helper: "Opening the microphone and the voice connection." },
  ready: { label: "Ready", helper: "Connected. Start when you are." },
  listening: { label: "Listening", helper: "Think aloud. The interviewer answers when you ask." },
  thinking: { label: "Thinking", helper: "The interviewer heard you." },
  speaking: { label: "Speaking", helper: "Talk over the interviewer to interrupt." },
  reconnecting: { label: "Reconnecting", helper: "Your code is still editable." },
  failed: { label: "Connection lost", helper: "Voice is unavailable right now." },
};
const MUTED = { label: "Mic muted", helper: "Thinking quietly. The interviewer can’t hear you until you unmute." };

/** Radius, start angle and length in degrees (each circle has pathLength 360). */
const ARCS = [
  { r: 29, start: -170, length: 140, gain: 0.9 },
  { r: 22.5, start: 20, length: 130, gain: 1.2 },
  { r: 16, start: -120, length: 120, gain: 1.6 },
];
const BARS = [0.45, 0.75, 1, 0.75, 0.45];

export function InterviewerSignal({
  state, muted = false, size = 64, levels, compact = false,
}: {
  state: SignalState;
  muted?: boolean;
  size?: number;
  /** Read on animation frames while speaking; never stored. */
  levels?: () => { input: number; output: number };
  compact?: boolean;
}) {
  const { announce } = usePreferences();
  const mark = useRef<HTMLSpanElement>(null);
  const quiet = muted && (state === "listening" || state === "ready");
  const { label, helper } = quiet ? MUTED : COPY[state];
  const spoken = muted && !quiet ? `${label}, mic muted` : label;

  useEffect(() => { if (!compact) announce(`Interviewer: ${spoken}`, 3); }, [spoken, compact]); // eslint-disable-line react-hooks/exhaustive-deps

  // Frames run only while interviewer audio is audible, and stop while the tab is hidden.
  useEffect(() => {
    const element = mark.current;
    if (!element) return;
    if (state !== "speaking") { element.style.setProperty("--level", "0"); return; }
    const reset = () => element.style.setProperty("--level", "0");
    if (!levels || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      element.style.setProperty("--level", "0.5");
      return reset;
    }
    let frame = 0;
    let shown = 0;
    const step = () => {
      const target = Math.min(1, Math.max(0, levels().output));
      // Fast attack, slower release, so the mark breathes instead of flickering.
      shown += (target - shown) * (target > shown ? 0.5 : 0.18);
      element.style.setProperty("--level", shown.toFixed(3));
      frame = requestAnimationFrame(step);
    };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };
    const start = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(step); };
    const onVisibility = () => { if (document.hidden) stop(); else start(); };
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); reset(); };
  }, [state, levels]);

  const centre = state === "speaking" ? "bars" : muted ? "muted" : state === "listening" ? "mic" : "dot";

  const visual = (
    <span ref={mark} className={s.mark} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" className={s.svg}>
        {ARCS.map((arc) => (
          <circle key={arc.r} className={s.arc} cx="32" cy="32" r={arc.r} pathLength={360}
            strokeDasharray={`${arc.length} ${360 - arc.length}`} strokeDashoffset={-arc.start}
            style={{ "--gain": arc.gain } as CSSProperties} />
        ))}
        {centre === "bars" && BARS.map((scale, index) => (
          <rect key={index} className={s.bar} x={22.5 + index * 4} y="23" width="2.2" height="18" rx="1.1"
            style={{ "--bar": scale } as CSSProperties} />
        ))}
        {(centre === "mic" || centre === "muted") && (
          <g className={s.glyph}>
            <rect x="28.5" y="21.5" width="7" height="13" rx="3.5" />
            <path d="M24.5 31.5a7.5 7.5 0 0 0 15 0M32 39v4" />
            {centre === "muted" && <path className={s.slash} d="M22.5 22.5l19 19" />}
          </g>
        )}
        {centre === "dot" && <circle className={s.dot} cx="32" cy="32" r="3" />}
      </svg>
    </span>
  );

  if (compact) {
    return (
      <span className={s.signal} data-state={state} data-compact>
        {visual}
        <span className={s.compactLabel}>{spoken}</span>
      </span>
    );
  }
  return (
    <div className={s.signal} data-state={state} role="status" aria-label={`Interviewer: ${spoken}`}>
      {visual}
      <span className={s.copy}>
        <small>Interviewer</small>
        <strong>{label}</strong>
        {muted && !quiet && <span className={s.muted}>Mic muted</span>}
        <span className={s.helper}>{helper}</span>
      </span>
    </div>
  );
}
