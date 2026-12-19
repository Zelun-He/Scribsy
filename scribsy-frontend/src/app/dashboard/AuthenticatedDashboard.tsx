"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Sunrise,
} from "lucide-react";
import type { Appointment } from "@/types";
import { useAuth } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import { useToast } from "@/lib/toast";
import {
  type DashboardData,
  needsReview,
  notesUrl,
  parseDate,
  patientName,
  previewDashboard,
  sameDay,
  timeLabel,
} from "@/lib/dashboard";
import { initials, reviewLabel, todayOverview } from "@/lib/today";
import { ProcessingJobs } from "./ProcessingJobs";
import { VisitCard } from "./VisitCard";
import d from "./dashboard.module.css";
import s from "./today.module.css";

const empty: DashboardData = { notes: [], appointments: [], patients: [] };
function Shortcut({
  label,
  value,
  total,
  hint,
  shortHint,
  tone,
  href,
}: {
  label: string;
  value: number;
  total?: number;
  hint: string;
  shortHint: string;
  tone: string;
  href: string;
}) {
  const progress = total !== undefined;
  const count = progress && total ? value + "/" + total : String(value);
  const size =
    count.length >= 6
      ? s.largeCount
      : count.length >= 4
        ? s.longFraction
        : count.length === 3
          ? s.fraction
          : "";
  return (
    <Link
      href={href}
      className={s.metric + " " + tone}
      aria-label={
        label + ", " + value + (total ? " of " + total : "") + ", " + hint
      }
    >
      <span className={s.circle} aria-hidden="true">
        <svg viewBox="0 0 82 82">
          <circle
            cx="41"
            cy="41"
            r="37"
            stroke="currentColor"
            fill="none"
            opacity=".23"
            strokeWidth={progress ? 4.5 : 2.5}
          />
          {total !== 0 && (
            <circle
              cx="41"
              cy="41"
              r="37"
              stroke="currentColor"
              fill="none"
              strokeWidth={progress ? 4.5 : 2.5}
              pathLength="100"
              strokeDasharray={
                total ? `${(100 * value) / total} 100` : undefined
              }
              strokeLinecap="round"
              transform="rotate(-90 41 41)"
            />
          )}
        </svg>
        <span className={s.scoreNumeral + " " + size}>{count}</span>
      </span>
      <span className={s.metricCaption}>
        <span>
          {label}
          <ChevronRight size={14} />
        </span>
        <small>{hint}</small>
        <small className={s.shortMetric}>{shortHint}</small>
      </span>
    </Link>
  );
}

