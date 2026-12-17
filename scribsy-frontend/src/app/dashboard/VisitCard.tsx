"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Clock3,
  FilePenLine,
  Mic,
  PenLine,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import type { Appointment, Patient } from "@/types";
import {
  type DashboardData,
  parseDate,
  patientName,
  notesUrl,
  timeLabel,
} from "@/lib/dashboard";
import {
  initials,
  matchingVisit,
  type todayOverview,
  visitChoice,
} from "@/lib/today";
import d from "./dashboard.module.css";
import s from "./today.module.css";

const methods = [
  {
    mode: "record",
    title: "Record visit",
    icon: Mic,
    action: "Start recording",
  },
  {
    mode: "upload",
    title: "Upload audio",
    icon: Upload,
    action: "Choose audio",
  },
  { mode: "type", title: "Type notes", icon: PenLine, action: "Start typing" },
] as const;
type Choice = ReturnType<typeof visitChoice>;
type Props = {
  data: DashboardData;
  patients: Map<number, Patient>;
  day: ReturnType<typeof todayOverview>;
  now: Date;
  preview: boolean;
  demo: boolean;
  busy: boolean;
  stale: boolean;
  checkIn: (visit: Appointment) => void;
  start: (mode: string, patientId: string) => void;
};

export function VisitCard({
  data,
  patients,
  day,
  now,
  preview,
  demo,
  busy,
  stale,
  checkIn,
  start,
}: Props) {
  const [selected, setSelected] = useState<Choice | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [method, setMethod] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const destination = (path: string) => (preview ? "/login" : path);
  const { next, focus, review } = day;
  const current = methods[method];

  // Pin the first displayed visit, including its time. The minute refresh
  // must never silently retarget a visible recording or check-in control.
  const suggested =
    next && focus === "visit"
      ? visitChoice(String(next.patient_id), next)
      : null;
  if (!selected && suggested && !demo) setSelected(suggested);
  const choice = selected ?? suggested ?? visitChoice("");
  const visit = matchingVisit(choice, day.remaining);
  const patient = choice.patientId
    ? patients.get(Number(choice.patientId))
    : undefined;
  const changed = Boolean(choice.appointmentId !== undefined && !visit);
  const invalid = changed || Boolean(choice.patientId && !patient);
  const checked = visit?.status === "checked_in";
  const minutes = visit
    ? Math.ceil((+parseDate(visit.scheduled_at) - +now) / 60000)
    : 0;
  const reset = () => {
    setExpanded(false);
    setSelected(null);
    setMethod(0);
  };
  const openSetup = () => {
    setSelected(visitChoice(""));
    setExpanded(true);
  };
  const chart = patient ? (
    <Link href={destination(`/patients/${patient.id}`)}>Open chart</Link>
  ) : null;
  const patientActions = patient ? (
    <div className={d.nextActions + " " + s.patientActions}>
      {visit && !demo && (
        <button
          disabled={checked || busy || stale}
          onClick={() => checkIn(visit)}
        >
          {checked ? "Checked in" : busy ? "Checking in…" : "Check in"}
        </button>
      )}
      {chart}
    </div>
  ) : null;

  if (invalid && !demo) {
    return (
      <section className={s.focusBox} aria-label="Visit changed">
        <div className={s.mainFocus}>
          <div className={s.activeInfo}>
            <h2>
              {changed ? "This visit has changed" : "Patient unavailable"}
            </h2>
            <p role="status">Confirm the patient before starting a note.</p>
          </div>
          <div className={s.solo}>
            <button className={d.startButton} onClick={openSetup}>
              Select a patient
            </button>
            {changed && (
              <button className={s.adjust} onClick={reset}>
                Return to today
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (!selected && (focus === "review" || focus === "complete")) {
    const draft = focus === "review" ? review[0] : null;
    return (
      <section
        className={s.focusBox}
        aria-label={draft ? "Between visits" : "Day complete"}
      >
        <div className={s.mainFocus}>
          <div className={s.who}>
            <div className={s.focusIcon + " " + (draft ? s.apricot : s.sea)}>
              {draft ? <ClipboardList size={27} /> : <CheckCheck size={30} />}
            </div>
            <div className={s.activeInfo}>
              <div className={s.contextTag}>
                <span
                  className={s.marker + " " + (draft ? s.apricot : s.sea)}
                />
                {draft
                  ? next
                    ? "Between visits"
                    : "Needs review"
                  : "Day complete"}
              </div>
              <h2>
                {draft
                  ? day.older
                    ? `${day.older} ${day.older === 1 ? "draft" : "drafts"} carried over`
                    : "Review your oldest draft"
                  : "You’re all caught up"}
              </h2>
              <p>
                {draft ? (
                  <>
                    {patientName(patients.get(draft.patient_id))} ·{" "}
                    {draft.note_type}
                    {next
                      ? " · Next visit at " + timeLabel(next.scheduled_at)
                      : ""}
                  </>
                ) : (
                  <>
                    No visits left · {day.signed}{" "}
                    {day.signed === 1 ? "note" : "notes"} finalized today
                  </>
                )}
              </p>
            </div>
          </div>
          <div className={s.solo}>
            {draft ? (
              <Link
                href={destination(notesUrl("review", "all", draft.id))}
                className={d.startButton}
              >
                Review draft <ArrowRight size={16} />
              </Link>
            ) : (
              <Link href={destination("/schedule")} className={d.startButton}>
                View schedule <ArrowRight size={16} />
              </Link>
            )}
            {demo ? (
              <Link href="/sample-visit" className={s.adjust}>
                Review sample <ArrowRight size={14} />
              </Link>
            ) : (
              <button className={s.adjust} onClick={openSetup}>
                Start a new note <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const launch = demo ? (
    <Link className={d.startButton} href="/sample-visit">
      Review sample <ArrowRight size={16} />
    </Link>
  ) : (
    <button
      className={d.startButton}
      onClick={() => start(current.mode, choice.patientId)}
    >
      {current.mode === "record" ? (
        <span className={d.recordDot} />
      ) : (
        <current.icon size={15} />
      )}{" "}
      {current.action}
    </button>
  );
  return (
    <section
      className={s.focusBox + " " + s.visitFocus}
      aria-label="Visit and note setup"
      onKeyDown={(e) => {
        if (
          expanded &&
          e.key === "Escape" &&
          !(e.target instanceof HTMLSelectElement)
        ) {
          setExpanded(false);
          trigger.current?.focus();
        }
      }}
    >
      <header className={s.visitHead}>
        <div className={s.visitState} role="status">
          <span className={s.marker + " " + (checked ? s.sea : s.iris)} />
          <strong>
            {visit
              ? checked
                ? "Checked in"
                : minutes < 0
                  ? "Scheduled visit"
                  : "Next visit"
              : demo
                ? "Sample visit"
                : patient
                  ? "Selected patient"
                  : "Note setup"}
          </strong>
          {visit && !checked && minutes >= 0 && minutes < 60 && (
            <span className={s.visitETA}>
              {minutes === 0 ? "Now" : `In ${minutes} min`}
            </span>
          )}
        </div>
        {demo ? (
          <Link href="/sample-visit?edit=1" className={s.adjust}>
            Edit sample <ArrowRight size={14} />
          </Link>
        ) : (
          <button
            ref={trigger}
            className={s.adjust}
            aria-expanded={expanded}
            aria-controls="visit-config"
            aria-label="Change patient or method"
            onClick={() => {
              if (!selected) setSelected(choice);
              setExpanded(!expanded);
            }}
          >
            <SlidersHorizontal size={15} />
            <span>
              Change<span className={s.fullAdjust}> patient or method</span>
            </span>
            <ChevronDown size={15} />
          </button>
        )}
      </header>
      <div id="visit-config" hidden={!expanded}>
        {expanded && (
          <div className={s.captureOptions + " " + s.visitSetup}>
            <div>
              <label className={s.smallLabel} htmlFor="capture-patient">
                Patient <span>Optional</span>
              </label>
              <div className={d.patientPicker}>
                <div className={d.patientValue}>
                  <span aria-hidden="true">
                    {patient ? patientName(patient) : "Select a patient"}
                  </span>
                  {visit && (
                    <small id="capture-visit">
                      {visit.title || "Visit"}{" "}
                      <time dateTime={visit.scheduled_at}>
                        · {timeLabel(visit.scheduled_at)}
                      </time>
                    </small>
                  )}
                </div>
                <ChevronDown size={17} aria-hidden="true" />
                <select
                  id="capture-patient"
                  value={choice.patientId}
                  aria-describedby={visit ? "capture-visit" : undefined}
                  onChange={(event) => {
                    const id = event.target.value;
                    setSelected(
                      visitChoice(
                        id,
                        next && String(next.patient_id) === id
                          ? next
                          : undefined,
                      ),
                    );
                  }}
                >
                  <option value="">Select a patient</option>
                  {data.patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {patientName(p)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {patientActions}
            <div className={s.modePicker}>
              <div className={s.smallLabel}>Note capture method</div>
              <div
                role="group"
                aria-label="Note capture method"
                className={d.modes}
              >
                {methods.map((item, i) => (
                  <button
                    key={item.mode}
                    aria-pressed={i === method}
                    className={i === method ? d.selectedMode : ""}
                    onClick={() => setMethod(i)}
                  >
                    <item.icon size={16} />
                    <strong>{item.title}</strong>
                  </button>
                ))}
              </div>
            </div>
            {launch}
            {(focus === "review" ||
              focus === "complete" ||
              (next && choice.appointmentId !== next.id)) && (
              <button className={s.adjust} onClick={reset}>
                Return to today
              </button>
            )}
          </div>
        )}
      </div>
      {!expanded && (
        <div className={s.mainFocus}>
          <div className={s.who}>
            <div className={s.focusIcon + " " + s.iris} aria-hidden="true">
              {patient ? initials(patient) : <FilePenLine size={25} />}
            </div>
            <div className={s.activeInfo}>
              <h2>
                {patient
                  ? patientName(patient)
                  : demo
                    ? "Try a sample visit"
                    : "New note"}
              </h2>
              <p>
                {visit ? (
                  <>
                    <time dateTime={visit.scheduled_at}>
                      <Clock3 size={14} />
                      {timeLabel(visit.scheduled_at)}
                    </time>
                    <span className={s.metaSep}>·</span>
                    {visit.title || "Visit"}
                  </>
                ) : demo ? (
                  "Fictional data · View only"
                ) : patient ? (
                  "No visit linked"
                ) : (
                  "Patient optional"
                )}
              </p>
            </div>
          </div>
          <div className={s.ctaRow}>
            {patientActions}
            {launch}
          </div>
        </div>
      )}
    </section>
  );
}
