import type { Appointment, Note, Patient } from "@/types";
import {
  type DashboardData,
  isFinalized,
  needsReview,
  parseDate,
  sameDay,
  soapFields,
} from "./dashboard";

export function todayOverview(data: DashboardData, now: Date) {
  const scheduled = data.appointments
    .filter(
      (a) =>
        a.status !== "cancelled" && sameDay(parseDate(a.scheduled_at), now),
    )
    .sort((a, b) => +parseDate(a.scheduled_at) - +parseDate(b.scheduled_at));
  const remaining = scheduled.filter((a) => a.status !== "completed");
  // A late visit is still open. Prefer checked-in patients and the next
  // scheduled slot over an older visit that hasn't been marked complete.
  const next =
    remaining.find((a) => a.status === "checked_in") ??
    remaining.find((a) => parseDate(a.scheduled_at) >= now) ??
    remaining[0];
  const review = data.notes
    .filter(needsReview)
    .sort(
      (a, b) =>
        +parseDate(a.created_at) - +parseDate(b.created_at) || a.id - b.id,
    );
  const today = data.notes.filter(
    (n) => n.status !== "cancelled" && sameDay(parseDate(n.created_at), now),
  );
  const signed = today.filter(isFinalized).length;
  const older = review.filter(
    (n) => !sameDay(parseDate(n.created_at), now),
  ).length;
  const soon =
    next &&
    (next.status === "checked_in" ||
      +parseDate(next.scheduled_at) - +now <= 30 * 60000);
  const focus =
    !soon && review.length
      ? "review"
      : next
        ? "visit"
        : scheduled.length || today.length
          ? "complete"
          : "new";
  return { scheduled, remaining, next, review, today, signed, older, focus };
}

export function initials(patient?: Patient) {
  return patient
    ? (
        patient.first_name.trim().charAt(0) + patient.last_name.trim().charAt(0)
      ).toUpperCase()
    : "?";
}

export function reviewLabel(note: Note) {
  const fields = soapFields(note);
  if (!fields.some(Boolean))
    return note.transcript?.trim() ? "Transcript only" : "Draft";
  const missing = ["Subjective", "Objective", "Assessment", "Plan"].filter(
    (_, index) => !fields[index],
  );
  if (!missing.length) return "Ready for review";
  return missing.length === 1
    ? missing[0] + " missing"
    : missing.length + " sections missing";
}

export function visitChoice(patientId: string, visit?: Appointment) {
  return {
    patientId,
    appointmentId: visit?.id,
    scheduledAt: visit?.scheduled_at,
  };
}

export function matchingVisit(
  choice: ReturnType<typeof visitChoice>,
  appointments: Appointment[],
) {
  return appointments.find(
    (a) =>
      a.id === choice.appointmentId &&
      String(a.patient_id) === choice.patientId &&
      a.scheduled_at === choice.scheduledAt &&
      a.status !== "completed" &&
      a.status !== "cancelled",
  );
}