export default function AuthenticatedDashboard({
  preview = false,
}: {
  preview?: boolean;
}) {
  const { user } = useAuth();
  const { show } = useToast();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [query, setQuery] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const request = useRef(0);
  const checkPending = useRef(false);
  const invalidateRefresh = useCallback(() => ++request.current, []);
  const refresh = useCallback(async () => {
    if ((!preview && !user) || checkPending.current) return;
    const id = invalidateRefresh();
    try {
      const snapshot = preview
        ? previewDashboard()
        : await apiClient.getDashboard();
      if (request.current !== id) return;
      setData(snapshot);
      setError("");
      setUpdated(new Date());
      window.dispatchEvent(
        new CustomEvent("scribsy:review-count", {
          detail: snapshot.notes.filter(needsReview).length,
        }),
      );
    } catch {
      if (request.current === id) setError("Could not refresh your dashboard.");
    } finally {
      if (request.current === id) setRetrying(false);
    }
  }, [preview, user, invalidateRefresh]);

  useEffect(() => {
    void refresh();
    const tick = () => {
      setNow(new Date());
      if (!preview) void refresh();
    };
    window.addEventListener("focus", tick);
    const timer = window.setInterval(tick, 60000);
    return () => {
      invalidateRefresh();
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [refresh, preview, invalidateRefresh]);

  const patients = useMemo(
    () => new Map((data?.patients ?? []).map((p) => [p.id, p])),
    [data],
  );
  const day = useMemo(() => todayOverview(data ?? empty, now), [data, now]);
  const { scheduled, remaining, next, review, signed, today, older } = day;
  // Keep the current slot in view even when earlier visits are still open.
  const agendaStart = Math.max(
    0,
    Math.min(remaining.indexOf(next), remaining.length - 4),
  );
  const destination = (url: string) => (preview ? "/login" : url);
  const start = (mode: string, id: string) => {
    if (user?.is_demo) return;
    const params = new URLSearchParams({ mode });
    if (id) params.set("patient_id", id);
    router.push(destination("/notes/new?" + params));
  };
  const checkIn = async (visit: Appointment) => {
    if (preview) {
      router.push("/login");
      return;
    }
    if (!data || error || !user || user.is_demo || checkPending.current) return;
    checkPending.current = true;
    invalidateRefresh();
    setCheckingIn(true);
    try {
      // Revalidate the exact slot before writing, even if the tab sat idle.
      const latest = await apiClient.getDashboard();
      const slot = latest.appointments.find((a) => a.id === visit.id);
      if (
        !slot ||
        slot.patient_id !== visit.patient_id ||
        slot.scheduled_at !== visit.scheduled_at ||
        !sameDay(parseDate(slot.scheduled_at), new Date()) ||
        ["completed", "cancelled", "checked_in"].includes(slot.status || "")
      ) {
        setData(latest);
        setNow(new Date());
        setUpdated(new Date());
        show(
          slot?.status === "checked_in"
            ? "Already checked in"
            : "Visit changed. Check the schedule.",
        );
        return;
      }
      const result = await apiClient.checkInAppointment(visit.id);
      setData({
        ...latest,
        appointments: latest.appointments.map((a) =>
          a.id === result.id ? result : a,
        ),
      });
      setUpdated(new Date());
      show("Patient checked in");
    } catch {
      setError("Could not confirm check-in. Refresh to check the appointment.");
    } finally {
      setCheckingIn(false);
      checkPending.current = false;
    }
  };
  const hour = now.getHours();
  const night = hour >= 18 || hour < 6;
  const Icon = night ? Moon : hour < 12 ? Sunrise : Sun;
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const needle = query.trim().toLowerCase();
  const foundPatients =
    needle && data
      ? data.patients
          .filter((p) => patientName(p).toLowerCase().includes(needle))
          .slice(0, 4)
      : [];
  const foundNotes =
    needle && data
      ? data.notes
          .filter((n) =>
            [patientName(patients.get(n.patient_id)), n.note_type, n.content]
              .join(" ")
              .toLowerCase()
              .includes(needle),
          )
          .slice(0, 4)
      : [];
  const prior = new Date(now);
  prior.setDate(now.getDate() - 1);
  function when(value: string) {
    const stamp = parseDate(value);
    return sameDay(stamp, now)
      ? "Today"
      : sameDay(stamp, prior)
        ? "Yesterday"
        : stamp.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year:
              stamp.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
          });
  }
  const clock = (date: Date) =>
    date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <div className={s.workspace + (night ? " " + s.dusk : "")}>
      <div className={s.sceneArt} aria-hidden="true" />
      <div className={s.pageIn}>
        <header className={s.welcome}>
          <div>
            <p>
              <Icon size={16} />
              {now.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}{" "}
              <span>·</span> {clock(now)}
            </p>
            <h1>
              {greeting},{" "}
              {preview
                ? "Dr. Taylor"
                : user?.is_demo
                  ? "Dr. Taylor"
                  : user?.username}
            </h1>
          </div>
          <div
            className={d.searchWrap + " " + s.searchBox}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setQuery("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setQuery("");
                event.currentTarget.querySelector("input")?.focus();
              }
            }}
          >
            <label className={d.search}>
              <Search size={17} />
              <input
                aria-label="Search patients or notes"
                placeholder="Search patients or notes"
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {needle && data && (
              <div className={d.searchResults} aria-label="Search results">
                {foundPatients.map((patient) => (
                  <Link
                    key={patient.id}
                    href={destination("/patients/" + patient.id)}
                  >
                    <span>Patient</span>
                    {patientName(patient)}
                  </Link>
                ))}
                {foundNotes.map((note) => (
                  <Link
                    key={"note-" + note.id}
                    href={destination("/notes/" + note.id)}
                  >
                    <span>
                      Note · {note.note_type} ·{" "}
                      {parseDate(note.created_at).toLocaleDateString()}
                    </span>
                    {patientName(patients.get(note.patient_id))}
                  </Link>
                ))}
                {!foundPatients.length && !foundNotes.length && (
                  <p>No matching patients or notes.</p>
                )}
              </div>
            )}
          </div>
        </header>
        {error && (
          <div className={d.error + " " + s.alert} role="alert">
            <span>
              {error} {updated && "Last updated " + clock(updated) + "."}
            </span>
            <button
              disabled={retrying}
              onClick={() => {
                setRetrying(true);
                void refresh();
              }}
            >
              <RefreshCw size={14} />
              {retrying ? "Refreshing…" : "Retry"}
            </button>
          </div>
        )}
        {!data ? (
          !error && (
            <div className={s.loading} role="status">
              Loading your dashboard…
            </div>
          )
        ) : (
          <>
            <nav className={s.metrics} aria-label="Today's work">
              <Shortcut
                label="Visits left"
                value={remaining.length}
                hint={scheduled.length + " scheduled today"}
                shortHint={scheduled.length + " today"}
                href={destination("/schedule")}
                tone={s.iris}
              />
              <Shortcut
                label="Needs review"
                value={review.length}
                hint={
                  older
                    ? older + " carried over"
                    : review.length
                      ? "All from today"
                      : "Queue clear"
                }
                shortHint={
                  older
                    ? older + " older"
                    : review.length
                      ? "Today"
                      : "Queue clear"
                }
                href={destination("/notes?filter=review")}
                tone={s.apricot}
              />
              <Shortcut
                label="Finalized"
                value={signed}
                total={today.length}
                hint={today.length ? "Today’s notes" : "No notes yet"}
                shortHint={today.length ? "Today" : "No notes yet"}
                href={destination(notesUrl("finalized", "today"))}
                tone={s.sea}
              />
            </nav>
            <VisitCard
              {...{ day, data, patients, now, preview, checkIn, start }}
              demo={!!user?.is_demo}
              stale={!!error}
              busy={checkingIn}
            />
            {process.env.NEXT_PUBLIC_PROCESSING_JOBS === "true" &&
              !preview && user && !user.is_demo && (
                <ProcessingJobs key={user.id} patients={patients} />
              )}
            <div className={s.columns}>
              <section
                className={s.panel + " " + s.reviews}
                aria-labelledby="queue-heading"
              >
                <div className={s.panelHeader}>
                  <h2 id="queue-heading">
                    <ClipboardList size={18} />
                    Review queue
                  </h2>
                  <Link href={destination("/notes?filter=review")}>
                    View all <ArrowRight size={15} />
                  </Link>
                </div>
                {review.length ? (
                  review.slice(0, 3).map((note) => {
                    const patient = patients.get(note.patient_id);
                    return (
                      <Link
                        className={s.qRow}
                        key={note.id}
                        href={destination(notesUrl("review", "all", note.id))}
                      >
                        <span
                          className={s.initials + " " + s.apricot}
                          aria-hidden="true"
                        >
                          {initials(patient)}
                        </span>
                        <span className={s.identity}>
                          <b>{patientName(patient)}</b>
                          <small>
                            {note.note_type} · {when(note.created_at)} ·{" "}
                            {timeLabel(note.created_at)}
                          </small>
                        </span>
                        <span className={s.state + " " + s.apricot}>
                          <i />
                          {reviewLabel(note)}
                        </span>
                        <ChevronRight size={17} className={s.more} />
                      </Link>
                    );
                  })
                ) : (
                  <div className={s.emptyState}>
                    <CheckCircle2 size={30} />
                    <strong>The review queue is clear</strong>
                    <p>New drafts will appear here.</p>
                  </div>
                )}
              </section>
              <section
                className={s.panel + " " + s.daily}
                aria-labelledby="today-heading"
              >
                <div className={s.panelHeader}>
                  <h2 id="today-heading">
                    <CalendarDays size={18} />
                    Today’s schedule
                  </h2>
                  <Link href={destination("/schedule")}>
                    Full day <ArrowRight size={15} />
                  </Link>
                </div>
                <div className={s.agenda}>
                  {remaining.length ? (
                    remaining
                      .slice(agendaStart, agendaStart + 4)
                      .map((appt) => {
                        const current = appt.id === next?.id;
                        return (
                          <Link
                            key={appt.id}
                            href={destination("/patients/" + appt.patient_id)}
                            className={s.aRow + (current ? " " + s.next : "")}
                          >
                            <time dateTime={appt.scheduled_at}>
                              {timeLabel(appt.scheduled_at)}
                            </time>
                            <span className={s.pin}>
                              <i />
                            </span>
                            <span className={s.identity}>
                              <b>
                                {patientName(patients.get(appt.patient_id))}
                              </b>
                              <small>{appt.title || "Visit"}</small>
                            </span>
                            {current || appt.status === "checked_in" ? (
                              <span className={s.state + " " + s.iris}>
                                {appt.status === "checked_in"
                                  ? "Checked in"
                                  : parseDate(appt.scheduled_at) < now
                                    ? "Earlier"
                                    : "Next"}
                              </span>
                            ) : (
                              <ChevronRight size={15} className={s.more} />
                            )}
                          </Link>
                        );
                      })
                  ) : (
                    <div className={s.emptyState}>
                      <CheckCircle2 size={30} />
                      <strong>
                        {scheduled.length
                          ? "All visits complete"
                          : "No visits scheduled today"}
                      </strong>
                      {!user?.is_demo && (
                        <Link href={destination("/appointments/new")}>
                          Add appointment <ArrowRight size={14} />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
            <div className={s.lower}>
              <Link href={destination(notesUrl("all", "week"))}>
                <FileText size={16} />
                This week’s notes <ChevronRight size={15} />
              </Link>
              {updated && !preview && <span>Updated {clock(updated)}</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
