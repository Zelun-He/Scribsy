"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Search, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { apiClient } from "@/lib/api";
import {
  DashboardData,
  noteStage,
  noteRange,
  sameDay,
  noteFilters,
  currentFilter,
  notesUrl,
  needsReview,
  parseDate,
  patientName,
  weekDays,
} from "@/lib/dashboard";
import { HistorySummary } from "./HistorySummary";
import { NoteRow } from "../dashboard/NoteRow";
import styles from "../dashboard/dashboard.module.css";

function NotesList() {
  const { user } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const filter = currentFilter(params.get("filter"));
  const range = noteRange(params.get("range"));
  const [data, setData] = useState<DashboardData>({
    notes: [],
    patients: [],
    appointments: [],
  });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      setData(await apiClient.getDashboard());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load notes");
    } finally {
      setLoading(false);
    }
  }, [user]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const patients = new Map(
    data.patients.map((patient) => [patient.id, patient]),
  );
  const now = new Date();
  const start = weekDays(now)[0];
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const notes = data.notes.filter((note) => {
    if (filter === "review") {
      if (!needsReview(note)) return false;
    } else if (filter !== "all" && noteStage(note) !== filter) return false;
    const created = parseDate(note.created_at);
    if (
      range === "today" &&
      (!sameDay(created, now) || note.status === "cancelled")
    )
      return false;
    if (range === "week" && (created < start || created >= end)) return false;
    return [
      patientName(patients.get(note.patient_id)),
      note.note_type,
      note.content,
      note.soap_subjective,
      note.soap_objective,
      note.soap_assessment,
      note.soap_plan,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  });
  if (filter === "review")
    notes.sort(
      (a, b) =>
        +parseDate(a.created_at) - +parseDate(b.created_at) || a.id - b.id,
    );
  const exportPDF = async (id: number) => {
    setExportError(null);
    setBusy(id);
    try {
      const blob = await apiClient.exportNotePDF(id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `note-${id}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(id);
    } finally {
      setBusy(null);
    }
  };
  if (!user) return null;
  return (
    <div className={styles.dashboard}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>
            {range === "week"
              ? "This week"
              : range === "today"
                ? "Today"
                : "Clinical documentation"}
          </p>
          <h1>{filter === "review" ? "Review queue" : "Notes history"}</h1>
        </div>
        <Link
          href={user.is_demo ? "/sample-visit" : "/notes/new?mode=type"}
          className={styles.primaryButton}
        >
          <Plus size={15} className="inline mr-2" />
          {user.is_demo ? "Try sample visit" : "New note"}
        </Link>
      </header>
      {error && (
        <div className={styles.error} role="alert">
          {error}
          <button onClick={() => void refresh()}>Retry</button>
        </div>
      )}
      <div className={styles.filterBar}>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search notes"
            placeholder="Search patient or note"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          className={styles.mobileFilter}
          aria-label="Note status"
          value={filter}
          onChange={(event) =>
            router.push(notesUrl(event.target.value, range), { scroll: false })
          }
        >
          {noteFilters.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="Date range"
          value={range}
          onChange={(event) =>
            router.push(notesUrl(filter, noteRange(event.target.value)), {
              scroll: false,
            })
          }
        >
          <option value="all">All dates</option>
          <option value="today">Today</option>
          <option value="week">This week</option>
        </select>
      </div>
      <div className={styles.filterBar}>
        <nav className={styles.filters} aria-label="Filter notes">
          {noteFilters.map(([key, label]) => (
            <Link
              key={key}
              href={notesUrl(key, range)}
              scroll={false}
              aria-current={key === filter ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        {!loading && !error && (
          <span role="status" className={styles.muted}>
            {notes.length} {notes.length === 1 ? "note" : "notes"}
          </span>
        )}
      </div>
      {!loading &&
        !error &&
        filter === "all" &&
        range === "week" &&
        !search && <HistorySummary data={data} week={notes} />}
      <section className={styles.reviewCard} aria-label="Notes">
        {loading ? (
          <p className={styles.loading} role="status">
            Loading your notes…
          </p>
        ) : error ? null : notes.length ? (
          notes.map((note) => (
            <NoteRow
              key={note.id}
              note={note}
              patient={patients.get(note.patient_id)}
              href={notesUrl(filter, range, note.id)}
            >
              <button
                onClick={() => void exportPDF(note.id)}
                disabled={busy !== null}
                className="text-xs font-semibold underline underline-offset-4"
                aria-label={`Export PDF for ${patientName(patients.get(note.patient_id))}, note ${note.id}`}
              >
                {busy === note.id ? "Exporting…" : "Export PDF"}
              </button>
              {exportError === note.id && (
                <span role="alert" className="text-destructive text-sm">
                  Export failed. Try again.
                </span>
              )}
            </NoteRow>
          ))
        ) : (
          <div className={styles.empty}>
            <h2>
              {search
                ? "No matching notes"
                : filter === "review"
                  ? "You’re all caught up"
                  : "No notes in this view"}
            </h2>
            {search || range !== "all" || filter !== "all" ? (
              <button
                className={styles.secondaryButton}
                onClick={() => {
                  setSearch("");
                  router.push("/notes");
                }}
              >
                Clear all filters
              </button>
            ) : (
              <Link
                href={user.is_demo ? "/sample-visit" : "/notes/new?mode=type"}
              >
                {user.is_demo ? "Try a sample visit" : "Create a clinical note"}
              </Link>
            )}
          </div>
        )}
      </section>
      {!loading && !error && filter === "all" && range === "all" && !search && (
        <HistorySummary data={data} />
      )}
    </div>
  );
}

export default function NotesPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading notes…</p>}>
      <NotesList />
    </Suspense>
  );
}
