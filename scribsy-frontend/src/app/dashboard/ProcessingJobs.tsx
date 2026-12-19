"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, CheckCircle2, CircleAlert, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClinicalNote } from "@/components/notes/clinical-note";
import { apiClient, type ProcessingJob } from "@/lib/api";
import { patientName } from "@/lib/dashboard";
import type { Patient } from "@/types";
import s from "./today.module.css";

function describe(job: ProcessingJob) {
  if (job.state === "ready") return "Draft ready";
  if (job.state === "failed") {
    if (job.transcript_available) return "Transcript ready · Draft unavailable";
    return job.error_code === "no_speech"
      ? "No speech detected"
      : "Transcription failed";
  }
  if (job.state === "queued" && job.attempts) return "Waiting to retry";
  if (job.stage === "draft") return "Preparing draft";
  return job.state === "queued" ? "Queued" : "Transcribing";
}

export function ProcessingJobs({
  patients,
}: {
  patients: Map<number, Patient>;
}) {
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState<Awaited<
    ReturnType<typeof apiClient.visitResult>
  > | null>(null);
  const router = useRouter();

  useEffect(() => {
    let stale = false;
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    async function poll() {
      if (document.hidden || pending || stale) return;
      clearTimeout(timer);
      pending = true;
      let delay = 10000;
      try {
        const items = await apiClient.processingJobs();
        if (stale) return;
        setJobs(items);
        setOffline(false);
        setOpen((prev) =>
          items.some((j) => j.id === prev?.id && j.version === prev.version)
            ? prev
            : null,
        );
        delay = items.some((j) => j.state === "running" || j.state === "queued")
          ? 1500
          : 30000;
      } catch {
        if (!stale) setOffline(true);
      } finally {
        pending = false;
        if (!stale) timer = setTimeout(poll, delay);
      }
    }
    void poll();
    document.addEventListener("visibilitychange", poll);
    return () => {
      stale = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh]);

  async function act(
    job: ProcessingJob,
    action: "preview" | "save" | "retry" | "dismiss",
  ) {
    if (busy) return;
    if (
      action === "dismiss" &&
      !window.confirm("Delete this unsaved visit and its processing data?")
    )
      return;
    setBusy(job.id);
    setMessage("");
    try {
      if (action === "preview") {
        setOpen(
          open?.id === job.id ? null : await apiClient.visitResult(job.id),
        );
      } else {
        const updated = await apiClient.updateVisitJob(job, action);
        setOpen(null);
        if (updated?.note_id) router.push("/notes/" + updated.note_id);
        setRefresh((n) => n + 1);
      }
    } catch {
      setMessage(
        "Could not update this visit. Check its current status and try again.",
      );
      setRefresh((n) => n + 1);
    } finally {
      setBusy("");
    }
  }

  if (!jobs.length && !offline && !message) return null;

  return (
    <section className={s.panel + " mt-5"} aria-labelledby="processing-title">
      <div className={s.panelHeader}>
        <h2 id="processing-title">
          <AudioLines size={19} aria-hidden="true" /> Background visits
        </h2>
      </div>
      {offline && (
        <p role="status">
          Couldn’t refresh visit progress. Retrying automatically.
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      {jobs.map((j) => {
        const failed = j.state === "failed";
        const done = j.state === "ready";
        const Icon = done ? CheckCircle2 : failed ? CircleAlert : Clock3;
        const preview =
          open?.id === j.id && open.version === j.version ? open : null;
        return (
          <article
            key={j.id}
            className="border-t border-[var(--rule)] py-4"
            aria-busy={busy === j.id}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <strong>{patientName(patients.get(j.patient_id))}</strong> ·{" "}
                {j.note_type}
                <p
                  role="status"
                  className="flex items-center gap-2 text-sm"
                  style={{
                    color: done
                      ? "var(--sea)"
                      : failed
                        ? "var(--apricot)"
                        : "var(--iris)",
                  }}
                >
                  <Icon aria-hidden="true" size={15} />
                  {describe(j)}
                </p>
                <small className="text-[var(--mut)]">
                  Expires{" "}
                  {new Date(j.expires_at).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </small>
              </div>
              <div className="flex flex-wrap gap-2">
                {failed && j.error_code !== "no_speech" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => act(j, "retry")}
                  >
                    Retry {j.transcript_available ? "draft" : "transcription"}
                  </Button>
                )}
                {(done || failed) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!busy}
                    onClick={() => act(j, "dismiss")}
                  >
                    Dismiss
                  </Button>
                )}
                {j.transcript_available && (done || failed) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!!busy}
                    aria-expanded={!!preview}
                    onClick={() => act(j, "preview")}
                  >
                    {preview ? "Close preview" : "Review visit"}
                  </Button>
                )}
              </div>
            </div>
            {preview && (
              <div className="mt-4">
                <ClinicalNote
                  title={preview.summary ? "Visit draft" : "Transcript ready"}
                  transcript={preview.transcript}
                  sourceLinks={preview.evidence?.links}
                  transcriptOnly={!preview.summary}
                  soap={
                    preview.summary ?? {
                      subjective: "",
                      objective: "",
                      assessment: "",
                      plan: "",
                    }
                  }
                  caption="Save for review to edit this note before signing."
                />
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    disabled={!!busy}
                    onClick={() => act(j, "save")}
                  >
                    Save for review
                  </Button>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
