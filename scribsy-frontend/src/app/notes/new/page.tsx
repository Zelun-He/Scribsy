'use client';

import React, { useState, useRef, useEffect, Suspense, useMemo, useCallback } from 'react';
import { Check, Circle } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  DocumentTextIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { apiClient } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Patient, type Evidence } from '@/types';
import { ClinicalNote } from '@/components/notes/clinical-note';
import { AudioCapture } from '@/components/notes/audio-capture';
import styles from './new-note.module.css';
import { useNoteDraft } from '@/hooks/use-note-draft';
import { draftKey } from '@/lib/note-draft';
import { useToast } from '@/lib/toast';
import { recordNoteSession } from '@/lib/metrics';
import { TimingControl } from '@/components/ui/timing-control';
import { formatDateOfBirthWithAge } from '@/utils/date';

interface SOAPNote {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
}

const isSOAPNote = (value: unknown): value is SOAPNote => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.subjective === 'string' &&
    typeof candidate.objective === 'string' &&
    typeof candidate.assessment === 'string' &&
    typeof candidate.plan === 'string'
  );
};

const hasDraftText = (value: unknown): value is SOAPNote =>
  isSOAPNote(value) && [value.subjective, value.objective, value.assessment, value.plan].some(field => field.trim());

function restoreEvidence(value: string): Evidence | undefined {
  if (!value) return;
  try {
    const data = JSON.parse(value);
    if (typeof data?.signature === 'string' && Array.isArray(data.links) &&
        data.links.every((item: unknown) => item && typeof item === 'object')) return data;
  } catch { /* A damaged reference must never prevent restoring visit text. */ }
}

const EMPTY_NEW_DRAFT = { evidence: '', content: '', selectedPatientId: '', visitId: '', noteType: '', status: 'pending_review', transcription: '', patientFirstName: '', patientLastName: '', patientDOB: '', patientPhone: '', patientEmail: '', patientAddress: '', soap_subjective: '', soap_objective: '', soap_assessment: '', soap_plan: '', audioName: '' };

