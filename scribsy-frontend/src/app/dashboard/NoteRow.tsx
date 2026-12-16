import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Paperclip } from "lucide-react";
import type { Note, Patient } from "@/types";
import {
  needsReview,
  noteStage,
  noteStages,
  parseDate,
  patientName,
  soapFields,
} from "@/lib/dashboard";
import { SOAP_SECTIONS } from "@/lib/sample-visit";
import styles from "./dashboard.module.css";

export function NoteRow({
  note,
  patient,
  href,
  children,
}: {
  note: Note;
  patient?: Patient;
  href: string;
  children?: ReactNode;
}) {
  const fields = soapFields(note);
  const stage = noteStage(note);
  const review = needsReview(note);
  const name = patientName(patient);
  const missing = SOAP_SECTIONS.filter((_, i) => !fields[i]).map(
    (s) => s.title,
  );
  const summary =
    review && fields.some(Boolean) && missing.length
      ? "Missing " + missing.join(", ")
      : note.soap_subjective ||
        note.transcript ||
        note.content.split("=== GENERATED SOAP NOTE ===")[0];
  const date = parseDate(note.created_at).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <article className={styles.reviewRow}>
      <div className={styles.reviewContent}>
        <div className={styles.rowTitle}>
          <h3>
            <Link href={href}>{name}</Link>
          </h3>
          <span className={`${styles.status} ${styles[stage]}`}>
            {noteStages[stage].label}
          </span>
        </div>
        <p className={styles.muted}>
          <span className="capitalize">{note.note_type}</span> · {date}
          {note.audio_file && (
            <span className="inline-flex items-center gap-1 ml-2">
              <Paperclip size={12} /> Audio
            </span>
          )}
        </p>
        {summary && <p className={styles.excerpt}>{summary}</p>}
      </div>
      <div className={styles.rowActions}>
        {review && (
          <div
            className={styles.soapFlags}
            role="img"
            aria-label={
              missing.length
                ? "Missing SOAP sections, " + missing.join(", ")
                : "All SOAP sections documented"
            }
          >
            {SOAP_SECTIONS.map((section, index) => (
              <span
                key={section.key}
                className={fields[index] ? styles.complete : styles.missing}
                title={
                  section.title + (fields[index] ? " present" : " missing")
                }
              >
                {section.letter}
              </span>
            ))}
          </div>
        )}
        <Link
          className={styles.rowLink}
          href={href}
          aria-label={`${review ? "Review draft" : "View note"} for ${name}, ${date}`}
        >
          {review ? "Review draft" : "View note"} <ArrowRight size={15} />
        </Link>
        {children}
      </div>
    </article>
  );
}
