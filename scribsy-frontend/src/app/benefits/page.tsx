"use client";
import React from "react";
import Link from "next/link";
import { AudioLines, FileCode2, FileText, ListChecks, NotebookPen, Text } from "lucide-react";
import { Brand } from '@/components/brand';
import { SAMPLE_SOAP, SAMPLE_TRANSCRIPT } from "@/lib/sample-visit";

const patientStatement = SAMPLE_TRANSCRIPT.find(line => line.speaker === "Patient");

export default function BenefitsPage() {
  return (
    <>
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-100 py-4">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap gap-y-3 justify-between items-center">
          <Link href="/" className="flex items-center gap-3 text-2xl font-bold text-gray-900">
            <Brand size="md" />
          </Link>
          <nav className="flex flex-wrap gap-2 sm:gap-8 list-none items-center text-gray-700 text-base font-medium">
            <Link href="/" className="hover:text-slate-600 transition-colors">Home</Link>
            <Link href="/login" className="text-gray-700 font-medium px-5 py-2 rounded-lg hover:text-slate-600 hover:bg-slate-50 transition-all">
              Sign In
            </Link>
            <Link href="/register" className="bg-gradient-to-r from-slate-600 to-slate-700 text-white px-6 py-2.5 rounded-lg font-medium shadow-md hover:shadow-lg hover:from-slate-700 hover:to-slate-800 transition-all transform hover:-translate-y-0.5" style={{ textDecoration: 'none' }}>
              Sign up
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-24 pb-16 bg-gradient-to-br from-slate-50 via-white to-slate-50">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <h1 className="text-5xl lg:text-6xl font-bold text-gray-900 mb-6">
            From visit to <span className="text-slate-600">signed note</span>
          </h1>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto leading-relaxed">
            Follow a fictional ankle injury visit through Scribsy. You can also{" "}
            <Link href="/sample-visit" className="underline underline-offset-4">open the sample visit</Link>{" "}
            to compare the transcript with the draft and try editing it yourself.
          </p>
        </div>
      </section>

      {/* Main Benefits Section */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-2 gap-16 items-center mb-20">
            <div>
              <h2 className="text-4xl font-bold text-gray-900 mb-6">
                Start with audio or text
              </h2>
              <p className="text-lg text-gray-600 mb-8 leading-relaxed">
                Scribsy transcribes visit audio. If you already have written notes, you can use them directly to draft a SOAP note.
              </p>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-slate-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Record a visit with your microphone</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-slate-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Upload an existing audio file</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-slate-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-slate-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Type your notes in the workspace</span>
                </div>
              </div>
            </div>
            <div className="relative">
              <div className="bg-gradient-to-br from-slate-100 to-slate-100 rounded-2xl p-8 border border-slate-200">
                <div className="text-center">
                  <div className="w-20 h-20 bg-gradient-to-br from-slate-600 to-slate-700 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AudioLines className="w-10 h-10 text-white" aria-hidden="true" />
                  </div>
                  <div className="text-3xl font-bold text-gray-900 mb-2">Patient transcript</div>
                  {patientStatement && <blockquote className="text-gray-600">“{patientStatement.text}”</blockquote>}
                </div>
              </div>
              <div className="absolute -top-4 -right-4 w-12 h-12 bg-slate-200 rounded-full opacity-60"></div>
              <div className="absolute -bottom-6 -left-6 w-16 h-16 bg-slate-200 rounded-full opacity-40"></div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-16 items-center mb-20">
            <div className="order-2 lg:order-1">
              <div className="relative">
                <div className="bg-gradient-to-br from-blue-100 to-indigo-100 rounded-2xl p-8 border border-blue-200">
                  <div className="text-center">
                    <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-full flex items-center justify-center mx-auto mb-6">
                      <NotebookPen className="w-10 h-10 text-white" aria-hidden="true" />
                    </div>
                    <div className="text-3xl font-bold text-gray-900 mb-2">Subjective</div>
                    <p className="text-gray-600">{SAMPLE_SOAP.subjective}</p>
                  </div>
                </div>
                <div className="absolute -top-4 -left-4 w-12 h-12 bg-blue-200 rounded-full opacity-60"></div>
                <div className="absolute -bottom-6 -right-6 w-16 h-16 bg-indigo-200 rounded-full opacity-40"></div>
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <h2 className="text-4xl font-bold text-gray-900 mb-6">
                Check the draft against the source
              </h2>
              <p className="text-lg text-gray-600 mb-8 leading-relaxed">
                AI can miss details or add information. Read the draft alongside the transcript and check each statement against the visit.
              </p>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Search the transcript for a word or phrase</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Check the four SOAP sections</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Correct the draft before signing</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-16 items-center mb-20">
            <div>
              <h2 className="text-4xl font-bold text-gray-900 mb-6">
                Decide when the note is ready
              </h2>
              <p className="text-lg text-gray-600 mb-8 leading-relaxed">
                Save unfinished work as a draft and return to it from the review queue. Once you finalize a note, Scribsy locks it against further edits.
              </p>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-amber-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Find notes with missing sections</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-amber-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Approve each section of a saved SOAP draft</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 bg-amber-100 rounded-full flex items-center justify-center">
                    <svg className="w-4 h-4 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/>
                    </svg>
                  </div>
                  <span className="text-gray-700">Download a copy of the finalized note</span>
                </div>
              </div>
            </div>
            <div className="relative">
              <div className="bg-gradient-to-br from-amber-100 to-orange-100 rounded-2xl p-8 border border-amber-200">
                <div className="text-center">
                  <div className="w-20 h-20 bg-gradient-to-br from-amber-600 to-orange-600 rounded-full flex items-center justify-center mx-auto mb-6">
                    <ListChecks className="w-10 h-10 text-white" aria-hidden="true" />
                  </div>
                  <div className="text-3xl font-bold text-gray-900 mb-2">Try a review</div>
                  <p className="text-gray-600">
                    Did the patient report numbness? Search the{" "}
                    <Link href="/sample-visit" className="underline underline-offset-4">sample transcript</Link>{" "}
                    for “tingling” and check how the draft describes the answer.
                  </p>
                </div>
              </div>
              <div className="absolute -top-4 -right-4 w-12 h-12 bg-amber-200 rounded-full opacity-60"></div>
              <div className="absolute -bottom-6 -left-6 w-16 h-16 bg-orange-200 rounded-full opacity-40"></div>
            </div>
          </div>
        </div>
      </section>

      {/* Note exports */}
      <section className="py-20 bg-gradient-to-br from-gray-50 to-slate-50">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold text-gray-900 mb-6">
              Choose an export format
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              The sample visit offers a PDF. Saved notes in the workspace also support text and basic CCD XML exports. Scribsy does not sync directly with an EHR.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 mb-16">
            <div className="bg-white rounded-2xl p-8 border border-gray-200 shadow-lg">
              <div className="w-16 h-16 bg-gradient-to-br from-slate-600 to-slate-700 rounded-xl flex items-center justify-center mb-6 mx-auto">
                <FileText className="w-8 h-8 text-white" aria-hidden="true" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-4 text-center">PDF</h3>
              <p className="text-gray-600 text-center">
                Download a formatted copy of the note to read or print.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-8 border border-gray-200 shadow-lg">
              <div className="w-16 h-16 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl flex items-center justify-center mb-6 mx-auto">
                <Text className="w-8 h-8 text-white" aria-hidden="true" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-4 text-center">Plain text</h3>
              <p className="text-gray-600 text-center">
                Copy the note or download a TXT file to paste into another editor.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-8 border border-gray-200 shadow-lg">
              <div className="w-16 h-16 bg-gradient-to-br from-amber-600 to-orange-600 rounded-xl flex items-center justify-center mb-6 mx-auto">
                <FileCode2 className="w-8 h-8 text-white" aria-hidden="true" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900 mb-4 text-center">CCD XML</h3>
              <p className="text-gray-600 text-center">
                Download a basic XML file. Check which formats your records system accepts before importing it.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-gradient-to-r from-slate-600 to-slate-700">
        <div className="max-w-4xl mx-auto px-6 text-center text-white">
          <h2 className="text-4xl font-bold mb-6">
            Start your own workspace
          </h2>
          <p className="text-xl text-slate-100 mb-8 leading-relaxed">
            Create an account to save drafts and return to your review queue. Use fictional data when exploring Scribsy.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/register" className="bg-white text-slate-700 px-10 py-4 rounded-xl font-semibold text-lg shadow-lg hover:shadow-xl hover:bg-gray-50 transition-all transform hover:-translate-y-1 flex items-center justify-center gap-2" style={{ textDecoration: 'none' }}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Create account
            </Link>
            <Link href="/login" className="border-2 border-white text-white px-10 py-4 rounded-xl font-semibold text-lg hover:bg-white hover:text-slate-700 transition-all flex items-center justify-center gap-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
              </svg>
              Sign In
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-gray-900 text-white py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid lg:grid-cols-4 gap-8 mb-12">
            <div className="lg:col-span-2">
              <div className="flex items-center gap-3 text-2xl font-bold mb-6">
                <div className="w-10 h-10 bg-gradient-to-br from-slate-500 to-slate-600 rounded-xl flex items-center justify-center">
                  <svg className="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2C13.1 2 14 2.9 14 4C14 5.1 13.1 6 12 6C10.9 6 10 5.1 10 4C10 2.9 10.9 2 12 2ZM21 9V7L15 1L13.5 2.5L16.17 5.17L10.5 10.84L11.92 12.25L17.58 6.59L20.17 9.17L21 9ZM1 9L2.5 7.5L5.17 10.17L10.84 4.5L12.25 5.92L6.59 11.58L9.17 14.17L9 15L7 21V22H17V21L15 15L14.17 14.17L11.5 16.84L5.84 11.17L1 9Z"/>
                  </svg>
                </div>
                <span className="text-transparent bg-gradient-to-r from-slate-400 to-slate-400 bg-clip-text">SCRIBSY</span>
              </div>
              <p className="text-gray-300 text-lg leading-relaxed mb-6 max-w-md">
                Scribsy drafts SOAP notes from visit audio or typed notes for you to review and edit.
              </p>
            </div>

            <div>
              <h4 className="text-lg font-semibold mb-6">Product</h4>
              <ul className="space-y-4">
                <li><Link href="/" className="text-gray-300 hover:text-slate-400 transition-colors">Home</Link></li>
                <li><Link href="/sample-visit" className="text-gray-300 hover:text-slate-400 transition-colors">Sample visit</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="text-lg font-semibold mb-6">Support</h4>
              <ul className="space-y-4">
                <li><Link href="/contact" className="text-gray-300 hover:text-slate-400 transition-colors">Contact Us</Link></li>
              </ul>
            </div>
          </div>

          <div className="border-t border-gray-800 pt-8">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="text-gray-400 text-sm">
                © {new Date().getFullYear()} Scribsy
              </div>
              <div className="flex items-center gap-6">
                <Link href="/register" className="bg-gradient-to-r from-slate-600 to-slate-700 text-white px-6 py-2 rounded-lg font-medium hover:from-slate-700 hover:to-slate-800 transition-all" style={{ textDecoration: 'none' }}>
                  Create account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
