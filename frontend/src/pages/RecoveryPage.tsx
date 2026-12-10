import React, { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, MapPin, PackageCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { getSavedCases, getTokenForCase } from '../lib/caseStorage';
import { StatusBadge } from '../components/StatusBadge';

const TIMELINE_STEPS = [
  { key: 'potential_match_identified', label: 'Potential Match Identified' },
  { key: 'claim_requested', label: 'Claim Requested' },
  { key: 'verification_in_progress', label: 'Verification in Progress' },
  { key: 'verification_passed', label: 'Verification Passed' },
  { key: 'human_review', label: 'Human Review (If Required)' },
  { key: 'handover_coordination', label: 'Handover Coordination' },
  { key: 'item_recovered', label: 'Item Recovered' },
  { key: 'case_closed', label: 'Case Closed' }
];

interface RecoveryDetail {
  id: string;
  match_id: string;
  status: string;
  handover_location: string | null;
  handover_notes: string | null;
  recovered_at: string | null;
  lost_item_name: string;
  found_item_name: string;
  custody_status: string | null;
  claim_status: string | null;
  safe_handover_suggestions: {
    name: string;
    category: string;
    address: string;
    latitude: number;
    longitude: number;
  }[];
  events: {
    id: string;
    actor_role: string;
    event_type: string;
    notes: string | null;
    created_at: string;
  }[];
}

export function RecoveryPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const caseParam = searchParams.get('case');
  const activeToken =
    (caseParam ? getTokenForCase(caseParam) : null) ?? getSavedCases()[0]?.token ?? null;

  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['recovery', id, activeToken],
    queryFn: () => apiFetch<{ recovery: RecoveryDetail }>(`/recovery/${id}`, { caseToken: activeToken }),
    enabled: Boolean(id && activeToken)
  });

  if (!activeToken) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md mt-8">
        Open this recovery case from your private case link.
      </div>
    );
  }

  if (isLoading) {
    return <div className="max-w-4xl mx-auto p-8 text-sm text-slate-500">Loading recovery case...</div>;
  }

  const recovery = data?.recovery;
  if (!recovery) {
    return <div className="max-w-4xl mx-auto p-8 text-sm text-rose-600">Recovery case not found.</div>;
  }

  const currentIdx = TIMELINE_STEPS.findIndex((s) => s.key === recovery.status);

  const recordEvent = async (status: string, e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/recovery/${recovery.id}/events`, {
        method: 'POST',
        caseToken: activeToken,
        body: JSON.stringify({
          status,
          handover_location: location || recovery.handover_location || undefined,
          handover_notes: notes || recovery.handover_notes || undefined
        })
      });
      await queryClient.invalidateQueries({ queryKey: ['recovery', id] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update recovery status');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Recovery Coordination
          </span>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            {recovery.lost_item_name} ↔ {recovery.found_item_name}
          </h1>
          {recovery.custody_status && (
            <p className="text-xs text-slate-600 mt-1 capitalize">
              Current custody: {recovery.custody_status.replace(/_/g, ' ')}
            </p>
          )}
        </div>
        <StatusBadge status={recovery.status} />
      </section>

      {error && (
        <div role="alert" className="p-3.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 text-sm">Case Progress Timeline</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {TIMELINE_STEPS.map((step, idx) => {
            const done = idx <= currentIdx;
            const active = idx === currentIdx;
            return (
              <div
                key={step.key}
                className={`p-3 rounded-md border text-xs ${
                  active
                    ? 'bg-cyan-50 border-cyan-300 text-cyan-900 font-semibold'
                    : done
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 shrink-0 ${done ? 'text-emerald-600' : 'text-slate-300'}`}
                    aria-hidden="true"
                  />
                  <span>{step.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
          <MapPin className="w-4 h-4 text-cyan-600" aria-hidden="true" />
          Safe Public Handover Coordination
        </h2>
        <p className="text-xs text-slate-600">
          Select an official reception or security desk. Private home addresses are never used.
        </p>

        <div className="flex flex-wrap gap-2">
          {recovery.safe_handover_suggestions.map((loc) => (
            <button
              key={loc.name}
              type="button"
              onClick={() => setLocation(`${loc.name} (${loc.address})`)}
              className="px-3 py-1.5 text-xs rounded border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              {loc.name}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => recordEvent('handover_coordination', e)} className="space-y-3">
          <div>
            <label htmlFor="handover-loc" className="block text-xs font-medium text-slate-700 mb-1">
              Selected Handover Location
            </label>
            <input
              id="handover-loc"
              type="text"
              value={location || recovery.handover_location || ''}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Choose a safe public location above or enter one..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>
          <div>
            <label htmlFor="handover-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Handover Notes / Availability Window
            </label>
            <textarea
              id="handover-notes"
              rows={2}
              value={notes || recovery.handover_notes || ''}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Available at College Main Reception Desk between 2 PM and 4 PM"
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={saving || recovery.status === 'item_recovered'}
              className="px-4 min-h-[44px] rounded-md bg-[#0B1324] hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              Save Handover Plan
            </button>

            {recovery.status !== 'item_recovered' && recovery.status !== 'case_closed' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => recordEvent('item_recovered')}
                className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                <PackageCheck className="w-4 h-4" aria-hidden="true" />
                Mark Item Recovered
              </button>
            )}
          </div>
        </form>
      </section>

      {recovery.events && recovery.events.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <h2 className="font-semibold text-slate-900 text-sm">Recovery Event Log</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {recovery.events.map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="font-semibold capitalize">{ev.event_type.replace(/_/g, ' ')}</span>
                  <span className="text-slate-500 ml-2">({ev.actor_role})</span>
                  {ev.notes && <div className="text-slate-600 mt-0.5">{ev.notes}</div>}
                </div>
                <span className="text-slate-400 shrink-0">{new Date(ev.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
