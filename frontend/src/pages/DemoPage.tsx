import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, KeyRound, RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { saveCaseLink } from '../lib/caseStorage';

interface DemoCase {
  report_id: string;
  case_reference: string;
  report_type: 'lost' | 'found';
  item_name: string;
  access_token: string;
  private_case_url: string;
}

export function DemoPage() {
  const queryClient = useQueryClient();
  const [resetting, setResetting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['demo-cases'],
    queryFn: () => apiFetch<{ demo_cases: DemoCase[] }>('/demo/cases')
  });

  const handleResetDemo = async () => {
    setResetting(true);
    setStatusMessage(null);
    try {
      await apiFetch('/demo/reset', { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['demo-cases'] });
      await queryClient.invalidateQueries({ queryKey: ['public-reports'] });
      setStatusMessage('Demo dataset reset cleanly. All demo cases are ready.');
    } finally {
      setResetting(false);
    }
  };

  const openDemoCase = (c: DemoCase) => {
    saveCaseLink({
      reportId: c.report_id,
      caseReference: c.case_reference,
      itemName: c.item_name,
      reportType: c.report_type,
      token: c.access_token
    });
  };

  const cases = data?.demo_cases ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-[#0B1324] text-white rounded-lg p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            One-Click Live Demonstration Mode
          </div>
          <h1 className="text-2xl font-bold">Try Lost &amp; Found Detective</h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Explore pre-seeded lost and found cases with real computed compatibility scores,
            false-positive rejection, private verification answers, and handover tracking—no login required.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDemo}
          disabled={resetting}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${resetting ? 'animate-spin' : ''}`} aria-hidden="true" />
          {resetting ? 'Resetting...' : 'Reset Demo Data'}
        </button>
      </div>

      {statusMessage && (
        <div role="status" className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
          {statusMessage}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 text-base">2-Minute Judge Walkthrough</h2>
        <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-700">
          <li>
            Open <strong>LFD-DEMO01 (Black Leather Bi-fold Wallet)</strong> below using its private case link.
          </li>
          <li>
            Inspect the ranked matches: <strong>Dark Leather Bi-fold Wallet</strong> scores high compatibility,
            while <strong>Brown Canvas Travel Wallet</strong> is ranked low/rejected.
          </li>
          <li>
            Click <strong>Compare &amp; Verify</strong> → <strong>Initiate Ownership Verification</strong> and
            answer <code>A.M.</code> and <code>Blue metro pass</code>.
          </li>
          <li>
            Proceed to <strong>Handover Coordination</strong>, choose <em>College Main Reception Desk</em>,
            and click <strong>Mark Item Recovered</strong>.
          </li>
        </ol>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-amber-600" aria-hidden="true" />
          <h2 className="font-semibold text-slate-900 text-sm">Seeded Demo Private Case Links</h2>
        </div>

        {isLoading ? (
          <div className="p-6 text-sm text-slate-500">Loading demo cases...</div>
        ) : (
          cases.map((c) => (
            <div key={c.report_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded ${
                      c.report_type === 'lost'
                        ? 'bg-slate-900 text-white'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {c.report_type}
                  </span>
                  <span className="font-mono text-xs text-slate-500">{c.case_reference}</span>
                  <span className="font-semibold text-sm text-slate-900">{c.item_name}</span>
                </div>
              </div>

              <Link
                to={`/cases/${c.report_id}#token=${c.access_token}`}
                onClick={() => openDemoCase(c)}
                className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium shrink-0"
              >
                Open Private Case <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
