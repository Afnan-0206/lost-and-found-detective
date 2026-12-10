import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { apiFetch, ApiError, resolveImageUrl } from '../lib/api';
import { getSavedCases, getTokenForCase } from '../lib/caseStorage';
import { ConfidenceBadge, StatusBadge } from '../components/StatusBadge';

interface ReportDetail {
  id: string;
  case_reference: string;
  report_type: 'lost' | 'found';
  item_name: string;
  category: string;
  public_description: string;
  location_label: string;
  event_timestamp: string;
  custody_status: string | null;
  images: { id: string; url: string }[];
  attributes: {
    item_type: string | null;
    primary_colour: string | null;
    secondary_colour: string | null;
    brand: string | null;
    visible_features: string[];
  } | null;
}

interface MatchDetail {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  match_score: number;
  confidence_label: string;
  status: string;
  signals: {
    visual: number | null;
    description: number | null;
    location: number | null;
    time: number | null;
    category: number;
  };
  explanation: string[];
  pairwise_visual_analysis: {
    sharedVisibleCharacteristics: string[];
    conflictingVisibleCharacteristics: string[];
    distinctiveSimilarities: string[];
    unclearOrOccludedDetails: string[];
    needsHumanVerification: boolean;
    provider?: string;
  } | null;
  lost_report: ReportDetail;
  found_report: ReportDetail;
  claim: { id: string; status: string; claimant_report_id: string } | null;
  recovery: { id: string; status: string } | null;
}

