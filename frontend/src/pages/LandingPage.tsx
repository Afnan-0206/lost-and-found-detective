import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  EyeOff,
  KeyRound,
  Lock,
  Search,
  SearchCheck,
  Sparkles
} from 'lucide-react';

export function LandingPage() {
  return (
    <div>
      {/* Hero Section */}
      <section className="bg-[#0B1324] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-22 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Zero-Login Anonymous Case Links • Gemini Multimodal Matching
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
              Find it. Verify it. Bring it home.
            </h1>

            <p className="text-slate-300 text-base sm:text-lg max-w-2xl leading-relaxed">
              Lost &amp; Found Detective analyses uploaded item photographs, ranks multi-signal
              compatibility across visual, semantic, time, and location evidence, protects private
              ownership clues, and coordinates safe handovers—with no account required.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/report/lost"
                className="inline-flex items-center gap-2 bg-cyan-600 hover:bg-cyan-500 text-white font-medium px-5 min-h-[44px] rounded-md transition-colors text-sm"
              >
                Report Lost Item
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/report/found"
                className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-[#0B1324] font-semibold px-5 min-h-[44px] rounded-md transition-colors text-sm"
              >
                Report Found Item
              </Link>
              <Link
                to="/demo"
                className="inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium px-5 min-h-[44px] rounded-md border border-slate-700 transition-colors text-sm"
              >
                <Sparkles className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                Try Live Demo
              </Link>
              <Link
                to="/browse"
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white text-sm font-medium px-3 min-h-[44px]"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                Browse Public Items
              </Link>
            </div>
          </div>

          {/* AI Matching Preview */}
          <div className="lg:col-span-5">
            <div className="bg-[#111C33] border border-slate-700/80 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
                    Explainable Signal Ranking
                  </span>
                  <h2 className="text-sm font-semibold text-white mt-0.5">
                    Black Leather Bi-fold Wallet
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                  91 / 100
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                {[
                  { label: 'Visual Compatibility (30%)', val: 92 },
                  { label: 'Description Similarity (25%)', val: 88 },
                  { label: 'Location Proximity (20%)', val: 96 },
                  { label: 'Time Compatibility (15%)', val: 89 }
                ].map((s) => (
                  <div key={s.label}>
                    <div className="flex justify-between text-slate-300 mb-1">
                      <span>{s.label}</span>
                      <span className="font-mono">{s.val}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${s.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Ownership verification required before handover
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three-Stage Explanation */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl font-bold text-slate-900">
            Report → Understand → Match → Verify → Notify → Recover
          </h2>
          <p className="text-slate-600 mt-2 text-sm">
            Four specialized backend agents collaborate through a controlled state machine so visual
            similarity alone can never authorize a handover.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <article className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="w-9 h-9 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center">
              <Camera className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-semibold text-slate-900">1. Multimodal Vision Intake</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Upload a photograph with EXIF metadata stripped automatically. Gemini Vision extracts
              structured attributes for you to confirm, or deterministic fallback keeps working offline.
            </p>
          </article>

          <article className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="w-9 h-9 rounded-md bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center">
              <SearchCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-semibold text-slate-900">2. Hybrid Multi-Signal Matching</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Cheap category, time, and location signals filter candidates first, followed by top-K
              pairwise visual comparison and transparent, evidence-backed explanations.
            </p>
          </article>

          <article className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="w-9 h-9 rounded-md bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <h3 className="font-semibold text-slate-900">3. Anonymous Verification &amp; Handover</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Manage your case via a 256-bit private URL fragment link. Verified owners coordinate
              pickup at safe public reception or security desks.
            </p>
          </article>
        </div>
      </section>

      {/* Privacy Explanation */}
      <section className="bg-white border-t border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-3">
            <h2 className="text-xl font-bold text-slate-900">Privacy without accounts</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every report issues a cryptographically random 256-bit capability token placed in the
              URL fragment (<code>#token=...</code>). Only its SHA-256 hash is stored on the server,
              and private ownership clues are never returned in public listings.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <KeyRound className="w-4 h-4 text-cyan-700" aria-hidden="true" />
              <div className="font-semibold text-slate-900">256-Bit Case Links</div>
              <div className="text-xs text-slate-600">
                Bookmarkable, rotatable capability URLs transmitted via Authorization headers only.
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <EyeOff className="w-4 h-4 text-amber-600" aria-hidden="true" />
              <div className="font-semibold text-slate-900">EXIF &amp; Evidence Vault</div>
              <div className="text-xs text-slate-600">
                Uploaded images are stripped of EXIF GPS data; expected answers are hashed server-side.
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
