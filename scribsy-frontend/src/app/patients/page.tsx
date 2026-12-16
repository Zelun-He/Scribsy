"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Pencil, Search, Trash2, UserPlus } from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { patientName } from "@/lib/dashboard";
import type { Patient } from "@/types";
import { formatDateOfBirthWithAge } from "@/utils/date";
import styles from "../dashboard/dashboard.module.css";
import directory from "./patients.module.css";

function PatientDirectory() {
  const { user } = useAuth();
  const recent = useSearchParams().get("drill") === "active";
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      setPatients(await apiClient.getPatients());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t load patients.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const deletePatient = async (patient: Patient) => {
    if (user?.is_demo || deleting !== null) return;
    if (!window.confirm(`Delete ${patientName(patient)} (ID ${patient.id})?`))
      return;
    setDeleting(patient.id);
    setDeleteError("");
    try {
      await apiClient.deletePatient(patient.id);
      setPatients((current) => current.filter((p) => p.id !== patient.id));
    } catch (e) {
      setDeleteError(
        e instanceof Error ? e.message : "Couldn’t delete this patient.",
      );
    } finally {
      setDeleting(null);
    }
  };

  if (!user) return null;
  const query = search.trim().toLowerCase();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const matches = patients.filter((patient) => {
    if (recent && new Date(patient.updated_at).getTime() < cutoff) return false;
    return [
      patientName(patient),
      patient.email,
      patient.phone_number,
      String(patient.id),
    ].some((value) => value?.toLowerCase().includes(query));
  });
  return (
    <div className={styles.dashboard}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Clinical workspace</p>
          <h1>Patients</h1>
        </div>
        {!user.is_demo && (
          <Link className={styles.primaryButton} href="/patients/new">
            <UserPlus size={17} /> Add patient
          </Link>
        )}
      </header>

      <div className={styles.filterBar}>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            autoComplete="off"
            aria-label="Search patients"
            placeholder="Name, ID, email or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {recent && (
          <Link className={styles.rowLink} href="/patients">
            Updated in 30 days · Show all
          </Link>
        )}
        {!loading && !error && (
          <span role="status" className={styles.muted}>
            {matches.length} {matches.length === 1 ? "patient" : "patients"}
          </span>
        )}
      </div>

      {deleteError && (
        <div role="alert" className={styles.error}>
          {deleteError}
        </div>
      )}
      {error ? (
        <div role="alert" className={styles.error}>
          {error}
          <button onClick={() => void refresh()}>Retry</button>
        </div>
      ) : loading ? (
        <p className={styles.loading} role="status">
          Loading patients…
        </p>
      ) : (
        <section aria-label="Patient directory" className={styles.reviewCard}>
          {matches.length ? (
            matches.map((patient) => {
              const name = patientName(patient);
              const location = [
                patient.address,
                patient.city,
                patient.state,
                patient.zip_code,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <article className={directory.patient} key={patient.id}>
                  <div>
                    <h2>
                      <Link href={`/patients/${patient.id}`}>{name}</Link>
                    </h2>
                    <p className={styles.muted}>
                      ID {patient.id} · DOB{" "}
                      {formatDateOfBirthWithAge(patient.date_of_birth)}
                    </p>
                  </div>
                  <div className={directory.contact}>
                    {patient.phone_number && <p>{patient.phone_number}</p>}
                    {patient.email && <p>{patient.email}</p>}
                    {location && <p>{location}</p>}
                  </div>
                  <div className={directory.actions}>
                    <Link
                      className={styles.rowLink}
                      href={`/patients/${patient.id}`}
                      aria-label={`Open chart for ${name}`}
                    >
                      Open chart <ArrowRight size={15} />
                    </Link>
                    {!user.is_demo && (
                      <>
                        <Link
                          href={`/patients/${patient.id}/edit`}
                          aria-label={`Edit ${name}`}
                          title="Edit patient"
                        >
                          <Pencil size={16} />
                        </Link>
                        <button
                          onClick={() => void deletePatient(patient)}
                          disabled={deleting !== null}
                          aria-label={`Delete ${name}`}
                          title="Delete patient"
                        >
                          {deleting === patient.id ? (
                            "Deleting…"
                          ) : (
                            <Trash2 size={16} />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })
          ) : (
            <div className={styles.empty}>
              <h2>
                {query || recent ? "No matching patients" : "No patients yet"}
              </h2>
              {query ? (
                <button
                  className={styles.secondaryButton}
                  onClick={() => setSearch("")}
                >
                  Clear search
                </button>
              ) : (
                !user.is_demo && <Link href="/patients/new">Add patient</Link>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function PatientsPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading patients…</p>}>
      <PatientDirectory />
    </Suspense>
  );
}