export function MatchDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const caseParam = searchParams.get('case');
  const activeToken =
    (caseParam ? getTokenForCase(caseParam) : null) ?? getSavedCases()[0]?.token ?? null;

  const [actionError, setActionError] = useState<string | null>(null);
  const [initiating, setInitiating] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['match', id, activeToken],
    queryFn: () => apiFetch<{ match: MatchDetail }>(`/matches/${id}`, { caseToken: activeToken }),
    enabled: Boolean(id && activeToken)
  });

  if (!activeToken) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md mt-8">
        Open this match from your private case-access link (<code>/cases/:id#token=...</code>) to
        inspect details and initiate verification.
      </div>
    );
  }

  if (isLoading) {
    return <div className="max-w-6xl mx-auto p-8 text-sm text-slate-500">Loading match comparison...</div>;
  }

  if (error || !data?.match) {
    return (
      <div role="alert" className="max-w-6xl mx-auto p-8 text-sm text-rose-600">
        Unable to load match details. Ensure you opened this from an authorized case link.
      </div>
    );
  }

  const m = data.match;
  const lostToken = getTokenForCase(m.lost_report_id);
  const canInitiateClaim = Boolean(lostToken);
  const activeCaseId = caseParam || (lostToken ? m.lost_report_id : m.found_report_id);

  const handleInitiateClaim = async () => {
    if (!lostToken) return;
    setActionError(null);
    setInitiating(true);
    try {
      const res = await apiFetch<{ claim: { id: string } }>(`/matches/${m.id}/claim`, {
        method: 'POST',
        caseToken: lostToken
      });
      await queryClient.invalidateQueries({ queryKey: ['match', id] });
      navigate(`/claims/${res.claim.id}?case=${m.lost_report_id}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to initiate claim');
    } finally {
      setInitiating(false);
    }
  };

  const handleRecalculate = async () => {
    await apiFetch(`/matches/${m.id}/recalculate`, { method: 'POST', caseToken: activeToken });
    await queryClient.invalidateQueries({ queryKey: ['match', id] });
  };

  const signalRows = [
    { label: 'Visual Compatibility (30%)', score: m.signals.visual },
    { label: 'Description Similarity (25%)', score: m.signals.description },
    { label: 'Location Compatibility (20%)', score: m.signals.location },
    { label: 'Time Compatibility (15%)', score: m.signals.time },
    { label: 'Category Compatibility (10%)', score: m.signals.category }
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <ConfidenceBadge label={m.confidence_label} />
            <StatusBadge status={m.recovery?.status ?? m.claim?.status ?? m.status} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Side-by-Side Comparison: {m.lost_report.item_name} ↔ {m.found_report.item_name}
          </h1>
          <p className="text-xs text-slate-500">
            Compatibility scores rank plausibility only—ownership verification is required before handover.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-xs text-slate-500">Compatibility</div>
            <div className="text-3xl font-bold text-slate-900">{m.match_score}/100</div>
          </div>
          <button
            type="button"
            onClick={handleRecalculate}
            aria-label="Recalculate compatibility signals"
            className="p-2.5 min-w-[44px] min-h-[44px] rounded-md border border-slate-300 hover:bg-slate-50 text-slate-600 cursor-pointer flex items-center justify-center"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Side-by-Side Reports */}
      <div className="grid md:grid-cols-2 gap-6">
        {[m.lost_report, m.found_report].map((rep) => (
          <article key={rep.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span
                className={`text-xs font-bold uppercase px-2 py-0.5 rounded ${
                  rep.report_type === 'lost'
                    ? 'bg-slate-900 text-white'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {rep.report_type} Report
              </span>
              <span className="font-mono text-xs text-slate-500">{rep.case_reference}</span>
            </div>

            <div className="p-5 space-y-4">
              {rep.images?.[0] ? (
                <img
                  src={resolveImageUrl(rep.images[0].url)}
                  alt={`${rep.report_type} ${rep.item_name}`}
                  className="w-full h-52 object-cover rounded-md border border-slate-200 bg-slate-100"
                />
              ) : (
                <div className="w-full h-52 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-500">
                  No photograph uploaded
                </div>
              )}

              <div>
                <h2 className="font-semibold text-slate-900">{rep.item_name}</h2>
                <p className="text-sm text-slate-600 mt-1">{rep.public_description}</p>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
                  <span>{rep.location_label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{new Date(rep.event_timestamp).toLocaleString()}</span>
                </div>
                {rep.custody_status && (
                  <div className="text-amber-700 font-medium capitalize">
                    Custody: {rep.custody_status.replace(/_/g, ' ')}
                  </div>
                )}
              </div>

              {rep.attributes && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {rep.attributes.primary_colour && (
                    <span className="px-2 py-0.5 text-[11px] bg-slate-100 rounded border border-slate-200">
                      Colour: {rep.attributes.primary_colour}
                    </span>
                  )}
                  {rep.attributes.brand && (
                    <span className="px-2 py-0.5 text-[11px] bg-slate-100 rounded border border-slate-200">
                      Brand: {rep.attributes.brand}
                    </span>
                  )}
                  {rep.attributes.visible_features?.map((f) => (
                    <span
                      key={f}
                      className="px-2 py-0.5 text-[11px] bg-cyan-50 text-cyan-800 rounded border border-cyan-200"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>

      {/* Signal Breakdown & Explanations */}
      <div className="grid md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="font-semibold text-slate-900 text-sm">Signal Breakdown</h2>
          <div className="space-y-3">
            {signalRows.map((s) => (
              <div key={s.label}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700">{s.label}</span>
                  <span className="font-mono font-medium text-slate-900">
                    {s.score !== null ? `${s.score}%` : 'Unavailable (renormalized)'}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={s.label}
                  aria-valuenow={s.score ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 bg-slate-100 rounded-full overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full ${s.score === null ? 'bg-slate-300' : 'bg-cyan-600'}`}
                    style={{ width: `${s.score ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="font-semibold text-slate-900 text-sm">Evidence-Based Explanation</h2>
          <ul className="space-y-2 text-sm text-slate-700">
            {m.explanation.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-600 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          {m.pairwise_visual_analysis && (
            <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-600" aria-hidden="true" />
                Gemini Pairwise Visual Comparison
              </div>
              {m.pairwise_visual_analysis.sharedVisibleCharacteristics.length > 0 && (
                <div>
                  <strong>Shared:</strong>{' '}
                  {m.pairwise_visual_analysis.sharedVisibleCharacteristics.join(', ')}
                </div>
              )}
              {m.pairwise_visual_analysis.conflictingVisibleCharacteristics.length > 0 && (
                <div className="text-amber-800">
                  <strong>Conflicting:</strong>{' '}
                  {m.pairwise_visual_analysis.conflictingVisibleCharacteristics.join(', ')}
                </div>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex flex-wrap gap-3">
            {m.claim ? (
              <Link
                to={`/claims/${m.claim.id}?case=${activeCaseId}`}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                View Ownership Verification
              </Link>
            ) : canInitiateClaim ? (
              <button
                type="button"
                onClick={handleInitiateClaim}
                disabled={initiating}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md bg-[#0B1324] hover:bg-slate-800 text-white text-sm font-medium cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                {initiating ? 'Initiating Claim...' : 'Initiate Ownership Verification'}
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                Open from the lost item&apos;s private case link to initiate ownership verification.
              </span>
            )}

            {m.recovery && (
              <Link
                to={`/recovery/${m.recovery.id}?case=${activeCaseId}`}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium"
              >
                Track Recovery Timeline
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
