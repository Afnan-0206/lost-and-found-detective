# Lost & Found Detective

**Find it. Verify it. Bring it home.**

Lost & Found Detective is an AI-powered Lost & Found recovery platform with **zero login or registration walls**. Users immediately report lost or found items, receive a cryptographically secure 256-bit private case-access link (`#token=...`), discover ranked multi-signal matches, complete privacy-preserving ownership verification, and coordinate safe public handovers through a controlled four-agent workflow.

---

## Problem & Solution

- **Problem:** Traditional lost-and-found boards force people to browse fragmented lists, expose private identifying details publicly, or risk fraudulent claims.
- **Solution:**
  1. **Zero-Login Anonymous Case Links:** Every report issues a 256-bit random capability token in the URL fragment (`#token=...`), with only its SHA-256 hash stored in SQLite.
  2. **Gemini Multimodal Vision (`@google/genai`):** Extracts structured visual attributes (`gemini-2.5-flash`) with Zod schema validation, performs top-K pairwise visual comparison, and falls back deterministically when unconfigured.
  3. **Hybrid Matching Engine:** Filters compatible categories first, evaluates Visual (30%), Description (25%), Location (20%), Time (15%), and Category (10%) signals, and renormalizes weights over available evidence.
  4. **Ownership Verification & Safe Handover:** Private clues are hashed server-side and never exposed via APIs; verified claims unlock safe public reception/security desk handover coordination.

---

## Quick Start

### 1. Environment Setup
```bash
cp .env.example .env
```
Configure `GEMINI_API_KEY` (backend-only) and optional `GOOGLE_MAPS_API_KEY` / `VITE_GOOGLE_MAPS_API_KEY`. The application runs cleanly with deterministic fallbacks if keys are omitted.

### 2. Installation
```bash
npm run install:all
```

### 3. Development
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api/v1`

### 4. Quality & Test Commands
```bash
npm run typecheck
npm run lint
npm run build
npm run test
npm run test:coverage
npm run test:e2e
```

---

## Live Demo Mode

Open `http://localhost:5173/demo` (or click **Try Live Demo** on the landing page) to access pre-seeded `[DEMO]` lost and found cases with ready-made private `#token=...` links, false-positive ranking examples, and a **Reset Demo Data** button (`POST /api/v1/demo/reset`, disabled in production).

---

## Deploying to Vercel

This repository is pre-configured for Vercel via [vercel.json](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/vercel.json) and the serverless entrypoint [api/index.ts](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/api/index.ts):

1. Import the repository into Vercel (or run `npx vercel`).
2. Ensure **Node.js Version** is set to **24.x** in Vercel Project Settings (matching `"engines": { "node": "24.x" }` in `package.json`).
3. Configure Environment Variables in Vercel:
   - `GEMINI_API_KEY` (optional, backend-only; deterministic fallback runs if omitted)
   - `GEMINI_MODEL=gemini-2.5-flash`
   - `GOOGLE_MAPS_API_KEY` (optional, server-side geocoding)
   - `VITE_GOOGLE_MAPS_API_KEY` (optional, HTTP-referrer restricted browser key)
   - `VITE_API_URL=/api/v1`
4. **Note on Serverless Persistence:** On Vercel (`VERCEL=1`), SQLite and uploaded images default to `/tmp/detective.db` and `/tmp/uploads` (ephemeral per serverless instance, automatically seeded with `[DEMO]` data on cold start). For durable multi-instance production persistence, point `DATABASE_PATH` / `StorageProvider` to a managed database and object storage.

---

## Documentation

- [ARCHITECTURE.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/ARCHITECTURE.md)
- [SECURITY.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/SECURITY.md)
- [ACCESSIBILITY.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/ACCESSIBILITY.md)
- [GOOGLE_SERVICES.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/GOOGLE_SERVICES.md)
- [TESTING.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/TESTING.md)
- [EVALUATION_SCORECARD.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/EVALUATION_SCORECARD.md)
