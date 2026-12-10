# Security Architecture — Lost & Found Detective

## 1. Anonymous Case-Access Mechanism

- **256-bit Entropy:** Each report generates a 32-byte (`crypto.randomBytes(32).toString('base64url')`) capability token.
- **Hash-Only Storage:** Only the SHA-256 hex digest is stored in `case_access_tokens.token_hash`. Raw tokens are never persisted in SQLite or written to application logs.
- **Fragment Delivery:** Private case links place the token in the URL fragment (`/cases/:id#token=...`), preventing leakage in HTTP `Referer` headers or server access logs.
- **Header Transmission:** The frontend reads the fragment and transmits the token exclusively via `Authorization: Bearer <token>`.
- **Constant-Time Verification:** `resolveCaseByToken` validates hashes using `crypto.timingSafeEqual`.
- **Token Rotation:** `POST /api/v1/cases/:id/rotate-token` revokes all active tokens for that case and issues a fresh 256-bit token.
- **No Enumeration:** Public `GET /api/v1/reports` and `GET /api/v1/reports/:id` return only safe public fields; private case routes return `401` or `403` without revealing private data.

## 2. Ownership Verification Security

- Private verification clues are stored in `private_verification_evidence` with a normalized SHA-256 hash (`normalized_hash`).
- Expected answers are **never** returned in any API response (`getClaimPublicView` omits `expected_answer_reference` and `protected_value`).
- Verification attempts are rate-limited (`verificationLimiter`: 15 requests / 15 min) and capped at `MAX_VERIFICATION_ATTEMPTS = 5` per claim before escalating to `requires_review`.
- Matching scores alone cannot authorize handover; `addRecoveryEvent` rejects `handover_coordination` and `item_recovered` with `403 VERIFICATION_REQUIRED` unless the claim passed verification.

## 3. Image & Input Security

- **File Signature Validation:** `LocalStorageProvider` inspects magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`) rather than trusting file extensions.
- **Size Limits:** Multer and `storageService` enforce an 8 MB maximum file size (`MAX_FILE_SIZE_MB=8`).
- **EXIF Stripping:** `stripImageMetadata` removes JPEG `APP1..APP15`/`COM` and PNG `eXIf`/`tEXt`/`zTXt`/`iTXt` metadata segments before saving to disk.
- **Safe Filenames & Path Traversal Prevention:** Uploaded files are saved under server-generated UUID filenames and resolved via `path.basename` + `startsWith(baseDir)` checks.
- **SQL Injection & Headers:** All SQL uses parameterized statements (`node:sqlite` prepared statements), `helmet` sets security headers, and `cors` restricts origins to `CORS_ORIGIN`.

## 4. Secret Protection

- `GEMINI_API_KEY` and `GOOGLE_MAPS_API_KEY` are backend-only environment variables and are never bundled into frontend code.
- Only `VITE_GOOGLE_MAPS_API_KEY` (intended to be HTTP-referrer restricted in Google Cloud) is exposed to the browser when configured.
