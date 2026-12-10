# Architecture — Lost & Found Detective

## 1. System Overview

Lost & Found Detective is structured as a **modular monolith** with strict separation between the React/Vite frontend, the Express/TypeScript REST API, the SQLite persistence layer, the AI provider abstraction, and the 4-agent orchestration pipeline.

There are **zero user accounts or login walls**. Authorization is capability-based using 256-bit cryptographically random case-access tokens transmitted in URL fragments (`#token=...`) and `Authorization: Bearer <token>` headers.

## 2. Backend Layers (`backend/src/`)

- `config/`: Environment loading and typed configuration (`env.ts`).
- `db/`: SQLite connection wrapper around Node's built-in `node:sqlite` (`database.ts`), idempotent relational schema migrations (`migrations.ts`), and deterministic demo seeder (`seed.ts`).
- `security/`: 256-bit token generation, SHA-256 hashing, constant-time comparison, and token rotation (`caseTokenService.ts`).
- `middleware/`: Capability auth (`caseAuth.ts`), Zod body validation (`validate.ts`), rate limiting (`rateLimiter.ts`), and centralized error handling (`errorHandler.ts`).
- `storage/`: Abstract `StorageProvider` and `LocalStorageProvider` with magic-byte MIME verification and pure-TypeScript JPEG/PNG EXIF metadata stripping (`storageService.ts`).
- `ai/`: `AIProvider` interface (`types.ts`), `@google/genai` implementation (`geminiProvider.ts`), deterministic offline fallback (`fallbackProvider.ts`), and resilient facade (`aiService.ts`).
- `services/`:
  - `matchingEngine.ts`: Candidate filtering, 5-signal deterministic scoring, weight renormalization, and evidence-based explanations.
  - `verificationService.ts`: Answer normalization, SHA-256 hashing, deterministic scoring, attempt limits, and escalation.
  - `recoveryService.ts`: Recovery lifecycle state transitions, event log, and safe public handover suggestions.
  - `notificationService.ts`: Deduplicated case-scoped in-app notifications.
  - `googleMapsService.ts`: Optional server-side Google Geocoding integration.
  - `auditService.ts`: Security and workflow audit trail.
- `agents/`:
  - `intakeAgent.ts`: Image analysis, description normalization, optional embeddings.
  - `matchingAgent.ts`: Candidate retrieval, deterministic scoring, top-K pairwise Gemini visual comparison.
  - `verificationAgent.ts`: Claim initiation and deterministic verification evaluation.
  - `recoveryAgent.ts`: Notification dispatch and safe handover guidance.
  - `orchestrator.ts`: Finite-state pipeline coordinator persisting every step in `agent_runs`.
- `routes/`: Versioned REST endpoints (`/api/v1/reports`, `/cases`, `/matches`, `/claims`, `/recovery`, `/demo`, `/health`).

## 3. Frontend Layers (`frontend/src/`)

- `lib/`: API fetch wrapper (`api.ts`) and browser case-token storage (`caseStorage.ts`).
- `components/`: Accessible `Layout.tsx`, `StatusBadge.tsx`, and lazy-loaded `LocationPicker.tsx` (Google Maps JS API + manual fallback).
- `pages/`: `LandingPage.tsx` (eager), plus lazy-loaded `BrowseReportsPage.tsx`, `ReportItemPage.tsx`, `CasePortalPage.tsx`, `MatchDetailPage.tsx`, `VerificationPage.tsx`, `RecoveryPage.tsx`, and `DemoPage.tsx`.
