import React, { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { saveCaseLink } from '../lib/caseStorage';

const LocationPicker = lazy(() =>
  import('../components/LocationPicker').then((m) => ({ default: m.LocationPicker }))
);

const CATEGORIES = [
  { value: 'wallet_bag', label: 'Wallet / Bag' },
  { value: 'electronics', label: 'Electronics' },
  { value: 'keys_id', label: 'Keys / ID Card' },
  { value: 'clothing', label: 'Clothing' },
  { value: 'jewelry_watch', label: 'Jewelry / Watch' },
  { value: 'documents', label: 'Documents' },
  { value: 'eyewear', label: 'Eyewear' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'other', label: 'Other' }
];

const CUSTODY_OPTIONS = [
  { value: 'safely_stored', label: 'Safely stored with me' },
  { value: 'reception_desk', label: 'Handed to reception desk' },
  { value: 'security_office', label: 'Left with security office' },
  { value: 'awaiting_collection', label: 'Awaiting collection at lost & found counter' }
];

interface PrivateEvidenceDraft {
  evidence_type: string;
  question_prompt: string;
  expected_answer: string;
}

export function ReportItemPage({ mode }: { mode: 'lost' | 'found' }) {
  const [step, setStep] = useState<'form' | 'review' | 'issued'>('form');
  const [draftReportId, setDraftReportId] = useState<string | null>(null);
  const [caseToken, setCaseToken] = useState<string | null>(null);
  const [caseReference, setCaseReference] = useState<string>('');
  const [privateCaseUrl, setPrivateCaseUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('wallet_bag');
  const [description, setDescription] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [latitude, setLatitude] = useState<number | null>(37.775);
  const [longitude, setLongitude] = useState<number | null>(-122.419);
  const [eventTimestamp, setEventTimestamp] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [custodyStatus, setCustodyStatus] = useState('safely_stored');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [itemType, setItemType] = useState('');
  const [primaryColour, setPrimaryColour] = useState('');
  const [secondaryColour, setSecondaryColour] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [visibleFeatures, setVisibleFeatures] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [aiWarning, setAiWarning] = useState<string | null>(null);
  const [aiProviderUsed, setAiProviderUsed] = useState<string | null>(null);

  const [evidenceList, setEvidenceList] = useState<PrivateEvidenceDraft[]>([
    {
      evidence_type: 'hidden_mark',
      question_prompt: 'What distinctive mark, sticker, or item is hidden inside or on the back?',
      expected_answer: ''
    }
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a valid JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Image must be smaller than 8MB.');
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setLiveStatus(`Image ${file.name} selected for upload.`);
  };

  const clearImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
  };

  const addEvidenceRow = () => {
    if (evidenceList.length >= 5) return;
    setEvidenceList([
      ...evidenceList,
      { evidence_type: 'unique_detail', question_prompt: '', expected_answer: '' }
    ]);
  };

  const updateEvidenceRow = (idx: number, field: keyof PrivateEvidenceDraft, value: string) => {
    setEvidenceList(evidenceList.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const removeEvidenceRow = (idx: number) => {
    setEvidenceList(evidenceList.filter((_, i) => i !== idx));
  };

  const handleInitialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'lost' && !selectedFile) {
      setError('Please upload at least one photograph of the lost item for visual analysis.');
      return;
    }

    const validEvidence = evidenceList.filter(
      (ev) => ev.question_prompt.trim().length >= 4 && ev.expected_answer.trim().length >= 1
    );

    setSubmitting(true);
    setLiveStatus('Creating draft report and analyzing uploaded photograph...');
    try {
      const createRes = await apiFetch<{
        report: { id: string; case_reference: string; item_name: string };
        case_access: {
          report_id: string;
          case_reference: string;
          access_token: string;
          private_case_url: string;
        };
      }>(`/reports/${mode}`, {
        method: 'POST',
        body: JSON.stringify({
          item_name: itemName,
          category,
          public_description: description,
          location_label: locationLabel,
          approximate_latitude: latitude,
          approximate_longitude: longitude,
          event_timestamp: new Date(eventTimestamp).toISOString(),
          custody_status: mode === 'found' ? custodyStatus : null,
          status: 'draft',
          attributes: {
            item_type: itemType || null,
            primary_colour: primaryColour || null,
            secondary_colour: secondaryColour || null,
            brand: brand || null,
            model: model || null,
            visible_features: visibleFeatures
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            distinctive_features: distinctiveFeatures
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          },
          private_evidence: validEvidence
        })
      });

      const reportId = createRes.case_access.report_id;
      const token = createRes.case_access.access_token;
      setDraftReportId(reportId);
      setCaseToken(token);
      setCaseReference(createRes.case_access.case_reference);
      setPrivateCaseUrl(createRes.case_access.private_case_url);

      saveCaseLink({
        reportId,
        caseReference: createRes.case_access.case_reference,
        itemName: createRes.report.item_name,
        reportType: mode,
        token
      });

      if (selectedFile) {
        const formData = new FormData();
        formData.append('image', selectedFile);
        const imgRes = await apiFetch<{
          analysis: {
            itemCategory: string;
            itemType: string | null;
            primaryColor: string | null;
            secondaryColor: string | null;
            brand: string | null;
            model?: string | null;
            visibleCharacteristics: string[];
            distinctiveVisibleFeatures: string[];
            provider?: string;
            warning?: string | null;
          };
        }>(`/reports/${reportId}/images`, {
          method: 'POST',
          caseToken: token,
          body: formData
        });

        const a = imgRes.analysis;
        if (!itemType && a.itemType) setItemType(a.itemType);
        if (!primaryColour && a.primaryColor) setPrimaryColour(a.primaryColor);
        if (!secondaryColour && a.secondaryColor) setSecondaryColour(a.secondaryColor);
        if (!brand && a.brand && a.brand !== 'unknown') setBrand(a.brand);
        if (!model && a.model) setModel(a.model);
        if (!visibleFeatures && a.visibleCharacteristics?.length) {
          setVisibleFeatures(a.visibleCharacteristics.join(', '));
        }
        if (!distinctiveFeatures && a.distinctiveVisibleFeatures?.length) {
          setDistinctiveFeatures(a.distinctiveVisibleFeatures.join(', '));
        }
        setAiProviderUsed(a.provider ?? null);
        setAiWarning(a.warning ?? null);
      }

      setStep('review');
      setLiveStatus('Image analysis complete. Please review extracted attributes.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async () => {
    if (!draftReportId || !caseToken) return;
    setError(null);
    setSubmitting(true);
    setLiveStatus('Activating report and running matching agents...');

    try {
      await apiFetch(`/cases/${draftReportId}`, {
        method: 'PATCH',
        caseToken,
        body: JSON.stringify({
          status: 'active',
          attributes: {
            item_type: itemType || null,
            primary_colour: primaryColour || null,
            secondary_colour: secondaryColour || null,
            brand: brand || null,
            model: model || null,
            visible_features: visibleFeatures
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            distinctive_features: distinctiveFeatures
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          }
        })
      });

      setStep('issued');
      setLiveStatus('Report published and private case-access link issued.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to activate report');
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async () => {
    if (!privateCaseUrl) return;
    await navigator.clipboard.writeText(privateCaseUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="sr-only" aria-live="polite">
        {liveStatus}
      </div>

      <div>
        <span
          className={`inline-block text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded mb-2 ${
            mode === 'lost' ? 'bg-slate-900 text-white' : 'bg-amber-100 text-amber-900'
          }`}
        >
          {mode === 'lost' ? 'Lost Item Report' : 'Found Item Report'}
        </span>
        <h1 className="text-2xl font-bold text-slate-900">
          {mode === 'lost' ? 'Report a Missing Belonging' : 'Report a Recovered Item'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          No account required. You will receive a private 256-bit case-access link to manage matches and recovery.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {step === 'form' && (
        <form onSubmit={handleInitialSubmit} className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="font-semibold text-slate-900 text-base">1. Basic Information</h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="item-name" className="block text-sm font-medium text-slate-700 mb-1">
                  Item Name *
                </label>
                <input
                  id="item-name"
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g., Black Leather Wallet"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>

              <div>
                <label htmlFor="item-category" className="block text-sm font-medium text-slate-700 mb-1">
                  Category *
                </label>
                <select
                  id="item-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="public-desc" className="block text-sm font-medium text-slate-700 mb-1">
                Public Description *
              </label>
              <textarea
                id="public-desc"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                aria-describedby="public-desc-help"
                placeholder="Describe general appearance without revealing secret verification details..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
              <p id="public-desc-help" className="text-xs text-slate-500 mt-1">
                Do not put private verification answers here; this summary is visible in public listings.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="location-label" className="block text-sm font-medium text-slate-700 mb-1">
                  {mode === 'lost' ? 'Last Seen Location *' : 'Discovery Location *'}
                </label>
                <input
                  id="location-label"
                  type="text"
                  required
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder="e.g., College Cafeteria / Central Library"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>

              <div>
                <label htmlFor="event-time" className="block text-sm font-medium text-slate-700 mb-1">
                  Approximate Date &amp; Time *
                </label>
                <input
                  id="event-time"
                  type="datetime-local"
                  required
                  value={eventTimestamp}
                  onChange={(e) => setEventTimestamp(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
            </div>

            {mode === 'found' && (
              <div>
                <label htmlFor="custody-status" className="block text-sm font-medium text-slate-700 mb-1">
                  Current Storage / Custody Status *
                </label>
                <select
                  id="custody-status"
                  value={custodyStatus}
                  onChange={(e) => setCustodyStatus(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  {CUSTODY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Suspense fallback={<div className="text-xs text-slate-500">Loading location selector...</div>}>
              <LocationPicker
                latitude={latitude}
                longitude={longitude}
                locationLabel={locationLabel}
                onLocationChange={(lat, lng, label) => {
                  setLatitude(lat);
                  setLongitude(lng);
                  if (label && !locationLabel) setLocationLabel(label);
                }}
              />
            </Suspense>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h2 className="font-semibold text-slate-900 text-base">
              2. Item Photograph {mode === 'lost' ? '*' : '(Recommended)'}
            </h2>
            <p className="text-xs text-slate-500">
              JPEG, PNG, or WebP up to 8 MB. EXIF/GPS metadata is stripped automatically upon upload.
            </p>
            {previewUrl ? (
              <div className="flex items-start gap-4">
                <img
                  src={previewUrl}
                  alt="Selected item preview"
                  className="w-40 h-32 object-cover rounded-md border border-slate-200"
                />
                <div className="space-y-2">
                  <div className="text-sm font-medium text-slate-800">{selectedFile?.name}</div>
                  <div className="text-xs text-slate-500">
                    {selectedFile ? `${(selectedFile.size / 1024).toFixed(1)} KB` : ''}
                  </div>
                  <button
                    type="button"
                    onClick={clearImage}
                    className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline min-h-[44px] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove / Replace
                  </button>
                </div>
              </div>
            ) : (
              <label className="border-2 border-dashed border-slate-300 hover:border-cyan-500 rounded-lg p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
                <Upload className="w-6 h-6 text-slate-400" aria-hidden="true" />
                <span className="text-sm font-medium text-slate-700">
                  Choose JPEG, PNG, or WebP image (max 8MB)
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-amber-600" aria-hidden="true" />
                  3. Private Ownership Verification Clue
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Never shown publicly. Used to verify the true owner before any handover.
                </p>
              </div>
              <button
                type="button"
                onClick={addEvidenceRow}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-700 hover:text-cyan-800 min-h-[44px] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Question
              </button>
            </div>

            <div className="space-y-3">
              {evidenceList.map((ev, idx) => (
                <div key={idx} className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label={`Evidence type ${idx + 1}`}
                      value={ev.evidence_type}
                      onChange={(e) => updateEvidenceRow(idx, 'evidence_type', e.target.value)}
                      className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                    >
                      <option value="hidden_mark">Hidden Scratch / Mark</option>
                      <option value="hidden_initials">Inner Inscription / Initials</option>
                      <option value="inner_item">Contents / Card Inside</option>
                      <option value="accessory">Attached Accessory / Keychain</option>
                      <option value="serial_detail">Partial Serial / Label</option>
                    </select>
                    {evidenceList.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeEvidenceRow(idx)}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    aria-label={`Verification question ${idx + 1}`}
                    value={ev.question_prompt}
                    onChange={(e) => updateEvidenceRow(idx, 'question_prompt', e.target.value)}
                    placeholder="Question for claimant (e.g., What initials are embossed inside?)"
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
                  />
                  <input
                    type="text"
                    aria-label={`Private expected answer ${idx + 1}`}
                    value={ev.expected_answer}
                    onChange={(e) => updateEvidenceRow(idx, 'expected_answer', e.target.value)}
                    placeholder="Private expected answer (hashed & never exposed)"
                    className="w-full px-3 py-2 border border-slate-300 rounded text-xs bg-white"
                  />
                </div>
              ))}
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 bg-[#0B1324] hover:bg-slate-800 disabled:opacity-60 text-white font-medium px-6 min-h-[44px] rounded-md text-sm cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Analysing Image &amp; Creating Case...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                  Analyse &amp; Review Attributes
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {step === 'review' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-cyan-600" aria-hidden="true" />
              Review Extracted Visual Characteristics
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Confirm or refine these attributes before publishing for matching.
              {aiProviderUsed && <span className="ml-1 font-mono text-slate-500">({aiProviderUsed})</span>}
            </p>
          </div>

          {aiWarning && (
            <div role="status" className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              {aiWarning}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="attr-type" className="block text-xs font-medium text-slate-700 mb-1">
                Item Type
              </label>
              <input
                id="attr-type"
                type="text"
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div>
              <label htmlFor="attr-pcolor" className="block text-xs font-medium text-slate-700 mb-1">
                Primary Colour
              </label>
              <input
                id="attr-pcolor"
                type="text"
                value={primaryColour}
                onChange={(e) => setPrimaryColour(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div>
              <label htmlFor="attr-scolor" className="block text-xs font-medium text-slate-700 mb-1">
                Secondary Colour
              </label>
              <input
                id="attr-scolor"
                type="text"
                value={secondaryColour}
                onChange={(e) => setSecondaryColour(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div>
              <label htmlFor="attr-brand" className="block text-xs font-medium text-slate-700 mb-1">
                Brand
              </label>
              <input
                id="attr-brand"
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="attr-vis" className="block text-xs font-medium text-slate-700 mb-1">
              Visible Features (comma-separated)
            </label>
            <input
              id="attr-vis"
              type="text"
              value={visibleFeatures}
              onChange={(e) => setVisibleFeatures(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>

          <div>
            <label htmlFor="attr-dist" className="block text-xs font-medium text-slate-700 mb-1">
              Distinctive Features (comma-separated)
            </label>
            <input
              id="attr-dist"
              type="text"
              value={distinctiveFeatures}
              onChange={(e) => setDistinctiveFeatures(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleActivate}
              disabled={submitting}
              className="inline-flex items-center gap-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white font-medium px-6 min-h-[44px] rounded-md text-sm cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Running Matching Agents...
                </>
              ) : (
                'Confirm & Publish Report'
              )}
            </button>
          </div>
        </section>
      )}

      {step === 'issued' && draftReportId && caseToken && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Report Published — Save Your Private Case-Access Link
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Case Reference: <strong className="font-mono">{caseReference}</strong>
              </p>
            </div>
          </div>

          <div role="alert" className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-xs">
            <strong>Security Warning:</strong> Anyone possessing this private case-access link can view
            your private case details, matches, and verification workflow. Bookmark or copy it safely.
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              aria-label="Private case access URL"
              value={privateCaseUrl}
              className="flex-1 px-3 py-2 border border-slate-300 rounded-md text-xs font-mono bg-slate-50"
            />
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>

          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to={`/cases/${draftReportId}#token=${caseToken}`}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-md bg-[#0B1324] hover:bg-slate-800 text-white text-sm font-medium"
            >
              Open Private Case Portal
            </Link>
            <Link
              to="/browse"
              className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium"
            >
              Browse Public Items
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
