"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCheck,
  Download,
  FileCheck2,
  Link2,
  MessageSquareQuote,
  PencilLine,
  Plus,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Wordmark } from "@/components/wordmark";
import { DemoLoginButton } from "@/components/demo-login-button";
import { useAuth } from "@/lib/auth";
import { ClinicalNote } from "@/components/notes/clinical-note";
import { ApprovalDialog } from "@/components/notes/approval-dialog";
import {
  SAMPLE_DETAIL,
  SAMPLE_SOAP,
  SAMPLE_SOURCES,
  SAMPLE_TRANSCRIPT,
  SOAP_SECTIONS,
} from "@/lib/sample-visit";
import { exportSamplePDF } from "@/lib/sample-export";
import type { SOAPNote } from "@/types";
import styles from "@/components/notes/note-workspace.module.css";
import demo from "./sample-visit.module.css";

type Section = keyof SOAPNote;
const painSource = [SAMPLE_DETAIL.source];
const corrected = SAMPLE_SOAP.subjective + " " + SAMPLE_DETAIL.sentence;

function SourceLink({
  section,
  active,
  onSelect,
}: {
  section: Section;
  active: boolean;
  onSelect: () => void;
}) {
  const excerpt = useRef<HTMLQuoteElement>(null);
  useEffect(() => {
    if (active && excerpt.current?.offsetHeight) {
      excerpt.current.scrollIntoView({ block: "nearest" });
    }
  }, [active]);
  const turns = SAMPLE_SOURCES[section];
  const time =
    turns.length === 1
      ? turns[0].time
      : turns[0].time + "–" + turns[turns.length - 1].time;
  const title = SOAP_SECTIONS.find(({ key }) => key === section)?.title;
  return (
    <>
      <button
        type="button"
        className={demo.sourceLink}
        aria-pressed={active}
        aria-label={title + " source at " + time}
        onClick={onSelect}
      >
        <Link2 size={14} aria-hidden="true" />
        {time}
      </button>
      {active && (
        <blockquote ref={excerpt} className={demo.excerpts}>
          {turns.map((turn) => (
            <p key={turn.time}>
              <strong>{turn.speaker}</strong> {turn.text}
            </p>
          ))}
        </blockquote>
      )}
    </>
  );
}

