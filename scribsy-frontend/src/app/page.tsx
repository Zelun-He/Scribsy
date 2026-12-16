import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Menu,
  ShieldCheck,
  X,
  AudioLines,
  FilePenLine,
  ClipboardCheck,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Wordmark } from "@/components/wordmark";
import { ClinicalNote } from "@/components/notes/clinical-note";
import { DemoLoginButton } from "@/components/demo-login-button";
import { SAMPLE_SOAP, SAMPLE_TRANSCRIPT } from "@/lib/sample-visit";
import styles from "./landing.module.css";

const steps = [
  {
    number: "01",
    stage: "Capture",
    icon: AudioLines,
    title: "Record the visit, or upload it after",
    text: "Use your microphone during the encounter, upload a recording, or start with typed notes.",
    detail: "MP3, WAV, M4A or WebM",
  },
  {
    number: "02",
    stage: "Draft",
    icon: FilePenLine,
    title: "Get a transcript and a SOAP draft",
    text: "Scribsy transcribes the conversation, then sorts what was said into Subjective, Objective, Assessment and Plan.",
    detail: "Review the transcript beside the draft",
  },
  {
    number: "03",
    stage: "Approve",
    icon: ClipboardCheck,
    title: "Edit, approve, export",
    text: "Fix anything that’s off, add what the audio missed, then export when it reads the way you’d write it.",
    detail: "PDF, plain text or CCD XML",
  },
];
const questions = [
  [
    "Do I have to sign off on every note?",
    "Yes. Generated notes stay in review until you approve and finalize them. Finalized notes are locked for editing, and you can export the record.",
  ],
  [
    "Does it work with my EHR?",
    "You can copy the note or download a PDF, plain-text file, or basic CCD XML. Check which format your EHR accepts; Scribsy does not currently sync directly with an EHR.",
  ],
  [
    "Which visit types can I document?",
    "The workspace supports consultation, follow-up, physical examination, urgent care, admission, discharge, progress, and other note types. You can customize the draft format in settings.",
  ],
  [
    "Can I try it without creating an account?",
    "Yes. The sample visit lets you read the transcript, edit the illustrative SOAP draft, and export a sample. Sign in to save your own patients and notes.",
  ],
];
function LandingBrand() {
  return (
    <Link href="/" className={styles.brand} aria-label="Scribsy home">
      <Wordmark />
    </Link>
  );
}

