'use client';

import React, { useState } from 'react';
import { Wordmark } from '@/components/wordmark';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import Link from 'next/link';

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    // Create mailto link
    const subject = encodeURIComponent(`Scribsy Contact: ${formData.subject}`);
    const body = encodeURIComponent(`
Name: ${formData.name}
Email: ${formData.email}
Subject: ${formData.subject}

Message:
${formData.message}

---
Sent from Scribsy Contact Form
    `.trim());

    const mailtoLink = `mailto:zelunhe@gmail.com?subject=${subject}&body=${body}`;
    
    // Open email client
    window.location.href = mailtoLink;
    
    setSubmitted(true);
    setIsSubmitting(false);
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center py-12 px-4">
        <div className="max-w-md w-full text-center">
          <div className="bg-card rounded-2xl shadow-sm border border-border p-5 sm:p-8">
            <div className="w-16 h-16 bg-gradient-to-br from-slate-600 to-slate-700 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-foreground mb-4">Finish in your email app</h2>
            <p className="text-muted-foreground mb-8">
              Review the draft and send it from your email app.
              If the draft didn’t open, email us directly at{' '}
              <a href="mailto:zelunhe@gmail.com" className="text-[var(--link)] hover:underline font-medium">
                zelunhe@gmail.com
              </a>
            </p>
            <div className="space-y-4">
              <button
                onClick={() => setSubmitted(false)}
                className="w-full bg-slate-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-slate-700 transition-colors"
              >
                Send Another Message
              </button>
              <Link 
                href="/"
                className="block w-full border border-border text-foreground px-6 py-3 rounded-lg font-medium hover:bg-accent transition-colors"
              >
                Back to Home
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-12 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="flex justify-end"><ThemeToggle compact /></div>
          <Link href="/" className="inline-flex items-center gap-3 text-2xl font-bold text-foreground mb-8">
            <Wordmark />
          </Link>
          <h1 className="text-4xl lg:text-5xl font-bold text-foreground mb-6">
            Get in Touch
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
            Ask a question about Scribsy or share feedback on the demo.
            Please leave patient information out of your message.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-12">
          {/* Contact Form */}
          <div className="bg-card rounded-2xl shadow-sm border border-border p-5 sm:p-8">
            <h2 className="text-2xl font-bold text-foreground mb-2">Send us a message</h2>
            <p className="text-muted-foreground text-sm mb-6">
              This form opens a draft in your email app. You send it from there.
            </p>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-[var(--body-text)] mb-2">
                    Full Name
                  </label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border border-[var(--control-border)] bg-[var(--input)] rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-slate-500 transition-colors"
                    placeholder="Dr. Jane Smith"
                  />
                </div>
                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-[var(--body-text)] mb-2">
                    Email Address
                  </label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    required
                    value={formData.email}
                    onChange={handleChange}
                    className="w-full px-4 py-3 border border-[var(--control-border)] bg-[var(--input)] rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-slate-500 transition-colors"
                    placeholder="jane@hospital.com"
                  />
                </div>
              </div>
              
              <div>
                <label htmlFor="subject" className="block text-sm font-medium text-[var(--body-text)] mb-2">
                  Subject
                </label>
                <input
                  type="text"
                  id="subject"
                  name="subject"
                  required
                  value={formData.subject}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-[var(--control-border)] bg-[var(--input)] rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-slate-500 transition-colors"
                  placeholder="Help with SOAP note generation"
                />
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-medium text-[var(--body-text)] mb-2">
                  Message
                </label>
                <textarea
                  id="message"
                  name="message"
                  required
                  rows={6}
                  value={formData.message}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-[var(--control-border)] bg-[var(--input)] rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-slate-500 transition-colors resize-none"
                  placeholder="Tell us how we can help you..."
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-gradient-to-r from-slate-600 to-slate-700 text-white px-8 py-4 rounded-lg font-semibold text-lg shadow-lg hover:shadow-xl hover:from-slate-700 hover:to-slate-800 transition-all transform hover:-translate-y-1 disabled:opacity-50 disabled:transform-none"
              >
                {isSubmitting ? 'Opening Email Client...' : 'Send Message'}
              </button>
            </form>
          </div>

          {/* Contact Info */}
          <div className="space-y-8">
            <div className="bg-secondary rounded-2xl p-5 sm:p-8 border border-border">
              <h3 className="text-xl font-bold text-foreground mb-4">Direct Contact</h3>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-slate-600 rounded-lg flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 4.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Email</p>
                    <a href="mailto:zelunhe@gmail.com" className="text-[var(--link)] hover:underline">
                      zelunhe@gmail.com
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-card rounded-2xl shadow-sm border border-border p-5 sm:p-8">
              <h3 className="text-xl font-bold text-foreground mb-4">Frequently Asked Questions</h3>
              <div className="space-y-4">
                <div>
                  <h4 className="font-medium text-foreground mb-2">How does Scribsy work?</h4>
                  <p className="text-muted-foreground text-sm">Scribsy drafts a SOAP note from a transcript or typed notes. You check the draft, make corrections and decide when to finalize it.</p>
                </div>
                <div>
                  <h4 className="font-medium text-foreground mb-2">Can I use real patient data in the demo?</h4>
                  <p className="text-muted-foreground text-sm">
                    Use fictional data only. Scribsy makes no claim of HIPAA compliance.{" "}
                    <Link className="text-[var(--link)] underline" href="/#security">See how Scribsy handles audio and text</Link>.
                  </p>
                </div>
                <div>
                  <h4 className="font-medium text-foreground mb-2">Can I try Scribsy without an account?</h4>
                  <p className="text-muted-foreground text-sm">
                    Yes. Open the <Link className="text-[var(--link)] underline" href="/sample-visit">sample visit</Link>{" "}
                    to compare a prepared draft with the transcript, edit the note and download a sample PDF.
                  </p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
