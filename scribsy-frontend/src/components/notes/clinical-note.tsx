"use client";

import { useState, type ReactNode } from "react";
import { AudioLines, FileText } from "lucide-react";
import type { SOAPNote } from "@/types";
import { SOAP_SECTIONS, TranscriptLine } from "@/lib/sample-visit";
import styles from "./clinical-note.module.css";

interface ClinicalNoteProps {
  title: string;
  metadata?: string;
  transcript: string | TranscriptLine[];
  sourceLabel?: string;
  soap: SOAPNote;
  plainNote?: string;
  approvedCount?: number;
  finalized?: boolean;
  compact?: boolean;
  illustration?: boolean;
  editing?: boolean;
  onSectionChange?: (key: keyof SOAPNote, value: string) => void;
  sectionControls?: (key: keyof SOAPNote) => ReactNode;
  transcriptTools?: ReactNode;
  draftTools?: ReactNode;
  actions?: ReactNode;
  caption?: string;
  children?: ReactNode;
}

export function ClinicalNote({
  title,
  metadata,
  transcript,
  sourceLabel = "Transcript",
  soap,
  plainNote,
  approvedCount,
  finalized = false,
  compact = false,
  illustration = false,
  editing = false,
  onSectionChange,
  sectionControls,
  transcriptTools,
  draftTools,
  actions,
  caption,
  children,
}: ClinicalNoteProps) {
  const [showSource, setShowSource] = useState(false);
  const draftLabel = finalized
    ? "Finalized note"
    : plainNote !== undefined
      ? "Draft note"
      : "SOAP draft";
  return (
    <figure
      data-source={showSource}
      className={`${styles.card} ${compact ? styles.compact : ""}`}
      aria-label={
        illustration
          ? "Illustrative sample transcript and SOAP draft"
          : "Clinical note result"
      }
    >
      <header className={styles.header}>
        <div>
          {illustration ? (
            <AudioLines
              size={22}
              className={styles.waveIcon}
              aria-hidden="true"
            />
          ) : (
            <span
              className={`${styles.dot} ${finalized ? styles.finalDot : ""}`}
            />
          )}
          <strong>{title}</strong>
        </div>
        {metadata && <span className={styles.meta}>{metadata}</span>}
      </header>
      <div className={styles.switcher} role="group" aria-label="Visit view">
        <button
          type="button"
          aria-pressed={!showSource}
          onClick={() => setShowSource(false)}
        >
          <FileText size={16} /> {draftLabel}
        </button>
        <button
          type="button"
          aria-pressed={showSource}
          onClick={() => setShowSource(true)}
        >
          <AudioLines size={16} /> {sourceLabel}
        </button>
        {compact && <span className={styles.status}>Needs review</span>}
      </div>
      <div className={styles.columns}>
        <section className={styles.transcript} aria-label={sourceLabel}>
          <div className={styles.panelHeading}>
            <h2>{sourceLabel}</h2>
            {transcriptTools}
          </div>
          {Array.isArray(transcript) ? (
            transcript.map((line, index) => (
              <p key={index} className={styles.transcriptLine}>
                {line.time && <time>{line.time}</time>}
                <span>
                  {line.speaker && <b>{line.speaker} </b>}
                  {line.text}
                </span>
              </p>
            ))
          ) : transcript.trim() ? (
            <div className={styles.rawTranscript}>{transcript}</div>
          ) : (
            <div className={styles.noTranscript}>
              <p>No recording transcript attached.</p>
              <p>You can still review and finalize a manually written note.</p>
            </div>
          )}
        </section>
        <section className={styles.draft} aria-label={draftLabel}>
          <div className={styles.panelHeading}>
            <h2>{draftLabel}</h2>
            <span
              className={`${styles.status} ${finalized || approvedCount === SOAP_SECTIONS.length ? styles.finalStatus : ""}`}
            >
              {finalized ? (
                "Approved & finalized"
              ) : approvedCount !== undefined ? (
                <span role="status">
                  {approvedCount} of {SOAP_SECTIONS.length} sections approved
                </span>
              ) : (
                "Needs your review"
              )}
            </span>
          </div>
          {draftTools}
          {plainNote !== undefined ? (
            <p className={styles.rawTranscript}>{plainNote}</p>
          ) : (
            <div className={styles.sections}>
              {SOAP_SECTIONS.map((section) => (
                <div className={styles.section} key={section.key}>
                  <span className={styles.letter} aria-hidden="true">
                    {section.letter}
                  </span>
                  <div className={styles.sectionBody}>
                    {!compact && (
                      <div className={styles.sectionHeading}>
                        <h3>{section.title}</h3>
                        {sectionControls?.(section.key)}
                      </div>
                    )}
                    {editing ? (
                      <textarea
                        aria-label={section.title}
                        rows={4}
                        value={soap[section.key]}
                        onChange={(event) =>
                          onSectionChange?.(section.key, event.target.value)
                        }
                      />
                    ) : (
                      <p
                        className={
                          !soap[section.key]?.trim() ? styles.missing : ""
                        }
                      >
                        {soap[section.key]?.trim() ||
                          "Not yet documented. Review the source and complete this section."}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {children}
          {!compact && actions && (
            <div className={styles.actions}>{actions}</div>
          )}
        </section>
      </div>
      {caption && (
        <figcaption className={styles.caption}>
          {caption}
          {compact && actions}
        </figcaption>
      )}
    </figure>
  );
}
