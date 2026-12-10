# Testing Report — Lost & Found Detective

## 1. Test Commands

```bash
npm run typecheck       # Backend & Frontend TypeScript strict check
npm run lint            # ESLint across backend/src and frontend/src
npm run build           # Production TypeScript + Vite bundle build
npm run test            # Vitest backend (unit + integration) and frontend unit tests
npm run test:coverage   # Vitest backend suite with v8 coverage report
npm run test:e2e        # Playwright end-to-end browser lifecycle test
```

## 2. Observed Results

### Typecheck, Lint & Production Build
- `npm run typecheck`: **Passed** (0 errors across `backend/tsconfig.json` and `frontend/tsconfig.json`).
- `npm run lint`: **Passed** (0 errors, 0 warnings across `backend/src` and `frontend/src`).
- `npm run build`: **Passed** (`vite` built 1661 modules into code-split chunks; initial `index.js` is `307.58 kB` / `97.11 kB` gzipped).

### Backend Unit & Integration Tests (`npm run test:coverage`)
- **3 test files, 12/12 tests passed** (`5.64s`):
  - `backend/src/__tests__/matching.test.ts` (4 tests): High-compatibility matching, category mismatch cap (`wallet` vs `laptop` <= 30), distant location/time decay, missing visual/location signal weight renormalization.
  - `backend/src/__tests__/security.test.ts` (3 tests): 256-bit base64url token generation & constant-time hash comparison, verification answer normalization/scoring, JPEG APP1 EXIF segment stripping.
  - `backend/src/__tests__/api.integration.test.ts` (5 tests): No-login lost report creation + `#token=` issuance + PNG signature validation, private case isolation (401/403 without valid token), found report auto-matching + private evidence redaction, ownership verification failure/pass + premature recovery block (403) + handover/recovery completion, and token rotation/revocation.
- **V8 Coverage Highlights:**
  - `All files`: `68.38%` statements, `76.85%` functions.
  - `src/security/caseTokenService.ts`: `100%` statements, `100%` functions.
  - `src/services/matchingEngine.ts`: `93.40%` statements, `100%` functions.
  - `src/services/recoveryService.ts`: `94.21%` statements, `100%` functions.
  - `src/services/verificationService.ts`: `81.41%` statements, `100%` functions.

### Frontend Unit Tests (`Vitest + React Testing Library`)
- **1 test file, 2/2 tests passed** (`8.77s`):
  - `frontend/src/__tests__/App.test.tsx`: Status/Confidence badges and zero-login `LandingPage` render without any sign-in prompt.

### Playwright End-to-End Test (`npm run test:e2e`)
- **1/1 test passed** (`16.9s`, test execution `5.4s`) against live Vite (`:5173`) and Express (`:4000`) servers:
  - Opens `/` with zero login -> navigates to `/demo` -> clicks **Reset Demo Data** -> opens `LFD-DEMO01` private `#token=` link -> inspects side-by-side match comparison -> initiates ownership verification -> submits `A.M.` & `Blue metro pass` -> proceeds to handover coordination -> selects *College Main Reception Desk* -> marks item recovered.

## 3. Untested / Live-Credential Areas

- `googleMapsService.ts` live Geocoding API calls and `LocationPicker.tsx` live Google Maps JS widget rendering were not exercised against live Google Maps servers because `GOOGLE_MAPS_API_KEY` / `VITE_GOOGLE_MAPS_API_KEY` are not configured in this environment; deterministic fallback behaviour is verified.
- Routine backend integration tests disable live Gemini network calls (`NODE_ENV=test`) for deterministic offline speed; `ENABLE_LIVE_AI_IN_TESTS=true` can be set to hit the live Gemini API.
