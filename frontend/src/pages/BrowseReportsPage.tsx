import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Package, Search } from 'lucide-react';
import { apiFetch, resolveImageUrl } from '../lib/api';
import { StatusBadge } from '../components/StatusBadge';

interface PublicReport {
  id: string;
  case_reference: string;
  report_type: 'lost' | 'found';
  item_name: string;
  category: string;
  public_description: string;
  location_label: string;
  event_timestamp: string;
  status: string;
  is_demo: number;
  images: { id: string; url: string }[];
}

export function BrowseReportsPage() {
  const [type, setType] = useState<'all' | 'lost' | 'found'>('all');
  const [category, setCategory] = useState('all');
  const [q, setQ] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['public-reports', type, category, q],
    queryFn: () => {
      const params = new URLSearchParams();
      if (type !== 'all') params.set('type', type);
      if (category !== 'all') params.set('category', category);
      if (q.trim()) params.set('q', q.trim());
      return apiFetch<{ reports: PublicReport[]; total: number }>(`/reports?${params.toString()}`);
    }
  });

  const reports = data?.reports ?? [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Browse Public Item Listings</h1>
          <p className="text-sm text-slate-600 mt-1">
            Safe public summaries only. Private ownership clues and exact coordinates are never shown here.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/report/lost"
            className="inline-flex items-center px-4 min-h-[44px] rounded-md bg-[#0B1324] text-white text-xs font-medium hover:bg-slate-800"
          >
            Report Lost
          </Link>
          <Link
            to="/report/found"
            className="inline-flex items-center px-4 min-h-[44px] rounded-md bg-white border border-slate-300 text-slate-800 text-xs font-medium hover:bg-slate-50"
          >
            Report Found
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="search-q" className="block text-xs font-medium text-slate-700 mb-1">
            Search items
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              id="search-q"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Wallet, headphones, library..."
              className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="filter-type" className="block text-xs font-medium text-slate-700 mb-1">
            Report Type
          </label>
          <select
            id="filter-type"
            value={type}
            onChange={(e) => setType(e.target.value as 'all' | 'lost' | 'found')}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
          >
            <option value="all">All Reports</option>
            <option value="lost">Lost Items</option>
            <option value="found">Found Items</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-cat" className="block text-xs font-medium text-slate-700 mb-1">
            Category
          </label>
          <select
            id="filter-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
          >
            <option value="all">All Categories</option>
            <option value="wallet_bag">Wallet / Bag</option>
            <option value="electronics">Electronics</option>
            <option value="keys_id">Keys / ID</option>
            <option value="clothing">Clothing</option>
            <option value="jewelry_watch">Jewelry / Watch</option>
            <option value="documents">Documents</option>
            <option value="eyewear">Eyewear</option>
            <option value="accessories">Accessories</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      {isLoading && <div className="text-sm text-slate-500">Loading public listings...</div>}
      {error && (
        <div role="alert" className="p-4 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          Failed to load public listings.
        </div>
      )}

      {!isLoading && reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-600">
          No matching public listings found. Try adjusting your search or report a new item.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {reports.map((r) => (
            <article
              key={r.id}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col"
            >
              {r.images?.[0] ? (
                <img
                  src={resolveImageUrl(r.images[0].url)}
                  alt={`${r.report_type} ${r.item_name}`}
                  loading="lazy"
                  className="w-full h-44 object-cover bg-slate-100 border-b border-slate-200"
                />
              ) : (
                <div className="w-full h-44 bg-slate-100 border-b border-slate-200 flex items-center justify-center text-slate-400">
                  <Package className="w-8 h-8" aria-hidden="true" />
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded ${
                        r.report_type === 'lost'
                          ? 'bg-slate-900 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {r.report_type}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{r.case_reference}</span>
                  </div>
                  <h2 className="font-semibold text-slate-900 text-base">{r.item_name}</h2>
                  <p className="text-xs text-slate-600 line-clamp-2">{r.public_description}</p>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" aria-hidden="true" />
                    {r.location_label}
                  </span>
                  <StatusBadge status={r.status} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
