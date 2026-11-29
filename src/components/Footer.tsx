import React from 'react';
import { BrandMark } from './BrandLogo';

interface FooterProps {
  onNavigate: (route: string) => void;
  onOpenConsent: () => void;
}

export function Footer({ onNavigate, onOpenConsent }: FooterProps) {
  const legalLinks = [
    { label: 'About Us', route: '/legal/about' },
    { label: 'Contact Us', route: '/legal/contact' },
    { label: 'Privacy Policy', route: '/legal/privacy' },
    { label: 'Terms & Conditions', route: '/legal/terms' },
    { label: 'Cookie Policy', route: '/legal/cookies' },
    { label: 'Copyright Policy', route: '/legal/copyright' },
    { label: 'DMCA / Takedown', route: '/legal/dmca' },
    { label: 'Content Licensing', route: '/legal/licensing' },
    { label: 'Grievance Contact', route: '/legal/grievance' },
  ];

  const browseLinks = [
    { label: 'All Movies', route: '/movies' },
    { label: 'Web Series', route: '/series' },
    { label: 'Search & Filters', route: '/search' },
    { label: 'My Watchlist', route: '/account' },
  ];

  return (
    <footer className="bg-[#080808] border-t border-white/10 mt-16">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-3">
            <div className="inline-flex items-center gap-2.5 text-lg font-display font-extrabold text-white">
              <BrandMark className="w-6 h-6" />
              <span>
                LION<span className="text-[#E50914]">CINEMA</span>
              </span>
            </div>
            <p className="text-sm text-[#A8A8A8] max-w-md leading-relaxed">
              Your Entertainment. Your Experience. Authorized regional and international films, web series, and documentaries streamed in adaptive HD.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenConsent}
                className="text-xs text-[#A8A8A8] hover:text-white underline underline-offset-4 transition-colors"
              >
                Privacy & Ad Consent Preferences
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-white uppercase mb-3">
              Explore
            </h3>
            <ul className="space-y-2 text-sm text-[#A8A8A8]">
              {browseLinks.map((link) => (
                <li key={link.route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(link.route)}
                    className="hover:text-white transition-colors"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold tracking-wider text-white uppercase mb-3">
              Legal & Compliance
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-2 text-sm text-[#A8A8A8]">
              {legalLinks.map((link) => (
                <li key={link.route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(link.route)}
                    className="hover:text-white transition-colors text-left"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A8A8A8]">
          <p>© {new Date().getFullYear()} LIONCINEMA. All rights reserved. Only licensed, original, or public-domain works are distributed.</p>
          <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">
            XML Sitemap
          </a>
        </div>
      </div>
    </footer>
  );
}
