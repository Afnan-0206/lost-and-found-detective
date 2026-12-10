# Google Services Integration — Lost & Found Detective

## 1. Google Gemini API (`@google/genai`)

- **SDK & Model:** Uses the official `@google/genai` Node.js SDK (`backend/src/ai/geminiProvider.ts`), configurable via `GEMINI_MODEL` (default `gemini-2.5-flash`) and `GEMINI_EMBEDDING_MODEL` (default `gemini-embedding-001`).
- **Backend-Only:** `GEMINI_API_KEY` is read strictly on the backend and is never exposed to the frontend.
- **Use Case A — Image Understanding (`analyseImage`):**
  - Sends uploaded item images with `responseMimeType: 'application/json'` and a strict `responseSchema`.
  - Extracts `itemCategory`, `itemType`, `primaryColor`, `secondaryColor`, `brand`, `visibleCharacteristics`, `distinctiveVisibleFeatures`, `uncertainAttributes`, and `analysisConfidence`.
  - Re-validated server-side with Zod (`ImageAnalysisSchema`). Unknown values remain `null` or empty arrays; brands are never fabricated.
- **Use Case B — Pairwise Visual Comparison (`compareImages`):**
  - Executed by `matchingAgent.ts` only on top-K (`K = 3`) candidates with score ≥ 60 when both reports have images.
  - Identifies `sharedVisibleCharacteristics`, `conflictingVisibleCharacteristics`, `distinctiveSimilarities`, `unclearOrOccludedDetails`, and `needsHumanVerification`.
  - Does **not** override the deterministic matching score or authorize ownership.
- **Reliability & Fallback:**
  - Enforces `AI_TIMEOUT_MS` (default 15,000 ms) and retries transient `429`/`503`/timeout errors once.
  - When `GEMINI_API_KEY` is missing or fails, `FallbackAIProvider` returns `aiAvailable: false` with an honest warning and keeps deterministic matching active.

## 2. Google Maps Platform

- **Frontend (`frontend/src/components/LocationPicker.tsx`):**
  - Uses `VITE_GOOGLE_MAPS_API_KEY` (restricted by HTTP referrer in Google Cloud) to load the Maps JavaScript API (`libraries=places`) lazily.
  - Supports Places Autocomplete and click-to-pin approximate coordinates (rounded to 3 decimal places / ~100m).
- **Backend (`backend/src/services/googleMapsService.ts`):**
  - Uses server-side `GOOGLE_MAPS_API_KEY` to geocode manual location labels via `https://maps.googleapis.com/maps/api/geocode/json` when coordinates are not supplied.
- **Graceful Fallback:**
  - When `VITE_GOOGLE_MAPS_API_KEY` or `GOOGLE_MAPS_API_KEY` is not configured, the UI clearly states that Google Maps is unavailable and provides manual location text + optional approximate coordinate entry without rendering any fake map.

## 3. Recommended Google Cloud Key Setup

1. **Gemini Key (`GEMINI_API_KEY`):** Restrict to Generative Language API; keep server-side only.
2. **Browser Maps Key (`VITE_GOOGLE_MAPS_API_KEY`):** Restrict by HTTP referrer (`http://localhost:5173/*` in dev, your domain in prod) and limit to **Maps JavaScript API** + **Places API**.
3. **Server Maps Key (`GOOGLE_MAPS_API_KEY`):** Restrict by server IP and limit to **Geocoding API**.
4. **Rotation & Monitoring:** Rotate keys quarterly in Google Cloud Console and configure billing budget alerts.
