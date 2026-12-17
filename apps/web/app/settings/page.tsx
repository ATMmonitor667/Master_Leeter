"use client";
import styles from "../Screens.module.css";
import { Navigation, Footer } from "../../components/Shell";
import { useEffect, useState } from "react";
import { Button, Segmented } from "../../components/ui/Primitives";
import { apiFetch, SignInRequired } from "../../lib/api-client";

import { usePreferences } from "../../components/Preferences";

/**
 * One preferences sheet. Appearance and accessibility first; practice-data
 * erasure and account deletion sit below a separate rule, each with its exact
 * scope, its receipt and its errors next to the action.
 */

interface DeletionReceipt {
  sessionIds: string[];
  eventsRedacted: number;
  reportsDeleted: number;
  unreachable: string[];
}

const THEMES = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
] as const;

export default function SettingsPage() {
  const {
    theme,
    setTheme,
    fontSize,
    setFontSize,
    readCaptions,
    setReadCaptions,
  } = usePreferences();
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState<"erase" | "account" | null>(null);
  const [eraseError, setEraseError] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DeletionReceipt | null>(null);
  const [accountConfirmation, setAccountConfirmation] = useState("");
  const [preview, setPreview] = useState<{
    sessions: number;
    completed: number;
    active: number;
  } | null>(null);
  const [previewError, setPreviewError] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        let cursor: string | null = null;
        let total = 0,
          completed = 0;
        do {
          const response = await apiFetch(
            "/v1/interview-sessions?" +
              new URLSearchParams({
                limit: "20",
                ...(cursor ? { cursor } : {}),
              }),
          );
          if (!response.ok) throw new Error("Unavailable");
          const page = (await response.json()) as {
            sessions: Array<{ endedAt: string | null }>;
            nextCursor: string | null;
          };
          total += page.sessions.length;
          completed += page.sessions.filter((item) => item.endedAt).length;
          cursor = page.nextCursor;
          if (!active) return;
        } while (cursor);
        setPreview({ sessions: total, completed, active: total - completed });
      } catch {
        if (active) setPreviewError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function erasePracticeData() {
    if (confirmation !== "DELETE") return;
    setBusy("erase");
    setEraseError(null);
    try {
      const response = await apiFetch("/v1/privacy/account", {
        method: "DELETE",
      });
      const result = (await response
        .json()
        .catch(() => ({}))) as DeletionReceipt & { error?: string };
      if (!response.ok) {
        const message =
          result.error === "END_SESSION_BEFORE_DELETION"
            ? "Finish your active interview before erasing all practice data."
            : (result.error ?? `Deletion failed (${response.status}).`);
        throw new Error(message);
      }
      setReceipt(result);
      setConfirmation("");
    } catch (cause) {
      if (cause instanceof SignInRequired)
        window.location.replace("/login?next=%2Fsettings");
      else
        setEraseError(cause instanceof Error ? cause.message : "Deletion failed.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAccount() {
    if (accountConfirmation !== "DELETE ACCOUNT") return;
    setBusy("account");
    setAccountError(null);
    try {
      const response = await apiFetch("/v1/privacy/account/identity", {
        method: "DELETE",
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        const message =
          result.error === "END_SESSION_BEFORE_DELETION"
            ? "Finish your active interview before deleting your account."
            : result.error === "ACCOUNT_DELETION_PENDING"
              ? "Practice-data deletion is still being completed. Please retry account deletion shortly."
              : "Account deletion is temporarily unavailable. Please retry.";
        throw new Error(message);
      }
      const { authClient } = await import("../../lib/auth");
      await authClient().auth.signOut({ scope: "local" });
      window.location.replace("/");
    } catch (cause) {
      if (cause instanceof SignInRequired)
        window.location.replace("/login?next=%2Fsettings");
      else
        setAccountError(
          cause instanceof Error ? cause.message : "Account deletion failed.",
        );
      setBusy(null);
    }
  }

  return (
    <section className={`${styles.page} ${styles.narrow}`}>
      <Navigation />
      <header className={styles.head} data-enter>
        <div>
          <h1>Settings</h1>
          <p>
            Preferences are saved on this device. Export individual interviews
            from History. Raw microphone audio is not retained.
          </p>
        </div>
      </header>

      <div className={styles.sheet} data-enter="1">
        <h2 className={styles.groupTitle} style={{ marginTop: 0 }}>Appearance</h2>
        <div className={styles.setting}>
          <span className={styles.settingLabel} id="theme-label">Colour theme</span>
          <div className={styles.settingBody}>
            <Segmented legend="Colour theme" hideLegend name="theme" value={theme} onChange={setTheme} options={THEMES} />
            <p>System follows your device. Currently selected: {theme}.</p>
          </div>
        </div>
        <div className={styles.setting}>
          <span className={styles.settingLabel}>Editor font size</span>
          <div className={styles.settingBody}>
            <Segmented legend="Editor font size" hideLegend name="editor-font" value={fontSize} onChange={setFontSize}
              options={[14, 16, 18].map((size) => ({ value: size, label: `${size}px` }))} />
          </div>
        </div>

        <h2 className={styles.groupTitle}>Accessibility</h2>
        <div className={styles.setting}>
          <span className={styles.settingLabel}>Captions</span>
          <div className={styles.settingBody}>
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={readCaptions}
                onChange={(event) => setReadCaptions(event.target.checked)}
              />
              <span>Read final candidate captions with a screen reader</span>
            </label>
            <p>
              Interviewer speech is delivered through audio. Captions show your
              speech.
            </p>
          </div>
        </div>

        <div className={styles.danger}>
          <h2 className={styles.groupTitle}>Data and account</h2>
          {receipt && (
            <section className={styles.receipt} role="status">
              <h2>Practice data deletion completed</h2>
              <p>
                {receipt.sessionIds.length} interview
                {receipt.sessionIds.length === 1 ? "" : "s"} hidden,{" "}
                {receipt.eventsRedacted} event payloads redacted, and{" "}
                {receipt.reportsDeleted} report
                {receipt.reportsDeleted === 1 ? "" : "s"} removed.
              </p>
              {receipt.unreachable.length > 0 && (
                <p className={styles.warn}>
                  Some systems could not be reached. Keep this page open and
                  contact support before assuming deletion is complete.
                </p>
              )}
              <a className="secondary-button" href="/history">
                Return to history
              </a>
            </section>
          )}
          <div className={styles.setting}>
            <h3>Erase all practice data</h3>
            <div className={styles.settingBody}>
              <p>
                Removes interview access, candidate-authored event content,
                generated reports, resume preparation data, and stored consent
                history. Your sign-in identity is kept.
              </p>
              <p>
                Active interviews must be completed first. This action cannot be
                undone.
              </p>
              <p>
                {preview
                  ? `${preview.sessions} interviews in this account: ${preview.completed} completed and ${preview.active} active. Generated reports, resume preparation data, and consent records are included in deletion; their counts are not available in this preview.`
                  : previewError
                    ? "Interview counts are unavailable. Deletion still applies to all practice data in this account."
                    : "Loading the interview counts for this account…"}
              </p>
              {eraseError && <p role="alert" className="error-banner">{eraseError}</p>}
              <label htmlFor="delete-confirmation">
                Type <strong>DELETE</strong> to confirm
              </label>
              <div className={styles.confirm}>
                <input
                  id="delete-confirmation"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  autoComplete="off"
                  disabled={busy !== null}
                />
                <Button variant="danger" loading={busy === "erase"} busyLabel="Erasing…"
                  disabled={busy !== null || confirmation !== "DELETE"} onClick={() => void erasePracticeData()}>
                  Erase practice data
                </Button>
              </div>
            </div>
          </div>
          <div className={styles.setting}>
            <h3>Delete account</h3>
            <div className={styles.settingBody}>
              <p>
                First completes the practice-data deletion above, then
                permanently removes your Supabase sign-in identity. It cannot be
                undone.
              </p>
              {accountError && <p role="alert" className="error-banner">{accountError}</p>}
              <label htmlFor="account-delete-confirmation">
                Type <strong>DELETE ACCOUNT</strong> to confirm
              </label>
              <div className={styles.confirm}>
                <input
                  id="account-delete-confirmation"
                  value={accountConfirmation}
                  onChange={(event) => setAccountConfirmation(event.target.value)}
                  autoComplete="off"
                  disabled={busy !== null}
                />
                <Button variant="danger" loading={busy === "account"} busyLabel="Deleting…"
                  disabled={busy !== null || accountConfirmation !== "DELETE ACCOUNT"} onClick={() => void deleteAccount()}>
                  Delete account
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <Footer />
    </section>
  );
}
