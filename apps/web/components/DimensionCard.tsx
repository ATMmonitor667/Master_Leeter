"use client";

import {
  DIMENSION_LABELS,
  MOMENT_LABELS,
  type DimensionScore,
  confidenceLabel,
  relativeTime,
  scoreLabel,
} from "../lib/report";
import styles from "../app/Screens.module.css";

/**
 * One rubric dimension as a row on the shared rubric grid: name, estimate,
 * meter and reading aligned across rows, then the rationale and the evidence.
 *
 * The evidence is not a footnote or a disclosure triangle — it sits directly
 * under the score, always visible. A report whose justification is one click
 * away is a report people read as a verdict, and this product's whole claim is
 * that its scores are auditable. Each timestamp links to that moment in the
 * "What happened" timeline.
 *
 * Confidence is rendered as words next to the score rather than a number
 * somewhere else, because "2.5, little evidence" and "2.5, well evidenced" are
 * different claims and should not look alike.
 */
export function DimensionCard({
  dimension,
  startedAt,
}: {
  dimension: DimensionScore;
  startedAt: string;
}) {
  const confidence = confidenceLabel(dimension.confidence);

  return (
    <article className={styles.dimension}>
      <h3>{DIMENSION_LABELS[dimension.dimension] ?? dimension.dimension}</h3>
      <span className={styles.score}>
        {dimension.score.toFixed(1)} / 4<small>estimate</small>
      </span>
      <div className={styles.bar} aria-hidden="true">
        <span style={{ width: `${Math.max(0, Math.min(100, dimension.score * 25))}%` }} />
      </div>
      <span className={styles.read}>
        {scoreLabel(dimension.score)} · <span data-tone={confidence.tone}>{confidence.text}</span>
      </span>

      <p>{dimension.rationale}</p>

      {dimension.evidence.length > 0 ? (
        <ul className={styles.evidence}>
          {dimension.evidence.map((moment) => (
            <li key={`${moment.seq}-${moment.evidenceHash}`}>
              <a className={`${styles.anchor} mono`} href={`#ev-${moment.seq}`}
                aria-label={`Evidence at ${relativeTime(moment.occurredAt, startedAt)}`}>
                {relativeTime(moment.occurredAt, startedAt)}
              </a>
              <span>
                <span>
                  {MOMENT_LABELS[moment.kind] ?? moment.kind}
                  {moment.codeRevision !== undefined ? ` · rev ${moment.codeRevision}` : ""}
                  {" — "}
                </span>
                {moment.summary}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.weak}>
          {/* Saying so is more honest than an empty section that looks like a
              rendering bug. */}
          No evidence was captured for this dimension, so the score above is a
          weak signal.
        </p>
      )}
    </article>
  );
}