function SampleVisit() {
  const params = useSearchParams();
  const { user } = useAuth();
  const [soap, setSoap] = useState({ ...SAMPLE_SOAP });
  const [mode, setMode] = useState<"review" | "edit" | "final">(
    params.get("edit") === "1" ? "edit" : "review",
  );
  const [source, setSource] = useState<Section | null>(null);
  const [revision, setRevision] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const guide = useRef<HTMLElement>(null);
  const correction = useRef<HTMLElement>(null);
  const suggestion = useRef<HTMLButtonElement>(null);
  const editing = mode === "edit";
  const finalized = mode === "final";
  const added = soap.subjective === corrected;
  const canSuggest = soap.subjective === SAMPLE_SOAP.subjective;
  const complete = Object.values(soap).every((value) => value.trim());
  const highlights = source
    ? SAMPLE_SOURCES[source]
    : canSuggest || added
      ? painSource
      : undefined;

  useEffect(() => {
    if (!source) return;
    const frame = requestAnimationFrame(() => {
      const quote = guide.current
        ?.closest("figure")
        ?.querySelector("mark[data-linked]");
      if (quote?.getClientRects().length)
        quote.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [source]);

  function showReview() {
    setSource(null);
    setError("");
    // Return to the draft tab and clear any local transcript search.
    setRevision((v) => v + 1);
  }

  function reset() {
    setSoap({ ...SAMPLE_SOAP });
    setMode("review");
    showReview();
  }

  function toggleDetail() {
    // Never replace a visitor's own text or undo edits in other sections.
    if (!canSuggest && !added) return;
    setSoap({
      ...soap,
      subjective: added ? SAMPLE_SOAP.subjective : corrected,
    });
    showReview();
    requestAnimationFrame(() => {
      suggestion.current?.focus({ preventScroll: true });
      correction.current?.scrollIntoView({ block: "nearest" });
    });
  }

  function changeMode(next: "edit" | "review" | "final") {
    setMode(next);
    setError("");
    requestAnimationFrame(() => {
      const heading = guide.current;
      if (!heading) return;
      const field = heading.closest("figure")?.querySelector("textarea");
      (next === "edit" ? field : heading)?.focus({ preventScroll: true });
      if (heading.getBoundingClientRect().top < 0)
        heading.scrollIntoView({ block: "start" });
    });
  }

  async function exportPDF(approve = false) {
    if (busy || !complete) return;
    setBusy(true);
    setError("");
    try {
      await exportSamplePDF(soap);
      if (approve) changeMode("final");
    } catch {
      setError("Could not create the sample PDF. Please try again.");
    } finally {
      setConfirmOpen(false);
      setBusy(false);
    }
  }

  const Icon = finalized
    ? FileCheck2
    : editing || !complete
      ? PencilLine
      : added || !canSuggest
        ? CheckCheck
        : MessageSquareQuote;
  const introduction = (
    <header
      ref={guide}
      tabIndex={-1}
      className={demo.guide}
      data-done={finalized || (complete && !editing && !canSuggest)}
      aria-label="Sample review"
    >
      <span className={demo.icon}>
        <Icon size={22} aria-hidden="true" />
      </span>
      <div className={demo.prompt} role="status" aria-atomic="true">
        {finalized ? (
          <>
            <strong>Sample PDF created</strong>
            <p>
              It includes the note you approved and the original transcript. No
              patient record was created.
            </p>
          </>
        ) : editing ? (
          <>
            <strong>Edit the sample draft</strong>
            <p>
              Check the original wording with the timestamps. Use fictional
              details only.
            </p>
          </>
        ) : !complete ? (
          <>
            <strong>The draft still has an empty section</strong>
            <p>Use Edit to finish the note before exporting.</p>
          </>
        ) : added ? (
          <>
            <strong>Pain location added to Subjective</strong>
            <p>
              Check the highlighted sentence, then approve and export the note.
            </p>
          </>
        ) : canSuggest ? (
          <>
            <strong>Where on the ankle does it hurt?</strong>
            <p>
              At {SAMPLE_DETAIL.source.time} the patient says, “
              {SAMPLE_DETAIL.source.text}”
            </p>
          </>
        ) : (
          <>
            <strong>Sample changes saved in this preview</strong>
            <p>Review your edits against the transcript before exporting.</p>
          </>
        )}
      </div>
      {finalized ? (
        user ? (
          <Link className={styles.secondaryButton} href="/dashboard">
            Return to dashboard
          </Link>
        ) : (
          <DemoLoginButton className={styles.secondaryButton} />
        )
      ) : !editing && (added || canSuggest) ? (
        <button
          type="button"
          className={styles.secondaryButton}
          ref={suggestion}
          onClick={toggleDetail}
        >
          {added ? (
            <>
              <Undo2 size={16} /> Undo
            </>
          ) : (
            <>
              <Plus size={16} /> Add to Subjective
            </>
          )}
        </button>
      ) : null}
    </header>
  );

  return (
    <div className={styles.samplePage + " " + demo.page}>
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
      <main className={styles.workspace + " " + demo.workspace}>
        <header className={demo.heading}>
          <p>
            <span>Sample visit</span> <span aria-hidden="true">·</span>{" "}
            <span>Fictional data</span>
          </p>
          <h1>Right ankle injury</h1>
          <button
            onClick={reset}
            className={styles.quietButton}
            disabled={busy}
          >
            <RotateCcw size={15} /> Reset sample
          </button>
        </header>
        <span className="sr-only" role="status" aria-atomic="true">
          {source &&
            SAMPLE_SOURCES[source]
              .map((turn) => turn.speaker + " said “" + turn.text + "”")
              .join(" ")}
        </span>
        <ClinicalNote
          key={revision}
          reviewHeader={introduction}
          transcript={SAMPLE_TRANSCRIPT}
          sourceHighlights={highlights}
          soap={soap}
          finalized={finalized}
          editing={editing}
          sectionControls={(key) => (
            <SourceLink
              section={key}
              active={source === key}
              onSelect={() => setSource(source === key ? null : key)}
            />
          )}
          sectionPreview={(key) =>
            key === "subjective" && added ? (
              <>
                {SAMPLE_SOAP.subjective}{" "}
                <mark ref={correction} className={demo.added}>
                  {SAMPLE_DETAIL.sentence}
                </mark>
              </>
            ) : undefined
          }
          onSectionChange={(key, value) =>
            setSoap((previous) => ({ ...previous, [key]: value }))
          }
          caption={
            <>
              {error ? (
                <span className={demo.message} role="alert">
                  {error}
                </span>
              ) : !complete ? (
                <span className={demo.message} role="status">
                  Complete all four sections to approve the sample.
                </span>
              ) : (
                <span className={demo.hint}>
                  {finalized ? (
                    <>
                      <FileCheck2 size={17} /> Approved sample · PDF ready
                    </>
                  ) : (
                    <>
                      <Link2 size={16} /> Select a timestamp to check the
                      original words.
                    </>
                  )}
                </span>
              )}
              <div className={styles.actions}>
                {editing ? (
                  <button
                    className={styles.primaryButton}
                    onClick={() => changeMode("review")}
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
                      onClick={() => changeMode("edit")}
                    >
                      Edit
                    </button>
                    <button
                      className={styles.primaryButton}
                      disabled={busy || !complete}
                      onClick={() => setConfirmOpen(true)}
                    >
                      Approve & export
                    </button>
                  </>
                )}
              </div>
            </>
          }
        />
        <p className={styles.notice + " " + demo.notice}>
          This example uses a prepared transcript and draft. Edits clear when
          you leave or reset.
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
