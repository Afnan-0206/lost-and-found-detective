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

## Deploying to Cloudflare Pages

This repository is pre-configured for **Cloudflare Pages** via [wrangler.toml](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/wrangler.toml), [frontend/public/_redirects](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/frontend/public/_redirects), and the `/api/*` proxy function [functions/api/[[path]].ts](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/functions/api/%5B%5Bpath%5D%5D.ts):

1. **Frontend (Cloudflare Pages):**
   - Connect your GitHub repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
   - **Build command:** `npm install --prefix frontend && npm run build --prefix frontend`
   - **Build output directory:** `frontend/dist`
   - **Environment Variables:**
     - `VITE_API_URL=/api/v1`
     - `BACKEND_API_URL=https://<your-backend-host>` (origin of your deployed Node 24 backend, without `/api/v1`)
     - `VITE_GOOGLE_MAPS_API_KEY` (optional, HTTP-referrer restricted browser key)
2. **Backend (Node 24 + SQLite):**
   - Standard Cloudflare Workers isolates do not support `node:sqlite` or local disk storage, so deploy the Express backend using [backend/Dockerfile](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/backend/Dockerfile) on **Cloudflare Containers** (or any Node 24 container host such as Render, Railway, or Fly.io).
   - Set `APP_BASE_URL=https://<your-site>.pages.dev`, `CORS_ORIGIN=https://<your-site>.pages.dev`, and optional `GEMINI_API_KEY` / `GOOGLE_MAPS_API_KEY` on the backend host.

---

## Documentation

- [ARCHITECTURE.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/ARCHITECTURE.md)
- [SECURITY.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/SECURITY.md)
- [ACCESSIBILITY.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/ACCESSIBILITY.md)
- [GOOGLE_SERVICES.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/GOOGLE_SERVICES.md)
- [TESTING.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/TESTING.md)
- [EVALUATION_SCORECARD.md](file:///c:/Users/hp/Desktop/Projects/The%20Lost%20%26%20Found%20Detective/EVALUATION_SCORECARD.md)
