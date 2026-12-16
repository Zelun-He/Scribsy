"use client";

import { Suspense, useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Wordmark } from "@/components/wordmark";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useSearchParams } from "next/navigation";
import { Download, RotateCcw } from "lucide-react";
import { ClinicalNote } from "@/components/notes/clinical-note";
import { ApprovalDialog } from "@/components/notes/approval-dialog";
import { SAMPLE_SOAP, SAMPLE_TRANSCRIPT } from "@/lib/sample-visit";
import { exportSamplePDF } from "@/lib/sample-export";
import styles from "@/components/notes/note-workspace.module.css";

function SampleVisit() {
  const params = useSearchParams();
  const { user } = useAuth();
  const [soap, setSoap] = useState({ ...SAMPLE_SOAP });
  const [editing, setEditing] = useState(false);
  const [finalized, setFinalized] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setEditing(params.get("edit") === "1");
  }, [params]);
  const reset = () => {
    setSoap({ ...SAMPLE_SOAP });
    setFinalized(false);
    setEditing(false);
    setError("");
  };
  const exportPDF = async (approve = false) => {
    setBusy(true);
    setError("");
    try {
      await exportSamplePDF(soap);
      if (approve) setFinalized(true);
      setConfirmOpen(false);
    } catch {
      setConfirmOpen(false);
      setError("Could not create the sample PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.samplePage}>
      <nav className={styles.sampleNav} aria-label="Sample navigation">
        <Link href="/">
          <Wordmark />
        </Link>
        <div className={styles.sampleLinks}>
          <ThemeToggle compact />
          {user ? (
            <Link href="/dashboard">Dashboard</Link>
          ) : (
            <Link href="/register">Create account</Link>
          )}
        </div>
      </nav>
      <main className={styles.workspace}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Sample visit</p>
            <h1>Right ankle injury</h1>
            <p>Fictional data. Changes stay in this preview.</p>
          </div>
          <button onClick={reset} className={styles.quietButton}>
            <RotateCcw size={15} /> Reset sample
          </button>
        </header>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <ClinicalNote
          title="Visit record"
          metadata="09:42 · 06:18"
          transcript={SAMPLE_TRANSCRIPT}
          soap={soap}
          finalized={finalized}
          editing={editing}
          onSectionChange={(key, value) =>
            setSoap((previous) => ({ ...previous, [key]: value }))
          }
          caption={
            !editing &&
            !finalized &&
            !Object.values(soap).every((value) => value.trim())
              ? "Complete all four sections to approve the sample."
              : undefined
          }
          actions={
            editing ? (
              <button
                className={styles.primaryButton}
                onClick={() => setEditing(false)}
              >
                Save sample changes
              </button>
            ) : finalized ? (
              <button
                className={styles.primaryButton}
                onClick={() => void exportPDF()}
                disabled={busy}
              >
                <Download size={15} />
                {busy ? "Exporting…" : "Download PDF"}
              </button>
            ) : (
              <>
                <button
                  className={styles.secondaryButton}
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
                <button
                  className={styles.primaryButton}
                  disabled={
                    busy || !Object.values(soap).every((value) => value.trim())
                  }
                  onClick={() => setConfirmOpen(true)}
                >
                  Approve & export
                </button>
              </>
            )
          }
        />
        <p className={styles.notice}>
          {user && !user.is_demo ? (
            <Link href="/dashboard" className="underline">
              Return to your dashboard
            </Link>
          ) : (
            <>
              <Link className="underline" href="/login">
                Sign in
              </Link>{" "}
              to record a visit and save your own notes.
            </>
          )}
        </p>
        <ApprovalDialog
          sample
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => void exportPDF(true)}
          busy={busy}
        />
      </main>
    </div>
  );
}
export default function SampleVisitPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading sample visit…</p>}>
      <SampleVisit />
    </Suspense>
  );
}
