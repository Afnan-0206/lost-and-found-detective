const CONFIDENCE_MAP: Record<string, { label: string; classes: string }> = {
  high_compatibility: {
    label: 'High Compatibility',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  strong_potential_match: {
    label: 'Strong Potential Match',
    classes: 'bg-cyan-50 text-cyan-700 border-cyan-200'
  },
  possible_match: {
    label: 'Possible Match',
    classes: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  low_priority: {
    label: 'Low Priority',
    classes: 'bg-slate-100 text-slate-600 border-slate-200'
  }
};

export function ConfidenceBadge({ label }: { label: string }) {
  const cfg = CONFIDENCE_MAP[label] ?? {
    label: label.replace(/_/g, ' '),
    classes: 'bg-slate-100 text-slate-700 border-slate-200'
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium border ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const formatted = status.replace(/_/g, ' ');
  let classes = 'bg-slate-100 text-slate-700 border-slate-200';
  if (['active', 'verification_passed', 'approved', 'item_recovered', 'recovered'].includes(status)) {
    classes = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (['requires_review', 'human_review', 'handover_coordination', 'claim_requested', 'verification_pending'].includes(status)) {
    classes = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (['verification_failed', 'rejected', 'disputed', 'flagged'].includes(status)) {
    classes = 'bg-rose-50 text-rose-700 border-rose-200';
  } else if (['matched', 'verified'].includes(status)) {
    classes = 'bg-cyan-50 text-cyan-700 border-cyan-200';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border capitalize ${classes}`}>
      {formatted}
    </span>
  );
}
