import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  Copy,
  KeyRound,
  RefreshCw
} from 'lucide-react';
import { apiFetch, ApiError, resolveImageUrl } from '../lib/api';
import { extractTokenFromHash, getTokenForCase, saveCaseLink } from '../lib/caseStorage';
import { ConfidenceBadge, StatusBadge } from '../components/StatusBadge';

interface CaseData {
  id: string;
  case_reference: string;
  report_type: 'lost' | 'found';
  item_name: string;
  category: string;
  public_description: string;
  location_label: string;
  event_timestamp: string;
  custody_status: string | null;
  status: string;
  images: { id: string; url: string }[];
  agent_runs: {
    id: string;
    agent_name: string;
    trigger_event: string;
    status: string;
    output_reference: string | null;
  }[];
}

interface MatchItem {
  id: string;
  match_score: number;
  confidence_label: string;
  status: string;
  explanation: string[];
  lost_report: { item_name: string } | null;
  found_report: { item_name: string } | null;
  claim: { id: string; status: string } | null;
  recovery: { id: string; status: string } | null;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

export function CasePortalPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [token, setToken] = useState<string | null>(() => {
    const hashTok = extractTokenFromHash();
    if (hashTok) return hashTok;
    return id ? getTokenForCase(id) : null;
  });
  const [manualTokenInput, setManualTokenInput] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const hashTok = extractTokenFromHash();
    if (hashTok) {
      setToken(hashTok);
    } else if (id) {
      setToken(getTokenForCase(id));
    }
  }, [id]);

  const { data: caseRes, isLoading, error } = useQuery({
    queryKey: ['case', id, token],
    queryFn: () => apiFetch<{ case: CaseData }>(`/cases/${id}`, { caseToken: token }),
    enabled: Boolean(id && token)
  });

  useEffect(() => {
    if (caseRes?.case && token) {
      saveCaseLink({
        reportId: caseRes.case.id,
        caseReference: caseRes.case.case_reference,
        itemName: caseRes.case.item_name,
        reportType: caseRes.case.report_type,
        token
      });
    }
  }, [caseRes, token]);

  const { data: matchesRes } = useQuery({
    queryKey: ['case-matches', id, token],
    queryFn: () => apiFetch<{ matches: MatchItem[] }>(`/cases/${id}/matches`, { caseToken: token }),
    enabled: Boolean(id && token && caseRes?.case)
  });

  const { data: notifRes } = useQuery({
    queryKey: ['case-notifications', id, token],
    queryFn: () =>
      apiFetch<{ notifications: NotificationItem[]; unread_count: number }>(
        `/cases/${id}/notifications`,
        { caseToken: token }
      ),
    enabled: Boolean(id && token && caseRes?.case)
  });

  const handleRotateToken = async () => {
    if (!id || !token) return;
    const res = await apiFetch<{ access_token: string; private_case_url: string }>(
      `/cases/${id}/rotate-token`,
      { method: 'POST', caseToken: token }
    );
    setToken(res.access_token);
    if (caseRes?.case) {
      saveCaseLink({
        reportId: caseRes.case.id,
        caseReference: caseRes.case.case_reference,
        itemName: caseRes.case.item_name,
        reportType: caseRes.case.report_type,
        token: res.access_token
      });
    }
    navigate(`/cases/${id}#token=${res.access_token}`, { replace: true });
    await queryClient.invalidateQueries({ queryKey: ['case', id] });
  };

  const handleCopyUrl = async () => {
    if (!id || !token) return;
    await navigator.clipboard.writeText(`${window.location.origin}/cases/${id}#token=${token}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const markNotifRead = async (notifId: string) => {
    if (!id || !token) return;
    await apiFetch(`/cases/${id}/notifications/${notifId}/read`, {
      method: 'PATCH',
      caseToken: token
    });
    await queryClient.invalidateQueries({ queryKey: ['case-notifications', id, token] });
  };

  if (!token) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm">
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            Private Case-Access Token Required
          </div>
          <p className="text-xs text-slate-600">
            This private case portal cannot be opened with a public report ID alone. Open your
            bookmarked link containing <code>#token=...</code> or paste your access token below.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualTokenInput.trim()) setToken(manualTokenInput.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="password"
              aria-label="Private case access token"
              value={manualTokenInput}
              onChange={(e) => setManualTokenInput(e.target.value)}
              placeholder="Paste access token..."
              className="flex-1 px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
            <button
              type="submit"
              className="px-4 min-h-[44px] rounded-md bg-[#0B1324] text-white text-sm font-medium cursor-pointer"
            >
              Unlock
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <div className="max-w-6xl mx-auto p-8 text-sm text-slate-500">Verifying case token...</div>;
  }

  if (error || !caseRes?.case) {
    return (
      <div className="max-w-xl mx-auto p-8">
        <div role="alert" className="p-4 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {error instanceof ApiError
              ? error.message
              : 'Invalid or revoked private case-access token.'}
          </span>
        </div>
      </div>
    );
  }

  const c = caseRes.case;
  const matches = matchesRes?.matches ?? [];
  const notifications = notifRes?.notifications ?? [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Warning banner */}
      <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          <strong>Private Case Portal ({c.case_reference}):</strong> Anyone possessing this URL
          fragment link can manage this case.
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-900 font-medium cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Link' : 'Copy Link'}
          </button>
          <button
            type="button"
            onClick={handleRotateToken}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 text-amber-900 font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Rotate Token
          </button>
        </div>
      </div>

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {c.images?.[0] && (
            <img
              src={resolveImageUrl(c.images[0].url)}
              alt={c.item_name}
              className="w-16 h-16 rounded-md object-cover border border-slate-200"
            />
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                {c.report_type}
              </span>
              <span className="font-mono text-xs text-slate-500">{c.case_reference}</span>
              <StatusBadge status={c.status} />
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">{c.item_name}</h1>
            <p className="text-xs text-slate-600 mt-0.5">{c.location_label}</p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Ranked Matches */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-semibold text-slate-900 text-sm">
              Ranked Potential Matches ({matches.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {matches.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No compatible opposite-type reports found yet. Matching runs automatically when new items are reported.
              </div>
            ) : (
              matches.map((m) => (
                <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm text-slate-900">
                        {m.lost_report?.item_name} ↔ {m.found_report?.item_name}
                      </span>
                      <ConfidenceBadge label={m.confidence_label} />
                      <StatusBadge status={m.recovery?.status ?? m.claim?.status ?? m.status} />
                    </div>
                    <p className="text-xs text-slate-600">
                      Compatibility: <strong>{m.match_score}/100</strong> • {m.explanation[0]}
                    </p>
                  </div>
                  <Link
                    to={`/matches/${m.id}?case=${id}`}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-md bg-[#0B1324] hover:bg-slate-800 text-white text-xs font-medium shrink-0"
                  >
                    Compare &amp; Verify <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Notifications + Agent Timeline */}
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-600" aria-hidden="true" />
                Case Notifications ({notifRes?.unread_count ?? 0} unread)
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No notifications yet.</div>
              ) : (
                notifications.map((n) => (
                  <div key={n.id} className={`p-3.5 space-y-1 ${!n.read_at ? 'bg-cyan-50/40' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                      {!n.read_at && (
                        <button
                          type="button"
                          onClick={() => markNotifRead(n.id)}
                          className="text-[11px] text-cyan-700 hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-600" aria-hidden="true" />
              <h2 className="font-semibold text-slate-900 text-sm">Agent Execution Timeline</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {c.agent_runs.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No agent runs recorded yet.</div>
              ) : (
                c.agent_runs.map((run) => (
                  <div key={run.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-mono font-semibold text-slate-800">{run.agent_name}</div>
                      <div className="text-[11px] text-slate-500">{run.trigger_event}</div>
                    </div>
                    <StatusBadge status={run.status} />
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
