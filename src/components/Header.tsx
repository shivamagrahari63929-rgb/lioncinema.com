import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { LogOut, Menu, ShieldCheck, User as UserIcon, X } from 'lucide-react';
import { BrandMark } from './BrandLogo';

interface HeaderProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  user: User | null;
  isAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  currentRoute,
  onNavigate,
  user,
  isAdmin,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const navItems = [
    { label: 'Home', route: '/' },
    { label: 'Movies', route: '/movies' },
    { label: 'Web Series', route: '/series' },
    { label: 'Browse', route: '/search' },
    ...(isAdmin ? [{ label: 'Admin', route: '/admin' }] : []),
  ];

  const handleNav = (route: string) => {
    onNavigate(route);
    setMobileOpen(false);
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#080808]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="inline-flex items-center gap-2.5 text-lg font-display font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <BrandMark className="w-7 h-7 shrink-0" />
          <span>
            LION<span className="text-[#E50914]">CINEMA</span>
          </span>
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#A8A8A8]" aria-label="Main navigation">
          {navItems.map((item) => {
            const active =
              item.route === '/'
                ? currentRoute === '/' || currentRoute === ''
                : currentRoute.startsWith(item.route);
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  active
                    ? 'text-white border-[#E50914]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div ref={menuContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#151515] hover:bg-[#1C1C1C] border border-white/10 text-sm text-white transition-colors whitespace-nowrap shrink-0"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-4 h-4 text-[#A8A8A8]" />
                )}
                <span className="hidden sm:inline max-w-[120px] truncate">
                  {user.displayName || 'Account'}
                </span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-[#151515] border border-white/10 rounded-lg shadow-2xl py-1.5 z-50">
                  <div className="px-3.5 py-2 border-b border-white/10">
                    <p className="text-sm font-semibold text-white truncate">
                      {user.displayName || 'Viewer'}
                    </p>
                    <p className="text-xs text-[#A8A8A8] truncate">{user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNav('/account')}
                    className="w-full text-left px-3.5 py-2 text-sm text-white hover:bg-[#1C1C1C] flex items-center gap-2"
                  >
                    <UserIcon className="w-4 h-4 text-[#A8A8A8]" />
                    My Account & Watchlist
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNav('/admin')}
                      className="w-full text-left px-3.5 py-2 text-sm text-white hover:bg-[#1C1C1C] flex items-center gap-2"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#E50914]" />
                      Admin Dashboard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full text-left px-3.5 py-2 text-sm text-[#A8A8A8] hover:text-white hover:bg-[#1C1C1C] flex items-center gap-2 border-t border-white/10 mt-1"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 text-[#A8A8A8] hover:text-white rounded-md"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-[#151515] border-t border-white/10 px-4 py-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => handleNav(item.route)}
              className="w-full text-left px-3 py-2.5 rounded-md text-sm font-medium text-white hover:bg-[#1C1C1C]"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
