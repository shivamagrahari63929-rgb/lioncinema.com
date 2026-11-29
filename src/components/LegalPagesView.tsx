import React, { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { submitTakedownOrContactRequest } from '../lib/firestoreService';

export type LegalSlug =
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'cookies'
  | 'copyright'
  | 'dmca'
  | 'licensing'
  | 'grievance';

interface LegalPagesViewProps {
  slug: LegalSlug;
  grievanceEmail?: string;
  onNavigate: (route: string) => void;
}

const LEGAL_COPY: Record<
  LegalSlug,
  { title: string; summary: string; sections: { heading: string; body: string }[] }
> = {
  about: {
    title: 'About LIONCINEMA',
    summary: 'Your Entertainment. Your Experience.',
    sections: [
      {
        heading: 'Authorized Digital Cinema Distribution',
        body: 'LIONCINEMA is an international OTT streaming and authorized download platform dedicated to regional Indian cinema, international feature films, web series, and independent documentaries.',
      },
      {
        heading: 'Rights-First Curation',
        body: 'Every title published on LIONCINEMA is verified for explicit distribution rights, original production ownership, or open/public-domain licensing prior to release.',
      },
    ],
  },
  contact: {
    title: 'Contact Us',
    summary: 'Reach our operations, licensing, and technical support teams.',
    sections: [
      {
        heading: 'Direct Inquiries',
        body: 'Use the form below to reach LIONCINEMA regarding platform support, distribution partnerships, or advertising campaigns.',
      },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    summary: 'How LIONCINEMA collects, isolates, and protects user information.',
    sections: [
      {
        heading: 'Data Minimization & PII Isolation',
        body: 'When you sign in with Google, your email address and consent preferences are stored in an access-restricted private record accessible only to you and verified administrators.',
      },
      {
        heading: 'Privacy-Conscious Analytics',
        body: 'Playback progress, watchlist items, and ad impressions are measured without third-party cross-site behavioral fingerprinting. You may update consent or delete your account data at any time.',
      },
    ],
  },
  terms: {
    title: 'Terms and Conditions',
    summary: 'Rules governing streaming, authorized downloads, and platform access.',
    sections: [
      {
        heading: 'Personal Non-Commercial License',
        body: 'Streaming and authorized offline downloads are provided strictly for personal, non-commercial viewing. Redistribution, re-uploading, or circumvention of expiring media URLs is prohibited.',
      },
      {
        heading: 'Administrator Governance',
        body: 'Content publication and uploads are restricted exclusively to authenticated website administrators.',
      },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    summary: 'Essential session storage and optional consent preferences.',
    sections: [
      {
        heading: 'Essential Storage',
        body: 'LIONCINEMA uses browser storage and Firebase authentication tokens strictly to maintain your sign-in session, playback resume state, and privacy consent selections.',
      },
    ],
  },
  copyright: {
    title: 'Copyright Policy',
    summary: 'Respect for filmmakers, studios, and intellectual property owners.',
    sections: [
      {
        heading: 'Pre-Publication Verification',
        body: 'LIONCINEMA requires copyright ownership records, license start/expiration windows, and administrator approval before any film or episode becomes publicly accessible.',
      },
    ],
  },
  dmca: {
    title: 'DMCA / Copyright Takedown Request',
    summary: 'Submit an official notice of claimed copyright infringement.',
    sections: [
      {
        heading: 'Rapid Administrative Review',
        body: 'Verified rights holders or their authorized agents can submit a takedown notice below. Disputed titles are immediately routed to the LIONCINEMA Admin Copyright Queue for unpublishing and audit logging.',
      },
    ],
  },
  licensing: {
    title: 'Content Licensing Information',
    summary: 'Distribution partnerships for studios and independent creators.',
    sections: [
      {
        heading: 'Supported Licenses',
        body: 'LIONCINEMA distributes Licensed Studio Releases, LIONCINEMA Originals, and verified Public Domain / Creative Commons films with transparent territory and download rights.',
      },
    ],
  },
  grievance: {
    title: 'Grievance Contact & Compliance Officer',
    summary: 'Official escalation channel for content classification or compliance concerns.',
    sections: [
      {
        heading: 'Redressal Timeline',
        body: 'All formal viewer or rights-holder grievances are logged with a tracking ID and reviewed by our appointed compliance officer within 48 business hours.',
      },
    ],
  },
};

export function LegalPagesView({
  slug,
  grievanceEmail,
  onNavigate,
}: LegalPagesViewProps) {
  const page = LEGAL_COPY[slug] || LEGAL_COPY.about;
  const hasForm = slug === 'contact' || slug === 'dmca' || slug === 'grievance';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [targetTitle, setTargetTitle] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTicketId(null);
    setError(null);
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.includes('@') || details.trim().length < 10) {
      setError('Please enter your name, a valid email address, and at least 10 characters of detail.');
      return;
    }
    setSubmitting(true);
    try {
      const requestType = slug === 'dmca' ? 'dmca' : slug === 'grievance' ? 'grievance' : 'contact';
      const id = await submitTakedownOrContactRequest({
        requestType,
        claimantName: name,
        claimantEmail: email,
        targetTitle: targetTitle || undefined,
        details,
      });
      setTicketId(id);
      setName('');
      setEmail('');
      setTargetTitle('');
      setDetails('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap gap-2 pb-4 border-b border-white/10">
        {(Object.keys(LEGAL_COPY) as LegalSlug[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onNavigate(`/legal/${k}`)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              slug === k
                ? 'bg-[#E50914] text-white'
                : 'bg-[#151515] text-[#A8A8A8] hover:text-white border border-white/10'
            }`}
          >
            {LEGAL_COPY[k].title.split(' / ')[0]}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <h1 className="text-3xl font-display font-bold text-white">{page.title}</h1>
        <p className="text-sm text-[#A8A8A8]">{page.summary}</p>
        {slug === 'grievance' && grievanceEmail && (
          <p className="text-xs text-white pt-1">
            Direct Grievance Officer Email: <span className="font-mono">{grievanceEmail}</span>
          </p>
        )}
      </div>

      <div className="space-y-4">
        {page.sections.map((sec) => (
          <div
            key={sec.heading}
            className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-2"
          >
            <h2 className="text-base font-semibold text-white">{sec.heading}</h2>
            <p className="text-sm text-[#A8A8A8] leading-relaxed">{sec.body}</p>
          </div>
        ))}
      </div>

      {hasForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#151515] border border-white/10 rounded-lg p-6 space-y-4"
        >
          <h2 className="text-lg font-display font-bold text-white">
            {slug === 'dmca'
              ? 'Submit DMCA / Takedown Notice'
              : slug === 'grievance'
              ? 'Submit Grievance Report'
              : 'Send a Message'}
          </h2>

          {ticketId && (
            <div className="p-4 rounded bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Submitted successfully. Reference ID: <strong className="font-mono">{ticketId}</strong>
              </span>
            </div>
          )}

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A8A8A8] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A8A8A8] mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
              />
            </div>
          </div>

          {slug === 'dmca' && (
            <div>
              <label className="block text-xs text-[#A8A8A8] mb-1">
                Target Movie / Series Title or Slug
              </label>
              <input
                type="text"
                value={targetTitle}
                onChange={(e) => setTargetTitle(e.target.value)}
                placeholder="e.g. shadow-of-the-crown"
                className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-[#A8A8A8] mb-1">
              Details (minimum 10 characters)
            </label>
            <textarea
              rows={4}
              required
              minLength={10}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="w-full px-3 py-2 bg-[#1C1C1C] border border-white/10 rounded text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 bg-[#E50914] hover:bg-[#c80710] disabled:opacity-50 text-white text-sm font-semibold rounded-md transition-colors"
          >
            {submitting ? 'Submitting...' : 'Submit Request'}
          </button>
        </form>
      )}
    </div>
  );
}
