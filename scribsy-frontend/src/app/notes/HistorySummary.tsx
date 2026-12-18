import Link from "next/link";
import {
  type DashboardData,
  isFinalized,
  needsReview,
  noteStages,
  noteStage,
  parseDate,
} from "@/lib/dashboard";
import type { Note } from "@/types";
import styles from "../dashboard/dashboard.module.css";

export function HistorySummary({
  data,
  week,
}: {
  data: DashboardData;
  week?: Note[];
}) {
  if (week) {
    const stages = (["draft", "ready", "edited", "finalized"] as const).map(
      (filter) => ({
        ...noteStages[filter],
        value: week.filter((note) => noteStage(note) === filter).length,
        filter,
      }),
    );
    return (
      <section className={styles.weekCard} aria-labelledby="week-heading">
        <div className={styles.sectionTop}>
          <h2 id="week-heading">This week’s notes</h2>
          <span className={styles.muted}>{week.length} total</span>
        </div>
        <div className={styles.stages}>
          {stages.map((stage) => (
            <Link
              key={stage.label}
              className={styles.stage}
              href={`/notes?filter=${stage.filter}&range=week`}
            >
              <strong>{stage.value}</strong>
              <b>{stage.label}</b>
              <small>{stage.hint}</small>
            </Link>
          ))}
        </div>
      </section>
    );
  }
  const finalized = data.notes.filter(isFinalized).length;
  const activeSince = new Date();
  activeSince.setMonth(activeSince.getMonth() - 24);
  const activePatients = new Set(
    data.notes
      .filter(
        (note) =>
          parseDate(note.created_at) >= activeSince || needsReview(note),
      )
      .map((note) => note.patient_id),
  ).size;
  // A savings value alone can come from a fixture. Require both timing inputs.
  const timings = data.notes.flatMap((note) => {
    const baseline = note.baseline_time_minutes;
    const actual = note.actual_time_minutes;
    if (baseline == null || baseline <= 0 || actual == null || actual < 0) return [];
    return [{ baseline, actual }];
  });
  const minutesSaved = timings.reduce(
    (total, { baseline, actual }) => total + Math.max(0, baseline - actual),
    0,
  );
  const commonBaseline = timings[0]?.baseline;
  const timingHint = !timings.length
    ? "No note timings recorded yet"
    : timings.every(({ baseline }) => baseline === commonBaseline)
      ? `Counts only time under ${commonBaseline} min per note`
      : "Counts only time below each note’s baseline";
  return (
    <section className={styles.metrics} aria-label="Practice totals">
      <Link href={"/notes"}>
        <h2>Notes saved</h2>
        <strong>{data.notes.length}</strong>
        <small>All time</small>
      </Link>
      <Link href={"/patients"}>
        <h2>Active patients</h2>
        <strong>{activePatients}</strong>
        <small>Recent notes or pending review</small>
      </Link>
      <Link href={"/notes?filter=finalized"}>
        <h2>Finalized</h2>
        <strong>
          {finalized} <span>of {data.notes.length}</span>
        </strong>
        <progress
          aria-label="Finalized notes"
          value={finalized}
          max={Math.max(1, data.notes.length)}
        />
      </Link>
      <Link href={"/notes"}>
        <h2>Est. time saved</h2>
        <strong>{timings.length ? `${minutesSaved}m` : "—"}</strong>
        <small>{timingHint}</small>
      </Link>
    </section>
  );
}
