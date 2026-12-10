import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Compass, FolderKey, Menu, PlusCircle, Search, Sparkles, X } from 'lucide-react';
import { getSavedCases } from '../lib/caseStorage';

export function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const savedCases = getSavedCases();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-md text-sm font-medium transition-colors ${
      isActive
        ? 'bg-slate-800 text-cyan-300'
        : 'text-slate-200 hover:text-white hover:bg-slate-800/70'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-cyan-600 focus:text-white focus:rounded-md focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>

      <header className="bg-[#0B1324] border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 text-white min-h-[44px]">
            <div className="w-9 h-9 rounded-md bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Compass className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span className="font-semibold text-sm tracking-tight block">Lost &amp; Found Detective</span>
              <span className="text-[11px] text-slate-400 hidden sm:block">Find it. Verify it. Bring it home.</span>
            </div>
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            <NavLink to="/browse" className={navLinkClass}>
              <Search className="w-4 h-4" aria-hidden="true" />
              Browse Public Items
            </NavLink>
            <NavLink to="/report/lost" className={navLinkClass}>
              <PlusCircle className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              Report Lost
            </NavLink>
            <NavLink to="/report/found" className={navLinkClass}>
              <PlusCircle className="w-4 h-4 text-amber-400" aria-hidden="true" />
              Report Found
            </NavLink>
            <NavLink to="/demo" className={navLinkClass}>
              <Sparkles className="w-4 h-4 text-cyan-300" aria-hidden="true" />
              Try Live Demo
            </NavLink>
            {savedCases.length > 0 && (
              <NavLink
                to={`/cases/${savedCases[0].reportId}#token=${savedCases[0].token}`}
                className={navLinkClass}
              >
                <FolderKey className="w-4 h-4 text-amber-300" aria-hidden="true" />
                My Cases ({savedCases.length})
              </NavLink>
            )}
          </nav>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200 hover:text-white rounded-md"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden border-t border-slate-800 bg-[#0B1324] px-4 py-3 space-y-1 flex flex-col"
          >
            <NavLink to="/browse" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Browse Public Items
            </NavLink>
            <NavLink to="/report/lost" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Report Lost
            </NavLink>
            <NavLink to="/report/found" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Report Found
            </NavLink>
            <NavLink to="/demo" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Try Live Demo
            </NavLink>
            {savedCases.length > 0 && (
              <NavLink
                to={`/cases/${savedCases[0].reportId}#token=${savedCases[0].token}`}
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                My Cases ({savedCases.length})
              </NavLink>
            )}
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1" tabIndex={-1}>
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
          <span>Lost &amp; Found Detective — Find it. Verify it. Bring it home.</span>
          <span>Zero-login private case-access links • Privacy-preserving ownership verification</span>
        </div>
      </footer>
    </div>
  );
}
