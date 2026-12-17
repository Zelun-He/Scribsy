import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type DashboardData,
  previewDashboard,
  noteRange,
  notesUrl,
} from "../src/lib/dashboard";
import {
  matchingVisit,
  reviewLabel,
  todayOverview,
  visitChoice,
} from "../src/lib/today";

const now = new Date(2026, 10, 9, 10, 20);
const at = (minutes: number) => new Date(+now + minutes * 60000).toISOString();
const fixture = previewDashboard();
const slot = { ...fixture.appointments[0], scheduled_at: at(30) };
const draft = { ...fixture.notes[0], created_at: at(-60) };
const empty: DashboardData = { patients: [], notes: [], appointments: [] };

test("The visit takes priority at 30 minutes and when checked in", () => {
  const data = { ...empty, appointments: [slot], notes: [draft] };
  assert.equal(todayOverview(data, now).focus, "visit");
  const later = { ...slot, scheduled_at: at(31) };
  assert.equal(
    todayOverview({ ...data, appointments: [later] }, now).focus,
    "review",
  );
  assert.equal(
    todayOverview(
      { ...data, appointments: [{ ...later, status: "checked_in" }] },
      now,
    ).focus,
    "visit",
  );
  assert.equal(
    todayOverview(
      { ...data, appointments: [{ ...slot, scheduled_at: at(-20) }] },
      now,
    ).focus,
    "visit",
  );
  assert.equal(
    todayOverview(
      { ...data, appointments: [{ ...slot, status: "completed" }] },
      now,
    ).focus,
    "review",
  );
});

test("Review includes older drafts, progress counts just today's non-cancelled notes", () => {
  const yesterday = { ...draft, id: 503, created_at: at(-1440) };
  const notes = [
    draft,
    yesterday,
    { ...draft, id: 504, status: "cancelled" },
    { ...draft, id: 505, signed_at: at(-1) },
  ];
  const result = todayOverview({ ...empty, notes }, now);
  assert.deepEqual(
    result.review.map((n) => n.id),
    [503, draft.id],
  );
  assert.deepEqual(
    [result.today.length, result.signed, result.older],
    [2, 1, 1],
  );
  assert.equal(reviewLabel(fixture.notes[1]), "Plan missing");
  assert.equal(reviewLabel(fixture.notes[2]), "Transcript only");
  assert.equal(
    todayOverview({ ...empty, notes }, new Date(2026, 10, 10, 0, 0)).today
      .length,
    0,
  );
  assert.equal(
    notesUrl("finalized", noteRange("today"), 505),
    "/notes/505?filter=finalized&range=today",
  );
  assert.equal(notesUrl("all", noteRange("unknown")), "/notes");
});

test("A completed day, an empty day, and cancellations stay distinct", () => {
  assert.equal(todayOverview(empty, now).focus, "new");
  assert.equal(
    todayOverview(
      { ...empty, appointments: [{ ...slot, status: "completed" }] },
      now,
    ).focus,
    "complete",
  );
  const removed = todayOverview(
    {
      ...empty,
      appointments: [
        { ...slot, status: "cancelled" },
        { ...slot, scheduled_at: at(1440) },
      ],
    },
    now,
  );
  assert.equal(removed.focus, "new");
  assert.equal(removed.remaining.length, 0);
});

test("Refresh cannot move a selection to another patient, date or appointment", () => {
  const choice = visitChoice(String(slot.patient_id), slot);
  assert.equal(matchingVisit(choice, [slot]), slot);
  for (const update of [
    { id: 999 },
    { patient_id: 982 },
    { scheduled_at: at(50) },
    { status: "completed" },
    { status: "cancelled" },
  ]) {
    assert.equal(matchingVisit(choice, [{ ...slot, ...update }]), undefined);
  }
});
