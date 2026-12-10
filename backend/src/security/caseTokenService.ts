import crypto from 'crypto';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';

export interface CaseContext {
  tokenId: string;
  reportId: string;
  reportType: 'lost' | 'found';
  caseReference: string;
}

/**
 * Generates a cryptographically secure random token with 256 bits of entropy.
 */
export function generateCaseToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashCaseToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function constantTimeHashEqual(hexA: string, hexB: string): boolean {
  if (hexA.length !== hexB.length) return false;
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function buildPrivateCaseUrl(reportId: string, rawToken: string): string {
  return `${env.appBaseUrl}/cases/${reportId}#token=${rawToken}`;
}

export function issueCaseToken(reportId: string): {
  tokenId: string;
  rawToken: string;
  privateCaseUrl: string;
} {
  const db = getDb();
  const tokenId = crypto.randomUUID();
  const rawToken = generateCaseToken();
  const tokenHash = hashCaseToken(rawToken);

  db.prepare(
    `INSERT INTO case_access_tokens (id, report_id, token_hash)
     VALUES (?, ?, ?)`
  ).run(tokenId, reportId, tokenHash);

  return {
    tokenId,
    rawToken,
    privateCaseUrl: buildPrivateCaseUrl(reportId, rawToken)
  };
}

export function rotateCaseToken(reportId: string): {
  tokenId: string;
  rawToken: string;
  privateCaseUrl: string;
} {
  const db = getDb();
  const tokenId = crypto.randomUUID();
  const rawToken = generateCaseToken();
  const tokenHash = hashCaseToken(rawToken);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE case_access_tokens
       SET revoked_at = datetime('now')
       WHERE report_id = ? AND revoked_at IS NULL`
    ).run(reportId);

    db.prepare(
      `INSERT INTO case_access_tokens (id, report_id, token_hash)
       VALUES (?, ?, ?)`
    ).run(tokenId, reportId, tokenHash);
  });

  tx();

  return {
    tokenId,
    rawToken,
    privateCaseUrl: buildPrivateCaseUrl(reportId, rawToken)
  };
}

export function resolveCaseByToken(rawToken: string): CaseContext | null {
  if (!rawToken || rawToken.length < 20) return null;
  const db = getDb();
  const computedHash = hashCaseToken(rawToken);

  const row = db
    .prepare(
      `SELECT t.id AS token_id, t.report_id, t.token_hash, r.report_type, r.case_reference
       FROM case_access_tokens t
       JOIN reports r ON r.id = t.report_id
       WHERE t.token_hash = ? AND t.revoked_at IS NULL`
    )
    .get(computedHash) as
    | {
        token_id: string;
        report_id: string;
        token_hash: string;
        report_type: 'lost' | 'found';
        case_reference: string;
      }
    | undefined;

  if (!row) return null;
  if (!constantTimeHashEqual(computedHash, row.token_hash)) return null;

  return {
    tokenId: row.token_id,
    reportId: row.report_id,
    reportType: row.report_type,
    caseReference: row.case_reference
  };
}
