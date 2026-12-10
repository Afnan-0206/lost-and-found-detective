import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { getSavedCases, getTokenForCase } from '../lib/caseStorage';
import { StatusBadge } from '../components/StatusBadge';

interface ClaimDetail {
  id: string;
  match_id: string;
  claimant_report_id: string;
  status: string;
  verification_result: string | null;
  attempts_count: number;
  max_attempts: number;
  review_notes: string | null;
  lost_item_name: string;
  found_item_name: string;
  questions: {
    id: string;
    question: string;
    question_type: string;
  }[];
  attempts: {
    id: string;
    result: string;
    score: number;
    attempted_at: string;
  }[];
}

export function VerificationPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const caseParam = searchParams.get('case');
  const activeToken =
    (caseParam ? getTokenForCase(caseParam) : null) ?? getSavedCases()[0]?.token ?? null;

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['claim', id, activeToken],
    queryFn: () => apiFetch<{ claim: ClaimDetail }>(`/claims/${id}`, { caseToken: activeToken }),
    enabled: Boolean(id && activeToken)
  });

  if (!activeToken) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md mt-8">
        A valid private case token is required to access ownership verification.
      </div>
    );
  }

  if (isLoading) {
    return <div className="max-w-3xl mx-auto p-8 text-sm text-slate-500">Loading verification...</div>;
  }

  const claim = data?.claim;
  if (!claim) {
    return <div className="max-w-3xl mx-auto p-8 text-sm text-rose-600">Claim not found.</div>;
  }

  const claimantToken = getTokenForCase(claim.claimant_report_id);
  const isPassed = claim.status === 'verification_passed' || claim.status === 'approved';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimantToken) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = claim.questions.map((q) => ({
        question_id: q.id,
        answer: answers[q.id] ?? ''
      }));

      await apiFetch(`/claims/${claim.id}/verify`, {
        method: 'POST',
        caseToken: claimantToken,
        body: JSON.stringify({ answers: payload })
      });
      await queryClient.invalidateQueries({ queryKey: ['claim', id] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-cyan-600" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Ownership Verification
              </span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">
              {claim.lost_item_name} ↔ {claim.found_item_name}
            </h1>
          </div>
          <StatusBadge status={claim.status} />
        </div>

        <div className="text-xs text-slate-600 flex items-center justify-between bg-slate-50 px-3 py-2 rounded border border-slate-200">
          <span>
            Attempts used: <strong>{claim.attempts_count}</strong> / {claim.max_attempts}
          </span>
          <span>Expected answers are hashed and never exposed</span>
        </div>

        {claim.verification_result && (
          <div
            role="status"
            aria-live="polite"
            className={`p-3.5 rounded-md text-sm flex items-start gap-2 border ${
              isPassed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : claim.status === 'requires_review'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {isPassed ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <div>
              <div className="font-medium">{claim.verification_result}</div>
              {claim.review_notes && <div className="text-xs mt-1">Review note: {claim.review_notes}</div>}
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {isPassed ? (
          <div className="pt-2">
            <Link
              to={`/recovery/${claim.match_id}?case=${caseParam || claim.claimant_report_id}`}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Proceed to Handover Coordination
            </Link>
          </div>
        ) : claimantToken ? (
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            {claim.questions.map((q, idx) => (
              <div key={q.id} className="space-y-1.5">
                <label htmlFor={`q-${q.id}`} className="block text-sm font-medium text-slate-800">
                  Question {idx + 1}: {q.question}
                </label>
                <input
                  id={`q-${q.id}`}
                  type="text"
                  required
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  placeholder="Enter your answer..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            ))}

            <button
              type="submit"
              disabled={submitting || claim.attempts_count >= claim.max_attempts}
              className="bg-[#0B1324] hover:bg-slate-800 disabled:opacity-50 text-white font-medium px-5 min-h-[44px] rounded-md text-sm cursor-pointer"
            >
              {submitting ? 'Verifying...' : 'Submit Ownership Answers'}
            </button>
          </form>
        ) : (
          <div className="text-sm text-slate-600">
            Waiting for the claimant to submit their ownership verification answers.
          </div>
        )}
      </section>

      {claim.attempts.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="font-semibold text-slate-900 text-sm">Verification Attempt History</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {claim.attempts.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between">
                <StatusBadge status={a.result} />
                <span className="text-slate-500">{new Date(a.attempted_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
