"use client";

import { useState, type ReactNode } from "react";
import { AudioLines, FileText } from "lucide-react";
import type { SOAPNote, SourceLink } from "@/types";
import { SOAP_SECTIONS, TranscriptLine } from "@/lib/sample-visit";
import { SourceReader } from "./source-reader";
import styles from "./clinical-note.module.css";

function unique(text: string, part?: string | null) {
  return (
    typeof part === "string" &&
    !!part.trim() &&
    text.includes(part) &&
    text.indexOf(part) === text.lastIndexOf(part)
  );
}

interface ClinicalNoteProps {
  title?: string;
  reviewHeader?: ReactNode;
  sourceAction?: (link: SourceLink) => ReactNode;
  sourceLinks?: readonly SourceLink[];
  sourceHighlights?: readonly TranscriptLine[];
  sectionPreview?: (key: keyof SOAPNote) => ReactNode;
  metadata?: string;
  transcript: string | TranscriptLine[];
  sourceLabel?: string;
  soap: SOAPNote;
  plainNote?: string;
  approvals?: Partial<Record<keyof SOAPNote, boolean>>;
  transcriptOnly?: boolean;
  finalized?: boolean;
  compact?: boolean;
  illustration?: boolean;
  editing?: boolean;
  onSectionChange?: (key: keyof SOAPNote, value: string) => void;
  sectionControls?: (key: keyof SOAPNote) => ReactNode;
  transcriptTools?: ReactNode;
  draftTools?: ReactNode;
  actions?: ReactNode;
  caption?: ReactNode;
  children?: ReactNode;
}

export function ClinicalNote({
  title,
  reviewHeader,
  sourceHighlights,
  sourceAction,
  sourceLinks,
  sectionPreview,
  metadata,
  transcript,
  sourceLabel = "Transcript",
  soap,
  plainNote,
  approvals,
  transcriptOnly = false,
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
  const approvedCount = approvals
    ? SOAP_SECTIONS.filter((section) => approvals[section.key]).length
    : undefined;
  const sourceVisible = Array.isArray(transcript)
    ? transcript.length > 0
    : !!transcript.trim() &&
      (plainNote === undefined || transcript.trim() !== plainNote.trim());
  const split = sourceVisible && !transcriptOnly;
  const [selection, select] = useState<{
    link: SourceLink;
    trigger: HTMLButtonElement;
  }>();
  const links =
    split && !editing && !compact && typeof transcript === "string"
      ? (sourceLinks?.filter(
          (link) =>
            SOAP_SECTIONS.some(
              ({ key }) =>
                key === link.section && unique(soap[key] || "", link.text),
            ) && unique(transcript, link.source_quote),
        ) ?? [])
      : [];
  const current =
    selection && links.includes(selection.link) ? selection : undefined;

  function linkedText(key: keyof SOAPNote) {
    const text = soap[key]?.trim();
    if (!text) return null;
    const matches = links
      .filter((link) => link.section === key)
      .sort((a, b) => text.indexOf(a.text) - text.indexOf(b.text));
    if (!matches.length) return text;
    const parts: ReactNode[] = [];
    let cursor = 0;
    for (const [index, link] of matches.entries()) {
      const start = text.indexOf(link.text);
      const extra = index > 0 && matches[index - 1].text === link.text;
      if (start < cursor && !extra) continue;
      if (!extra) parts.push(text.slice(cursor, start));
      const number = matches
        .slice(0, index + 1)
        .filter((item) => item.text === link.text).length;
      parts.push(
        <button
          key={index}
          type="button"
          className={styles.sourceLink}
          aria-label={`Show source${extra ? " " + number : ""} for ${link.text}`}
          aria-pressed={current?.link === link}
          onClick={(event) => {
            select({ link, trigger: event.currentTarget });
            setShowSource(true);
          }}
        >
          {extra ? <sup> [{number}]</sup> : link.text}
        </button>,
      );
      cursor = start + link.text.length;
    }
    return [...parts, text.slice(cursor)];
  }

  function returnToDraft() {
    const trigger = current?.trigger;
    setShowSource(false);
    select(undefined);
    requestAnimationFrame(() => trigger?.focus());
  }
  const draftLabel = finalized
    ? "Finalized note"
    : plainNote !== undefined
      ? "Draft note"
      : "SOAP draft";
  return (
    <figure
      data-source={transcriptOnly || (split && showSource)}
      data-split={split}
      data-result={!compact}
      data-guided={!!reviewHeader || undefined}
      className={`${styles.card} ${compact ? styles.compact : ""}`}
      aria-label={
        illustration
          ? "Illustrative sample transcript and SOAP draft"
          : "Clinical note result"
      }
    >
      {reviewHeader ?? (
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
      )}
      {split && (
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
      )}
      <div className={styles.columns}>
        {sourceVisible && (
          <section className={styles.transcript} aria-label={sourceLabel}>
            <div className={styles.panelHeading}>
              <h2>
                {!compact && <AudioLines size={17} aria-hidden="true" />}
                {sourceLabel}
              </h2>
              {transcriptTools}
            </div>
            {!compact ? (
              <SourceReader
                source={transcript}
                label={sourceLabel}
                highlights={sourceHighlights}
                sourceTab={showSource}
                selection={current}
                sourceAction={current && sourceAction?.(current.link)}
                onReturn={returnToDraft}
              />
            ) : Array.isArray(transcript) ? (
              transcript.map((line, index) => (
                <p key={index} className={styles.transcriptLine}>
                  {line.time && <time>{line.time}</time>}
                  <span>
                    {line.speaker && <b>{line.speaker} </b>}
                    {line.text}
                  </span>
                </p>
              ))
            ) : (
              <div className={styles.rawTranscript}>{transcript}</div>
            )}
          </section>
        )}
        {!transcriptOnly && (
          <section className={styles.draft} aria-label={draftLabel}>
            <div className={styles.panelHeading}>
              <h2>
                {!compact && <FileText size={17} aria-hidden="true" />}
                {draftLabel}
              </h2>
              <span
                className={`${styles.status} ${approvals ? styles.reviewProgress : ""} ${finalized || approvedCount === SOAP_SECTIONS.length ? styles.finalStatus : ""}`}
              >
                {finalized ? (
                  "Approved & finalized"
                ) : approvedCount !== undefined ? (
                  <span role="status" className={styles.progress}>
                    {approvedCount} of {SOAP_SECTIONS.length} sections approved
                    <span className={styles.steps} aria-hidden="true">
                      {SOAP_SECTIONS.map(({ key }) => (
                        <span key={key} data-done={!!approvals?.[key]} />
                      ))}
                    </span>
                  </span>
                ) : (
                  "Needs your review"
                )}
              </span>
            </div>
            {draftTools}
            {!!links.length && (
              <p className={styles.sourceHint}>
                Select an underlined sentence to check its source.
              </p>
            )}
            {plainNote !== undefined ? (
              !sourceVisible && plainNote.trim() ? (
                <SourceReader source={plainNote} label={sourceLabel} />
              ) : (
                <p className={styles.rawTranscript}>{plainNote}</p>
              )
            ) : (
              <div className={styles.sections}>
                {SOAP_SECTIONS.map((section) => (
                  <div
                    className={styles.section}
                    key={section.key}
                    data-approved={!!approvals?.[section.key]}
                  >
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
                          {sectionPreview?.(section.key) ??
                            (linkedText(section.key) ||
                              "Not yet documented. Review the source and complete this section.")}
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
        )}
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