export default function Home() {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={styles.navInner}>
          <LandingBrand />
          <nav className={styles.desktopNav} aria-label="Main navigation">
            <a href="#how">How it works</a>
            <a href="#security">Privacy & security</a>
            <a href="#faq">FAQ</a>
            <Link href="/contact">Contact</Link>
          </nav>
          <div className={styles.navActions}>
            <ThemeToggle compact />
            <Link href="/login">Sign in</Link>
            <Link href="/register" className={styles.primaryButton}>
              Create account
            </Link>
          </div>
          <details className={styles.mobileMenu}>
            <summary aria-label="Open menu">
              <Menu size={23} />
            </summary>
            <nav aria-label="Mobile navigation">
              <a href="#how">How it works</a>
              <a href="#security">Privacy & security</a>
              <a href="#faq">FAQ</a>
              <Link href="/contact">Contact</Link>
              <Link href="/login">Sign in</Link>
              <Link href="/register">Create account</Link>
              <Link href="/sample-visit">Try a sample visit</Link>
            </nav>
          </details>
        </div>
      </header>
      <main>
        <section id="top" className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <AudioLines size={19} /> AI scribe for clinicians
            </p>
            <h1>
              Talk to your patient. <span>Scribsy drafts the SOAP note.</span>
            </h1>
            <p className={styles.lead}>
              Record a visit, upload audio, or type your notes. Review the
              transcript and edit your draft before you sign off.
            </p>
            <div className={styles.heroActions}>
              <Link href="/sample-visit" className={styles.primaryButton}>
                Try a sample visit <ArrowRight size={18} />
              </Link>
              <DemoLoginButton className={styles.secondaryButton} />
            </div>
            <p className={styles.assurance}>
              <ShieldCheck size={17} /> Both demos use fictional data. No
              account needed.
            </p>
          </div>
          <div className={styles.heroPreview}>
            <ClinicalNote
              title="Right ankle injury"
              metadata="Sample visit · 06:18"
              transcript={SAMPLE_TRANSCRIPT}
              soap={SAMPLE_SOAP}
              compact
              illustration
              caption="Fictional patient"
              actions={
                <Link
                  href="/sample-visit?edit=1"
                  className={styles.sampleAction}
                >
                  Edit sample draft <ArrowUpRight size={15} />
                </Link>
              }
            />
          </div>
        </section>
        <section id="how" className={styles.process}>
          <div className={styles.sectionInner}>
            <div className={styles.sectionIntro}>
              <h2>From conversation to signed note.</h2>
              <p>
                Scribsy organizes the visit into four sections. You check the
                details before anything is finalized.
              </p>
            </div>
            <ol className={styles.steps}>
              {steps.map((step) => (
                <li key={step.number}>
                  <div className={styles.stepNumber}>
                    <step.icon size={24} />{" "}
                    <span>
                      {step.number} / {step.stage}
                    </span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                  <span className={styles.stepDetail}>{step.detail}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className={styles.boundaries}>
          <div>
            <h2>You decide what goes in the record.</h2>
            <p>The draft stays editable until you approve and finalize it.</p>
          </div>
          <div className={styles.boundaryColumns}>
            <div>
              <h3>Scribsy does</h3>
              <ul>
                {[
                  "Turn visit audio into a readable transcript",
                  "Organize it into familiar SOAP sections",
                  "Keep drafts editable until you finalize them",
                ].map((text) => (
                  <li key={text}>
                    <Check size={20} />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Scribsy doesn’t</h3>
              <ul>
                {[
                  "Replace your diagnosis or treatment decisions",
                  "Finalize a note without your approval",
                  "Automatically send notes to an EHR",
                ].map((text) => (
                  <li key={text}>
                    <X size={20} />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
        <section id="security" className={styles.security}>
          <div className={styles.sectionInner}>
            <div className={styles.securityIntro}>
              <p className={styles.eyebrow}>Privacy & security</p>
              <h2>Where your patients’ words go.</h2>
              <p>
                Understand the workflow before you bring a recording into it.
              </p>
            </div>
            <div className={styles.securityGrid}>
              <article>
                <h3>Account access</h3>
                <p>
                  Saved patients and notes belong to your signed-in workspace.
                  The public sample contains fictional data only.
                </p>
              </article>
              <article>
                <h3>Audio & transcript</h3>
                <p>
                  Recordings are processed by the transcription service. Saved
                  audio remains attached to the visit for playback and download.
                </p>
              </article>
              <article>
                <h3>AI processing</h3>
                <p>
                  Transcripts or typed notes are sent to the configured AI
                  provider to produce a structured draft.
                </p>
              </article>
              <article>
                <h3>Your approval</h3>
                <p>
                  You review and correct the draft, then finalize it. The signed
                  record is locked against further edits.
                </p>
              </article>
            </div>
          </div>
        </section>
        <section id="faq" className={styles.faq}>
          <h2>Questions clinicians ask first</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={styles.finalCta}>
          <div>
            <div>
              <h2>See a full draft from a sample visit.</h2>
              <p>
                No account needed. Explore the transcript, edit the draft, and
                try the export.
              </p>
            </div>
            <div className={styles.heroActions}>
              <Link href="/sample-visit" className={styles.primaryButton}>
                Try a sample visit
              </Link>
              <Link href="/contact" className={styles.secondaryButton}>
                Talk to us
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <div>
          <LandingBrand />
          <nav aria-label="Footer navigation">
            <Link href="/contact">Contact</Link>
            <a href="#security">Privacy & security</a>
            <Link href="/login">Sign in</Link>
            <Link href="/register">Create account</Link>
            <Link href="/dashboard">Dashboard preview</Link>
          </nav>
          <span>© {new Date().getFullYear()} Scribsy</span>
        </div>
      </footer>
    </div>
  );
}