function NewNotePageContent() {
  const { user } = useAuth();
  const { show } = useToast();
  const searchParams = useSearchParams();
  const [content, setContent] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [visitId, setVisitId] = useState('');
  const [noteType, setNoteType] = useState('');
  const [status, setStatus] = useState('pending_review'); // Always pending review for new notes
  const [isCapturingAudio, setIsCapturingAudio] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [recoveredAudioName, setRecoveredAudioName] = useState('');
  const recoveredRef = useRef(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isGeneratingSoap, setIsGeneratingSoap] = useState(false);
  const [transcription, setTranscription] = useState('');
  const [evidence, setEvidence] = useState<Evidence>();
  const [soapNote, setSoapNote] = useState<SOAPNote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createdNoteId, setCreatedNoteId] = useState<number | null>(null);
  
  // Patient management
  const [patientEntryMode, setPatientEntryMode] = useState<'existing' | 'new'>('existing');
  const [patients, setPatients] = useState<Patient[]>([]);
  const selectedPatient = patients.find(patient => String(patient.id) === selectedPatientId);
  const [loadingPatients, setLoadingPatients] = useState(true);
  
  // Additional patient information fields
  const [patientFirstName, setPatientFirstName] = useState('');
  const [patientLastName, setPatientLastName] = useState('');
  const [patientDOB, setPatientDOB] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [patientAddress, setPatientAddress] = useState('');
  
  const autoStartedRef = useRef(false);
  const mode = searchParams.get('mode');
  const captureMode = searchParams.get('start_dictation') === '1' || mode === 'record'
    ? 'record' : mode === 'upload' ? 'upload' : 'type';
  const generatedResult = useRef<HTMLDivElement>(null);
  const errorNotice = useRef<HTMLDivElement>(null);
  const jumpToResult = useRef(false);
  const [patientsError, setPatientsError] = useState(false);
  const [patientRetry, setPatientRetry] = useState(0);
  const creationStartedRef = useRef(Date.now());
  const router = useRouter();

  const draftValue = useMemo(() => ({ evidence: evidence ? JSON.stringify(evidence) : '', content, selectedPatientId, visitId, noteType, status, transcription, patientFirstName, patientLastName, patientDOB, patientPhone, patientEmail, patientAddress, soap_subjective: soapNote?.subjective || '', soap_objective: soapNote?.objective || '', soap_assessment: soapNote?.assessment || '', soap_plan: soapNote?.plan || '', audioName: audioFile?.name || recoveredAudioName }), [content, selectedPatientId, visitId, noteType, status, transcription, patientFirstName, patientLastName, patientDOB, patientPhone, patientEmail, patientAddress, soapNote, audioFile, recoveredAudioName, evidence]);
  const draft = useNoteDraft({
    scope: draftKey(user?.id || 0, 'new'), initial: EMPTY_NEW_DRAFT, value: draftValue,
    enabled: !!user && !user.is_demo,
    apply: saved => {
      recoveredRef.current = true;
      setContent(saved.content);
      setSelectedPatientId(saved.selectedPatientId);
      setPatientEntryMode(saved.selectedPatientId ? 'existing' : (saved.patientFirstName || saved.patientLastName || saved.patientDOB) ? 'new' : 'existing');
      setVisitId(saved.visitId);
      setNoteType(saved.noteType);
      setStatus(saved.status);
      setTranscription(saved.transcription);
      setEvidence(restoreEvidence(saved.evidence));
      setPatientFirstName(saved.patientFirstName);
      setPatientLastName(saved.patientLastName);
      setPatientDOB(saved.patientDOB);
      setPatientPhone(saved.patientPhone);
      setPatientEmail(saved.patientEmail);
      setPatientAddress(saved.patientAddress);
      setRecoveredAudioName(saved.audioName);
      const restoredSoap = { subjective: saved.soap_subjective, objective: saved.soap_objective, assessment: saved.soap_assessment, plan: saved.soap_plan };
      setSoapNote(hasDraftText(restoredSoap) ? restoredSoap : null);
    },
  });

  // Fetch patients on component mount and handle URL params
  useEffect(() => {
    let active = true;
    const fetchPatients = async () => {
      setLoadingPatients(true);
      setPatientsError(false);
      try {
        const fetchedPatients = await apiClient.getPatients();
        if (!active) return;
        setPatients(fetchedPatients);
        
        // Check if patient_id is provided in URL params
        const patientIdParam = searchParams.get('patient_id');
        if (patientIdParam && !recoveredRef.current && fetchedPatients.some(patient => String(patient.id) === patientIdParam)) {
          setSelectedPatientId(patientIdParam);
        }
        
      } catch {
        if (active) setPatientsError(true);
      } finally {
        if (active) setLoadingPatients(false);
      }
    };

    void fetchPatients();
    return () => { active = false; };
  }, [searchParams, patientRetry]);

  useEffect(() => {
    if (!user || !draft.ready || draft.pending || autoStartedRef.current) return;
    autoStartedRef.current = true;
    if (captureMode === 'record' || recoveredRef.current) return;
    const id = captureMode === 'upload' ? 'upload-audio-button' : 'manual-notes';
    document.getElementById(id)?.focus({ preventScroll: true });
  }, [user, captureMode, draft.ready, draft.pending]);

  useEffect(() => {
    if (error) {
      errorNotice.current?.focus();
      jumpToResult.current = false;
    } else if (jumpToResult.current && !isGeneratingSoap && !isTranscribing) {
      jumpToResult.current = false;
      generatedResult.current?.focus({ preventScroll: true });
      generatedResult.current?.scrollIntoView({ block: 'start' });
    }
  }, [error, isGeneratingSoap, isTranscribing]);

  const submission = useRef<{file: File; details: string; key: string} | null>(null);
  const [queueing, setQueueing] = useState(false);
  const queueAudio = async () => {
    if (!audioFile || !canQueue) return;
    const visit = visitId.trim();
    if (visit && (!/^\d+$/.test(visit) || Number(visit) < 1 || Number(visit) > 2147483647)) {
      setError('Enter a positive visit ID or leave it blank.');
      return;
    }
    setQueueing(true);
    setError('');
    try {
      const details = JSON.stringify([selectedPatientId, noteType, visit]);
      if (submission.current?.file !== audioFile || submission.current.details !== details) {
        submission.current = { file: audioFile, details, key: crypto.randomUUID() };
      }
      const job = await apiClient.queueVisit(audioFile, selectedPatientId, noteType, visit, submission.current.key);
      draft.clear();
      show('Recording received. Follow its progress on the dashboard.');
      router.replace(job.note_id ? '/notes/' + job.note_id : '/dashboard');
    } catch {
      setError('Could not confirm the upload. Check the dashboard or retry here with the same recording.');
      setQueueing(false);
    }
  };

  const handleAudioReady = useCallback((file: File) => {
    setAudioFile(file);
    setTranscription('');
    setEvidence(undefined);
    setSoapNote(null);
    setError('');
  }, []);

  const transcribeAudio = async () => {
    if (isCapturingAudio || isTranscribing || isGeneratingSoap || loading) return;
    if (!audioFile) {
      setError('No audio file selected');
      return;
    }

    setIsTranscribing(true);
    setError('');
    
    try {
      const response = await apiClient.transcribeAudio(
        audioFile,
        true // Always summarize when transcribing
      );

      jumpToResult.current = true;
      setEvidence(response.evidence);
      setTranscription(response.transcript?.trim() ? response.transcript : '');

      // A successful transcription can arrive without a usable summary.
      const summary = response.summary;
      const usable = hasDraftText(summary);
      setSoapNote(usable ? summary : null);
      if (!response.transcript?.trim() && !usable) {
        setError('No transcript was returned. Check the recording and try again.');
      }
    } catch (err) {
      console.error('Transcription error:', err);
      setError(`Failed to transcribe audio: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsTranscribing(false);
    }
  };

  const generateSoapFromConversation = async () => {
    if (isCapturingAudio || isTranscribing || isGeneratingSoap || loading) return;
    const sourceText = (transcription || content || '').trim();
    if (!sourceText) {
      setError('Add typed notes or transcribe audio first to generate SOAP.');
      return;
    }

    setIsGeneratingSoap(true);
    setError('');
    try {
      const { evidence: references, ...summary } = await apiClient.summarizeNoteText(sourceText, evidence);
      setEvidence(references);
      if (!hasDraftText(summary)) {
        setError('No SOAP sections were returned. Review the visit text and try again.');
        return;
      }
      jumpToResult.current = true;
      setSoapNote(summary);
      show('SOAP note generated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate SOAP note');
    } finally {
      setIsGeneratingSoap(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setLoading(true);
    setError('');

    let finalPatientId = selectedPatientId;

    // Keep the newly created patient selected if note submission needs a retry.
    if (patientEntryMode === 'new') {
      try {
        const newPatient = await apiClient.createPatient({
          first_name: patientFirstName.trim(),
          last_name: patientLastName.trim(),
          date_of_birth: patientDOB,
          ...(patientPhone.trim() && { phone_number: patientPhone.trim() }),
          ...(patientEmail.trim() && { email: patientEmail.trim() }),
          ...(patientAddress.trim() && { address: patientAddress.trim() })
        });
        finalPatientId = newPatient.id.toString();
        setPatientEntryMode('existing');
        setSelectedPatientId(finalPatientId);
        setPatients(previous => [...previous, newPatient]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create patient');
        setLoading(false);
        return;
      }
    }

    // Validate that Patient ID is a valid number
    if (isNaN(parseInt(finalPatientId))) {
      setError('Patient ID must be a valid number');
      setLoading(false);
      return;
    }

    // Validate Visit ID if provided
    if (visitId && isNaN(parseInt(visitId))) {
      setError('Visit ID must be a valid number');
      setLoading(false);
      return;
    }

    if (!user?.id) {
      setError('User not authenticated. Please log in again.');
      setLoading(false);
      return;
    }

    try {
      // Prepare the content - include manual content, transcription, and SOAP note if available
      let finalContent = content || transcription || '';
      
      // If we have a generated SOAP note, append it to the content (but don't duplicate)
      if (soapNote) {
        const soapText = `\n\n=== GENERATED SOAP NOTE ===\nSubjective: ${soapNote.subjective}\n\nObjective: ${soapNote.objective}\n\nAssessment: ${soapNote.assessment}\n\nPlan: ${soapNote.plan}`;
        
        // Remove any existing SOAP notes (both formats) to prevent duplication
        finalContent = finalContent.replace(/\n*=== GENERATED SOAP NOTE ===[\s\S]*$/g, '');
        finalContent = finalContent.replace(/\n*SOAP Summary:[\s\S]*$/g, '');
        
        // Add the new SOAP note
        finalContent = (finalContent.trim() || transcription || '') + soapText;
      }

      // Get client timezone information
      const clientTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const clientTimestamp = new Date().toISOString();

      const noteData = {
        patient_id: parseInt(finalPatientId),
        provider_id: user.id, // Use current user's ID as provider
        visit_id: visitId ? parseInt(visitId) : undefined, // Optional - will be auto-generated if not provided
        note_type: noteType,
        content: finalContent,
        status: status,
        auto_transcribe: !!audioFile && !transcription,
        auto_summarize: !!audioFile && !soapNote,
        creation_method: audioFile ? 'voice_transcription' : soapNote ? 'ai_assisted' : 'handwritten',
        creation_started_at: new Date(creationStartedRef.current).toISOString(),
        creation_completed_at: new Date().toISOString(),
        baseline_time_minutes: 15,
        actual_time_minutes: Math.max(1, Math.ceil((Date.now() - creationStartedRef.current) / 60000)),
        time_saved_minutes: Math.max(0, 15 - Math.ceil((Date.now() - creationStartedRef.current) / 60000)),
        transcript: transcription || undefined,
        evidence,
        soap_subjective: soapNote?.subjective || undefined,
        soap_objective: soapNote?.objective || undefined,
        soap_assessment: soapNote?.assessment || undefined,
        soap_plan: soapNote?.plan || undefined,
        client_timezone: clientTimezone,
        client_timestamp: clientTimestamp,
        ...(audioFile && { audio_file: audioFile })
      };

      const created = await apiClient.createNote(noteData);
      try { recordNoteSession({ id: String(created.id), startTime: new Date(creationStartedRef.current), baselineMinutes: 15 }); } catch {}
      draft.clear();
      setCreatedNoteId(created.id);
      show('Saved just now');
      router.push(`/notes/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create note');
    } finally {
      setLoading(false);
    }
  };

  const patientReady = patientEntryMode === 'existing'
    ? selectedPatient?.id.toString() === selectedPatientId && !loadingPatients && !patientsError
    : !!(patientFirstName.trim() && patientLastName.trim() && patientDOB);
  const busy = queueing || isCapturingAudio || isTranscribing || isGeneratingSoap || loading;
  const hasSource = !!(content.trim() || transcription.trim());
  const canSave = draft.ready && !draft.pending && !busy && !createdNoteId && hasSource && patientReady && !!noteType;

  const backgroundOption = process.env.NEXT_PUBLIC_PROCESSING_JOBS === 'true' && user && !user.is_demo &&
    audioFile && !hasSource && !soapNote && patientEntryMode === 'existing';
  const canQueue = !!backgroundOption && draft.ready && !draft.pending && !busy && !createdNoteId &&
    patientReady && !!noteType && !!audioFile && audioFile.size <= 10 * 1024 * 1024;

  const requirements = [
    { label: 'Visit notes', complete: hasSource, target: audioFile && !transcription ? 'transcribe-audio' : 'manual-notes' },
    { label: 'Patient', complete: patientReady, target: patientEntryMode === 'existing' ? 'visit-patient' : !patientFirstName.trim() ? 'first-name' : !patientLastName.trim() ? 'last-name' : 'birth-date' },
    { label: 'Note type', complete: !!noteType, target: 'note-type' },
  ];

  return (
    <DashboardLayout>
      <div className={styles.page}>
        <header className={styles.pageHeader}>
          <p className={styles.eyebrow}>Workspace / Notes</p>
          <h1>Create a note</h1>
          <p>{captureMode === 'type' ? 'Type your visit notes, then generate a SOAP draft or save them as written.' : 'Capture the visit and check the transcript before saving for review.'}</p>
        </header>

        {error && <div ref={errorNotice} tabIndex={-1} className={styles.error} role="alert">{error}</div>}
        {draft.pending && <section role="status" className={styles.recovery}>
          <strong>A draft from this tab is available.</strong>
          <p>Restore it to pick up where you left off, or start fresh.</p>
          <div className={styles.recoveryActions}>
            <Button type="button" variant="secondary" onClick={draft.restore}>Restore draft</Button>
            <button type="button" onClick={draft.discard}>Discard recovery copy</button>
          </div>
        </section>}
        {draft.storageError && <p role="status" className={styles.notice}>Tab recovery is unavailable. Keep this page open until your note is saved.</p>}
        {recoveredAudioName && !audioFile && <p role="status" className={styles.notice}>Your text was recovered. Reattach {recoveredAudioName} to use the original audio.</p>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <fieldset disabled={queueing || !!draft.pending || !draft.ready || loading || !!createdNoteId} className={styles.fields}>
            <div className={styles.columns}>
              <div className={styles.captureColumn}>
                <AudioCapture
                  audioFile={audioFile}
                  onAudioReady={handleAudioReady}
                  onBusyChange={setIsCapturingAudio}
                  onTranscribe={transcribeAudio}
                  isTranscribing={isTranscribing}
                  disabled={queueing || loading || isGeneratingSoap || !draft.ready || !!draft.pending}
                  mode={captureMode}
                  autoStart={captureMode === 'record' && !recoveredRef.current}
                />

                {backgroundOption && audioFile && (
                  <section className={styles.card} aria-label="Background processing">
                    <strong>Keep working while Scribsy transcribes</strong>
                    <div className={styles.generateRow}>
                      <p role="status">{queueing ? 'Keep this tab open until the upload finishes.' :
                        audioFile.size > 10 * 1024 * 1024 ? 'Background processing supports files up to 10 MB.' :
                        !patientReady || !noteType ? 'Choose a patient and note type first.' :
                        'Review on the dashboard within 24 hours. Audio is removed after transcription.'}</p>
                      <Button type="button" variant="secondary" disabled={!canQueue} loading={queueing} onClick={queueAudio}>
                        {queueing ? 'Uploading…' : 'Process in background'}
                      </Button>
                    </div>
                  </section>
                )}

                <section className={styles.card} aria-labelledby="visit-notes-title">
                  <div className={styles.cardHeading}>
                    <div>
                      <h2 id="visit-notes-title">Visit notes</h2>
                      <p>{transcription ? 'Your notes will be saved alongside the transcript.' : 'Use shorthand or full sentences.'}</p>
                    </div>
                    <DocumentTextIcon className={styles.sectionIcon} aria-hidden="true" />
                  </div>
                  <label htmlFor="manual-notes" className="sr-only">Manual notes</label>
                  <textarea
                    id="manual-notes"
                    aria-label="Manual notes"
                    value={content}
                    readOnly={isGeneratingSoap && !transcription}
                    onChange={(e) => {
                      setContent(e.target.value);
                      if (!transcription) setEvidence(undefined);
                    }}
                    placeholder="Start with the reason for the visit, symptoms, findings, and next steps…"
                    rows={7}
                    className={styles.notesInput}
                  />
                  <div className={styles.generateRow}>
                    <p>{transcription ? 'Generate from the transcript. Typed notes are saved separately.' : 'Generate a SOAP draft from your notes.'}</p>
                    <Button id="generate-soap" type="button" variant="secondary" onClick={generateSoapFromConversation}
                      disabled={!!draft.pending || isCapturingAudio || isTranscribing || loading || !hasSource}
                      loading={isGeneratingSoap} aria-busy={isGeneratingSoap}>
                      <SparklesIcon className={styles.buttonIcon} aria-hidden="true" />
                      {isGeneratingSoap ? 'Generating SOAP…' : 'Generate SOAP'}
                    </Button>
                    <span className="sr-only" role="status">{isGeneratingSoap ? 'Generating SOAP…' : ''}</span>
                  </div>
                </section>
              </div>

              <aside className={styles.detailsColumn} aria-labelledby="visit-details-title">
                <section className={styles.card}>
                  <div className={styles.cardHeading}>
                    <div>
                      <h2 id="visit-details-title">Visit details</h2>
                      <p>Connect this note to the right patient.</p>
                    </div>
                  </div>
                  <div className={styles.patientSwitch} role="group" aria-label="Patient entry method">
                    <button type="button" aria-pressed={patientEntryMode === 'existing'} onClick={() => setPatientEntryMode('existing')}>Existing patient</button>
                    <button type="button" aria-pressed={patientEntryMode === 'new'} onClick={() => { setPatientEntryMode('new'); setSelectedPatientId(''); }}>New patient</button>
                  </div>

                  {patientEntryMode === 'existing' ? <div className={styles.fieldGroup}>
                    <label className={styles.field}>
                      <span>Patient <span className={styles.required}>*</span></span>
                      <select id="visit-patient" aria-label="Patient" value={selectedPatientId} onChange={(e) => setSelectedPatientId(e.target.value)} disabled={loadingPatients || patientsError} required>
                        <option value="">{loadingPatients ? 'Loading patients…' : 'Select a patient'}</option>
                        {patients.map(patient => <option key={patient.id} value={patient.id}>{patient.first_name} {patient.last_name} (ID: {patient.id})</option>)}
                      </select>
                    </label>
                    {patientsError && <p role="alert" className={styles.help}>Couldn’t load patients. <button type="button" className="underline" onClick={() => setPatientRetry(value => value + 1)}>Retry</button></p>}
                    {!loadingPatients && !patientsError && patients.length === 0 && <p className={styles.help}>No patients yet. Choose “New patient” to add one.</p>}
                    {selectedPatient && <div className={styles.patientSummary}>
                      <strong>{selectedPatient.first_name} {selectedPatient.last_name}</strong>
                      <span>DOB: {formatDateOfBirthWithAge(selectedPatient.date_of_birth)}</span>
                      {selectedPatient.phone_number && <span>{selectedPatient.phone_number}</span>}
                      {selectedPatient.email && <span>{selectedPatient.email}</span>}
                    </div>}
                  </div> : <div className={styles.patientFields}>
                    <label className={styles.field}><span>First name <span className={styles.required}>*</span></span><Input id="first-name" value={patientFirstName} onChange={e => setPatientFirstName(e.target.value)} placeholder="Enter first name" autoComplete="off" required /></label>
                    <label className={styles.field}><span>Last name <span className={styles.required}>*</span></span><Input id="last-name" value={patientLastName} onChange={e => setPatientLastName(e.target.value)} placeholder="Enter last name" autoComplete="off" required /></label>
                    <label className={styles.field}><span>Date of birth <span className={styles.required}>*</span></span><Input id="birth-date" type="date" value={patientDOB} onChange={e => setPatientDOB(e.target.value)} required /></label>
                    <label className={styles.field}><span>Phone <small>Optional</small></span><Input type="tel" value={patientPhone} onChange={e => setPatientPhone(e.target.value)} placeholder="(555) 123-4567" /></label>
                    <label className={styles.field}><span>Email <small>Optional</small></span><Input type="email" value={patientEmail} onChange={e => setPatientEmail(e.target.value)} placeholder="patient@example.com" /></label>
                    <label className={styles.field}><span>Address <small>Optional</small></span><Input value={patientAddress} onChange={e => setPatientAddress(e.target.value)} placeholder="123 Main Street" /></label>
                  </div>}

                  <div className={styles.noteDetails}>
                    <label className={styles.field}>
                      <span>Note type <span className={styles.required}>*</span></span>
                      <select id="note-type" aria-label="Note type" value={noteType} onChange={e => setNoteType(e.target.value)} required>
                        <option value="">Select note type</option>
                        <option value="consultation">Consultation</option><option value="follow-up">Follow-up</option>
                        <option value="physical">Physical Examination</option><option value="urgent">Urgent Care</option>
                        <option value="post-op">Post-Operative</option><option value="admission">Admission</option>
                        <option value="discharge">Discharge</option><option value="progress">Progress Note</option><option value="other">Other</option>
                      </select>
                    </label>
                    <details className={styles.advanced}>
                      <summary>Visit reference <span>Optional</span></summary>
                      <label className={styles.field}><span>Visit ID</span><Input type="text" inputMode="numeric" value={visitId} onChange={e => setVisitId(e.target.value)} placeholder="Generated automatically" /></label>
                      <p className={styles.help}>Leave blank to create a reference for this visit.</p>
                    </details>
                  </div>
                </section>
                <p className={styles.contextHint}>Saving creates a draft. You can edit and approve it on the next screen.</p>
              </aside>
            </div>

            {(transcription || soapNote) && <div ref={generatedResult} tabIndex={-1} role="region" aria-label="Generated visit draft">
              <ClinicalNote
              title={soapNote ? "Visit draft" : "Transcript ready"}
              transcriptOnly={!soapNote}
              transcript={transcription || content}
              sourceLinks={evidence?.links}
              sourceLabel={transcription ? 'Transcript' : 'Visit notes'}
              soap={soapNote || { subjective: '', objective: '', assessment: '', plan: '' }}
              caption={soapNote ? "Save the draft to edit and approve each section." :
                <span role="status">The SOAP draft is unavailable. Save the transcript for review or <a className="underline" href="#generate-soap">go to Generate SOAP</a> to try again.</span>}
            /></div>}
            {createdNoteId && <TimingControl noteId={createdNoteId} />}

            <footer className={styles.saveBar}>
              <div>
                <h2>Save for review</h2>
                <div className={styles.requirements} role="group" aria-label="Save requirements">
                  {requirements.map(({ label, complete, target }) => (
                    <button key={label} type="button" data-complete={complete}
                      aria-label={label + (complete ? ' complete' : ' required')}
                      onClick={() => document.getElementById(target)?.focus()}>
                      {complete ? <Check size={15} /> : <Circle size={12} />} {label}
                    </button>
                  ))}
                </div>
                <span className="sr-only" role="status">{canSave ? 'Ready to save for review.' : ''}</span>
              </div>
              <Button type="submit" disabled={!canSave} loading={loading} className={styles.saveButton}>{loading ? 'Saving…' : 'Save Note'}</Button>
            </footer>
          </fieldset>
        </form>
      </div>
    </DashboardLayout>
  );
}

export default function NewNotePage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <NewNotePageContent />
    </Suspense>
  );
}
