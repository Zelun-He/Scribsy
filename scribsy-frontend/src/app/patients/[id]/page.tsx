'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { 
  ArrowLeftIcon,
  DocumentTextIcon,
  UserIcon,
  PhoneIcon,
  EnvelopeIcon,
  MapPinIcon,
  CalendarIcon,
  PencilIcon,
  EyeIcon
} from '@heroicons/react/24/outline';
import { isFinalized } from "@/lib/dashboard";
import { apiClient } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { calculateAgeFromISO, formatLocalDate } from '@/utils/date';
import { Patient, Note, Appointment } from '@/types';

export default function PatientProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [notesLoading, setNotesLoading] = useState(true);
  const [appointmentsLoading, setAppointmentsLoading] = useState(true);
  const [error, setError] = useState('');

  // Appointment create form state
  const [showApptForm, setShowApptForm] = useState(false);
  const [apptTitle, setApptTitle] = useState('Follow-up');
  const [apptNote, setApptNote] = useState('');
  const [apptType, setApptType] = useState<'Appointment' | 'Follow-up'>('Follow-up');
  const [titleTouched, setTitleTouched] = useState(false);
  const toLocalInput = (d: Date) => {
    const pad = (n: number) => n.toString().padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  };
  const defaultWhen = new Date();
  defaultWhen.setHours(defaultWhen.getHours() + 24);
  const [apptWhen, setApptWhen] = useState(toLocalInput(defaultWhen));
  // Reschedule modal state
  const [reschedOpen, setReschedOpen] = useState(false);
  const [reschedAppt, setReschedAppt] = useState<Appointment | null>(null);
  const [reschedWhen, setReschedWhen] = useState('');

  useEffect(() => {
    console.log('Patient profile page loaded with params:', params);
    console.log('Auth loading:', authLoading, 'User:', user);
    
    if (authLoading) {
      console.log('Still loading auth, waiting...');
      return;
    }
    
    if (!user) {
      console.log('No user found, redirecting to login');
      router.push('/login');
      return;
    }
    
    if (params.id) {
      console.log('Fetching data for patient ID:', params.id);
      fetchPatient(params.id as string);
      fetchPatientNotes(params.id as string);
      fetchAppointments(params.id as string);
    } else {
      console.log('No patient ID found in params');
      setError('No patient ID provided');
      setLoading(false);
    }
  }, [params.id, user, authLoading, router, params]);

  const fetchPatient = async (patientId: string) => {
    console.log('Fetching patient with ID:', patientId);
    try {
      const fetchedPatient = await apiClient.getPatient(parseInt(patientId));
      console.log('Fetched patient:', fetchedPatient);
      setPatient(fetchedPatient);
      setError('');
    } catch (err) {
      console.error('Error fetching patient:', err);
      setError(`Failed to fetch patient details: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setLoading(false);
    }
  };

  const fetchPatientNotes = async (patientId: string) => {
    console.log('Fetching notes for patient ID:', patientId);
    try {
      const fetchedNotes = await apiClient.getNotes({
        patient_id: parseInt(patientId),
        limit: 100 // Get more notes for patient history
      });
      console.log('Fetched notes:', fetchedNotes);
      setNotes(fetchedNotes);
    } catch (err) {
      console.error('Error fetching patient notes:', err);
      // Don't set error here, as patient details might still load
    } finally {
      setNotesLoading(false);
    }
  };

  const fetchAppointments = async (patientId: string) => {
    try {
      const appts = await apiClient.getPatientAppointments(parseInt(patientId));
      setAppointments(appts);
    } catch (err) {
      console.error('Error fetching appointments:', err);
    } finally {
      setAppointmentsLoading(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short'
    });
  };

  const calculateAge = (dateOfBirth: string) => calculateAgeFromISO(dateOfBirth);

  // Appointments helpers
  const now = new Date();
  const upcomingAppts = appointments
    .filter(a => new Date(a.scheduled_at) >= now)
    .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());
  const nextAppt = upcomingAppts[0];
  const otherAppts = upcomingAppts.slice(1);

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case 'signed':
      case 'completed':
        return 'bg-slate-100 text-slate-800 dark:bg-slate-900/20 dark:text-slate-300';
      case 'pending_review':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300';
      case 'draft':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900/20 dark:text-gray-300';
      default:
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-300';
    }
  };

  // Reschedule helpers
  const openResched = (appt: Appointment) => {
    const d = new Date(appt.scheduled_at);
    setReschedAppt(appt);
    setReschedWhen(toLocalInput(d));
    setReschedOpen(true);
  };
  const closeResched = () => { setReschedOpen(false); setReschedAppt(null); };
  const saveResched = async () => {
    if (!reschedAppt) return;
    try {
      const iso = new Date(reschedWhen).toISOString();
      const updated = await apiClient.updateAppointment(reschedAppt.id, { scheduled_at: iso });
      setAppointments(prev => prev.map(a => a.id === updated.id ? updated : a));
      closeResched();
    } catch (e) {
      console.error('Failed to reschedule', e);
    }
  };

  if (authLoading || loading) {
    return (
      <DashboardLayout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-600"></div>
        </div>
      </DashboardLayout>
    );
  }

  if (error) {
    return (
      <DashboardLayout>
        <div className="max-w-7xl mx-auto space-y-6 [overflow-wrap:anywhere]">
          <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-md p-4">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          </div>
          <Link href="/patients" className="inline-flex items-center py-2 text-sm text-muted-foreground hover:underline">
              <ArrowLeftIcon className="w-4 h-4 mr-2" />Back to patients
            </Link>
        </div>
      </DashboardLayout>
    );
  }

  if (!patient) {
    return (
      <DashboardLayout>
        <div className="max-w-7xl mx-auto space-y-6 [overflow-wrap:anywhere]">
          <p className="text-center text-gray-500 dark:text-gray-400">Patient not found</p>
          <Link href="/patients" className="inline-flex items-center py-2 text-sm text-muted-foreground hover:underline">
              <ArrowLeftIcon className="w-4 h-4 mr-2" />Back to patients
            </Link>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto space-y-6 [overflow-wrap:anywhere]">
        {/* Header */}
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/patients" className="inline-flex items-center py-2 text-sm text-muted-foreground hover:underline">
              <ArrowLeftIcon className="w-4 h-4 mr-2" />Back to patients
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
                {patient.first_name} {patient.last_name}
              </h1>
              <p className="text-gray-600 dark:text-gray-400 mt-1">
                Patient ID: #{patient.id} • {calculateAge(patient.date_of_birth)} years old • DOB: {formatLocalDate(patient.date_of_birth)}
              </p>
            </div>
          </div>
          <Link className="button-primary inline-flex items-center py-2 px-4 text-sm font-medium" href={user?.is_demo ? "/sample-visit" : `/notes/new?patient_id=${patient.id}`}>
            <DocumentTextIcon className="w-4 h-4 mr-2" />
            {user?.is_demo ? "Try sample visit" : "New note"}
          </Link>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Patient Details + Appointments (left column) */}
          <div className="lg:col-span-1 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center">
                  <UserIcon className="w-5 h-5 mr-2" />
                  Patient Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Demographics */}
                <div className="space-y-3">
                  <h4 className="font-medium text-gray-900 dark:text-gray-100">Demographics</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2">
                      <CalendarIcon className="w-4 h-4 text-gray-400" />
                      <span className="text-gray-600 dark:text-gray-400">
                        Born: {formatLocalDate(patient.date_of_birth)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Contact Information */}
                <div className="space-y-3">
                  <h4 className="font-medium text-gray-900 dark:text-gray-100">Contact Information</h4>
                  <div className="space-y-2 text-sm">
                    {patient.phone_number && (
                      <div className="flex items-center gap-2">
                        <PhoneIcon className="w-4 h-4 text-gray-400" />
                        <span className="text-gray-600 dark:text-gray-400">{patient.phone_number}</span>
                      </div>
                    )}
                    {patient.email && (
                      <div className="flex items-center gap-2">
                        <EnvelopeIcon className="w-4 h-4 text-gray-400" />
                        <span className="text-gray-600 dark:text-gray-400">{patient.email}</span>
                      </div>
                    )}
                    {!patient.phone_number && !patient.email && (
                      <span className="text-muted-foreground italic">No contact information on file</span>
                    )}
                  </div>
                </div>

                {/* Address */}
                <div className="space-y-3">
                  <h4 className="font-medium text-gray-900 dark:text-gray-100">Address</h4>
                  <div className="space-y-2 text-sm">
                    {patient.address ? (
                      <div className="flex items-start gap-2">
                        <MapPinIcon className="w-4 h-4 text-gray-400 mt-0.5" />
                        <div className="text-gray-600 dark:text-gray-400">
                          <div>{patient.address}</div>
                          {patient.city && patient.state && (
                            <div>{patient.city}, {patient.state} {patient.zip_code}</div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted-foreground italic">No address on file</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Appointments (moved here under Patient Information) */}
            <Card>
              <CardHeader>
                <div className="flex flex-wrap gap-3 items-center justify-between">
                  <CardTitle className="flex items-center">
                    <CalendarIcon className="w-5 h-5 mr-2" />
                    Appointments ({upcomingAppts.length})
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={!!user?.is_demo}
                      onClick={() => setShowApptForm((v)=>!v)}
                      className="px-3 py-2 text-sm rounded-md bg-slate-600 text-white hover:bg-slate-700"
                    >
                      {showApptForm ? 'Close' : 'New'}
                    </button>
                  </div>
                </div>
                <CardDescription>
                  Manage scheduled visits for {patient.first_name} {patient.last_name}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {showApptForm && (
                  <div className="mb-4 p-3 border rounded-md border-gray-200 dark:border-gray-700">
                    <div className="grid grid-cols-1 gap-3">
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Type</label>
                        <div className="inline-flex items-center gap-2 mb-2">
                          {(['Appointment','Follow-up'] as const).map((t) => (
                            <button
                              key={t}
                              onClick={() => { setApptType(t); if (!titleTouched || apptTitle === 'Follow-up' || apptTitle === 'Appointment') setApptTitle(t); }}
                              className={`px-3 py-1 text-xs rounded-md border ${apptType===t? 'bg-slate-100 border-slate-300 text-slate-800 dark:bg-slate-900/20 dark:border-slate-800 dark:text-slate-300' : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-stone-700 dark:text-gray-200'}`}
                              type="button"
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Title</label>
                        <input
                          className="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm"
                          value={apptTitle}
                          onChange={(e) => { setTitleTouched(true); setApptTitle(e.target.value); }}
                          placeholder="Appointment title"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">When</label>
                        <input
                          type="datetime-local"
                          className="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm"
                          value={apptWhen}
                          onChange={(e) => setApptWhen(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Note (optional)</label>
                        <textarea
                          className="w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm"
                          rows={2}
                          value={apptNote}
                          onChange={(e) => setApptNote(e.target.value)}
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setShowApptForm(false)}
                          className="px-3 py-2 text-sm rounded-md bg-stone-100 dark:bg-gray-800 text-stone-700 dark:text-gray-200"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => {
                            // Convert local datetime-local to ISO string
                            const local = new Date(apptWhen);
                            apiClient.createAppointment({
                              patient_id: patient.id,
                              scheduled_at: local.toISOString(),
                              title: apptTitle || apptType,
                              note: apptNote || '',
                            }).then(() => {
                              setShowApptForm(false);
                              setApptNote('');
                              fetchAppointments(String(patient.id));
                            });
                          }}
                          className="px-3 py-2 text-sm rounded-md bg-slate-600 text-white hover:bg-slate-700"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {appointmentsLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-600"></div>
                  </div>
                ) : upcomingAppts.length > 0 ? (
                  <div className="space-y-4">
                    {/* Next appointment featured */}
                    {nextAppt && (
                      <div className="border border-slate-300 dark:border-slate-800 rounded-lg p-3 bg-slate-50/50 dark:bg-slate-900/10">
                        <div className="flex flex-wrap gap-3 items-start justify-between">
                          <div>
                            <div className="font-semibold text-gray-900 dark:text-gray-100">Next: {nextAppt.title || 'Appointment'}</div>
                            <div className="text-sm text-gray-700 dark:text-gray-300">{new Date(nextAppt.scheduled_at).toLocaleString()}</div>
                            {nextAppt.note && <div className="text-sm text-gray-600 dark:text-gray-400 mt-1">{nextAppt.note}</div>}
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              disabled={!!user?.is_demo}
                              onClick={() => openResched(nextAppt)}
                              className="px-3 py-1 text-xs rounded-md bg-stone-100 dark:bg-gray-800 text-stone-700 dark:text-gray-200 hover:bg-stone-200 dark:hover:bg-gray-700"
                            >
                              Reschedule
                            </button>
                            <button
                              disabled={!!user?.is_demo}
                              onClick={() => apiClient.deleteAppointment(nextAppt.id).then(() => setAppointments((prev) => prev.filter((a) => a.id !== nextAppt.id)))}
                              className="px-3 py-1 text-xs rounded-md bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Other upcoming appointments */}
                    {otherAppts.length > 0 && (
                      <div className="space-y-3">
                        {otherAppts.map((appt) => (
                          <div key={appt.id} className="flex flex-wrap gap-3 items-center justify-between border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                            <div>
                              <div className="font-medium text-gray-900 dark:text-gray-100">{appt.title || 'Appointment'}</div>
                              <div className="text-sm text-gray-600 dark:text-gray-400">{new Date(appt.scheduled_at).toLocaleString()}</div>
                              {appt.note && <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">{appt.note}</div>}
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                disabled={!!user?.is_demo}
                                onClick={() => openResched(appt)}
                                className="px-3 py-1 text-xs rounded-md bg-stone-100 dark:bg-gray-800 text-stone-700 dark:text-gray-200 hover:bg-stone-200 dark:hover:bg-gray-700"
                              >
                                Reschedule
                              </button>
                              <button
                                disabled={!!user?.is_demo}
                                onClick={() => apiClient.deleteAppointment(appt.id).then(() => setAppointments((prev) => prev.filter((a) => a.id !== appt.id)))}
                                className="px-3 py-1 text-xs rounded-md bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <CalendarIcon className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                    <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">
                      No appointments yet
                    </h3>
                    <button
                      onClick={() => setShowApptForm(true)}
                      className="px-3 py-2 text-sm rounded-md bg-slate-600 text-white hover:bg-slate-700"
                    >
                      Schedule
                    </button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Notes History (right column) */}
          <div className="xl:col-span-2">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap gap-3 items-center justify-between">
                  <CardTitle className="flex items-center">
                    <DocumentTextIcon className="w-5 h-5 mr-2" />
                    Clinical Notes ({notes.length})
                  </CardTitle>
                </div>
                <CardDescription>
                  Complete medical record history for {patient.first_name} {patient.last_name}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {notesLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-600"></div>
                  </div>
                ) : notes.length > 0 ? (
                  <div className="space-y-4">
                    {[...notes]
                      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                      .map((note) => (
                        <div
                          key={note.id}
                          className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <div className="flex flex-wrap gap-3 items-start justify-between">
                            <div className="flex-1 min-w-[min(240px,100%)]">
                              <div className="flex flex-wrap items-center gap-3 mb-2">
                                <h4 className="font-semibold text-gray-900 dark:text-gray-100">
                                  Clinical Note #{note.id}
                                </h4>
                                <span className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor(note.status)}`}>
                                  {note.status.replace('_', ' ').toLowerCase()}
                                </span>
                                <span className="px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-300 rounded-full">
                                  {note.note_type}
                                </span>
                              </div>
                              
                              <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600 dark:text-gray-400 mb-3">
                                <div className="flex items-center gap-1">
                                  <CalendarIcon className="w-4 h-4" />
                                  <span>{formatDate(note.created_at)}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <span>Visit #{note.visit_id}</span>
                                </div>
                              </div>
                              
                              {/* Note Preview */}
                              <div className="text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-900 rounded p-3 mb-3">
                                <p className="line-clamp-3">
                                  {note.content.length > 200 
                                    ? `${note.content.substring(0, 200)}...` 
                                    : note.content}
                                </p>
                              </div>
                            </div>
                            
                            <div className="flex gap-2">
                              <Link className="rounded-lg p-2 hover:bg-secondary" href={`/notes/${note.id}`} aria-label={`View note ${note.id}`}>
                                <EyeIcon className="w-4 h-4" />
                              </Link>
                              {!user?.is_demo && !isFinalized(note) && (
                                <Link className="rounded-lg p-2 hover:bg-secondary" href={`/notes/${note.id}/edit`} aria-label={`Edit note ${note.id}`}>
                                  <PencilIcon className="w-4 h-4" />
                                </Link>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <DocumentTextIcon className="mx-auto h-12 w-12 text-gray-400 mb-4" />
                    <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">
                      No clinical notes yet
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                      Start by creating the first clinical note for {patient.first_name}.
                    </p>
                    <Link className="button-primary inline-flex items-center py-2 px-4 text-sm" href={user?.is_demo ? "/sample-visit" : `/notes/new?patient_id=${patient.id}`}>
                      <DocumentTextIcon className="w-4 h-4 mr-2" />
                      {user?.is_demo ? "Try sample visit" : "Create first note"}
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
      {reschedOpen && reschedAppt && (
        <div className="fixed inset-0 z-[90]">
          <div className="absolute inset-0 bg-black/40" onClick={closeResched} />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-stone-200 dark:border-gray-800 p-6">
            <div className="flex flex-wrap gap-3 items-start justify-between mb-4">
              <h3 className="text-lg font-semibold text-stone-800 dark:text-gray-100">Reschedule Appointment</h3>
              <button className="text-stone-500 hover:text-stone-700" onClick={closeResched} aria-label="Close">×</button>
            </div>
            <div className="space-y-3">
              <label className="block text-xs text-stone-500 dark:text-gray-400 mb-1">New date & time</label>
              <input
                type="datetime-local"
                value={reschedWhen}
                onChange={(e)=>setReschedWhen(e.target.value)}
                className="w-full rounded-md border border-stone-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-stone-800 dark:text-gray-100 px-3 py-2"
              />
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button onClick={closeResched} className="px-4 py-2 rounded-md border border-stone-200 dark:border-gray-700 text-stone-700 dark:text-gray-200 hover:bg-stone-50 dark:hover:bg-[#1A1A1A]">Cancel</button>
              <button onClick={saveResched} className="px-4 py-2 rounded-md bg-slate-600 text-white hover:bg-slate-700">Save</button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
