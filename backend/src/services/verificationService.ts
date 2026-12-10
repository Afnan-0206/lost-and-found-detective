import crypto from 'crypto';
import { getDb } from '../db/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { aiService } from '../ai/aiService.js';
import { tokenize, jaccardSimilarity } from './matchingEngine.js';
import { recordAuditLog } from './auditService.js';

export const MAX_VERIFICATION_ATTEMPTS = 5;

export function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashNormalizedAnswer(normalized: string): string {
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function scoreAnswerMatch(
  submittedRaw: string,
  expectedNormalized: string,
  expectedHash: string
): number {
  const submittedNorm = normalizeAnswer(submittedRaw);
  if (!submittedNorm) return 0;

  if (hashNormalizedAnswer(submittedNorm) === expectedHash) {
    return 1.0;
  }

  if (submittedNorm === expectedNormalized) {
    return 1.0;
  }

  if (
    expectedNormalized.length >= 4 &&
    (submittedNorm.includes(expectedNormalized) || expectedNormalized.includes(submittedNorm))
  ) {
    return 0.9;
  }

  const subTokens = tokenize(submittedNorm);
  const expTokens = tokenize(expectedNormalized);
  return jaccardSimilarity(subTokens, expTokens);
}

export async function initiateClaimForMatch(params: {
  matchId: string;
  requesterReportId: string;
}) {
  const db = getDb();

  const match = db
    .prepare(
      `SELECT m.id, m.lost_report_id, m.found_report_id, m.status
       FROM matches m
       WHERE m.id = ?`
    )
    .get(params.matchId) as
    | {
        id: string;
        lost_report_id: string;
        found_report_id: string;
        status: string;
      }
    | undefined;

  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match record not found');
  }

  // Only the lost-item case token can initiate a claim for this match
  if (params.requesterReportId !== match.lost_report_id) {
    throw new AppError(
      403,
      'INVALID_CLAIMANT',
      'Only the lost-item case holder can initiate an ownership claim on this match'
    );
  }

  const existing = db
    .prepare('SELECT id, status FROM claims WHERE match_id = ?')
    .get(params.matchId) as { id: string; status: string } | undefined;

  if (existing) {
    return getClaimPublicView(existing.id, params.requesterReportId);
  }

  // Gather private verification evidence from the FOUND report first, then LOST report if needed
  let evidenceRows = db
    .prepare(
      `SELECT id, evidence_type, question_prompt, protected_value, normalized_hash
       FROM private_verification_evidence
       WHERE report_id = ?`
    )
    .all(match.found_report_id) as {
    id: string;
    evidence_type: string;
    question_prompt: string;
    protected_value: string;
    normalized_hash: string;
  }[];

  if (evidenceRows.length === 0) {
    evidenceRows = db
      .prepare(
        `SELECT id, evidence_type, question_prompt, protected_value, normalized_hash
         FROM private_verification_evidence
         WHERE report_id = ?`
      )
      .all(match.lost_report_id) as typeof evidenceRows;
  }

  const claimId = crypto.randomUUID();
  const questionsToInsert: {
    id: string;
    question: string;
    questionType: string;
    expectedRef: string;
  }[] = [];

  if (evidenceRows.length > 0) {
    for (const ev of evidenceRows) {
      const phrased = await aiService.generateVerificationQuestion(ev.evidence_type, ev.question_prompt);
      questionsToInsert.push({
        id: crypto.randomUUID(),
        question: phrased,
        questionType: 'text',
        expectedRef: ev.id
      });
    }
  } else {
    questionsToInsert.push({
      id: crypto.randomUUID(),
      question:
        'Describe a unique scratch, mark, sticker, or item inside/attached that is not visible in the public listing.',
      questionType: 'free_text_review',
      expectedRef: 'MANUAL_REVIEW_REQUIRED'
    });
  }

  const recoveryId = crypto.randomUUID();
  const runTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO claims (id, match_id, claimant_report_id, status)
       VALUES (?, ?, ?, 'verification_pending')`
    ).run(claimId, params.matchId, match.lost_report_id);

    const qStmt = db.prepare(
      `INSERT INTO verification_questions (id, claim_id, question, question_type, expected_answer_reference)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const q of questionsToInsert) {
      qStmt.run(q.id, claimId, q.question, q.questionType, q.expectedRef);
    }

    db.prepare("UPDATE matches SET status = 'claim_requested', updated_at = datetime('now') WHERE id = ?").run(
      params.matchId
    );

    db.prepare(
      `INSERT INTO recovery_cases (id, match_id, claim_id, status)
       VALUES (?, ?, ?, 'claim_requested')
       ON CONFLICT(match_id) DO UPDATE SET
         claim_id = excluded.claim_id,
         status = 'claim_requested',
         updated_at = datetime('now')`
    ).run(recoveryId, params.matchId, claimId);

    const recRow = db
      .prepare('SELECT id FROM recovery_cases WHERE match_id = ?')
      .get(params.matchId) as { id: string };

    db.prepare(
      `INSERT INTO recovery_events (id, recovery_case_id, actor_role, event_type, notes)
       VALUES (?, ?, 'owner', 'claim_initiated', 'Ownership verification requested by lost-item reporter.')`
    ).run(crypto.randomUUID(), recRow.id);
  });

  runTx();

  recordAuditLog({
    actorType: 'case_token',
    actorReference: params.requesterReportId,
    action: 'CLAIM_INITIATED',
    entityType: 'claim',
    entityId: claimId,
    metadata: { matchId: params.matchId, questionCount: questionsToInsert.length }
  });

  return getClaimPublicView(claimId, params.requesterReportId);
}

export function getClaimPublicView(claimId: string, requesterReportId: string) {
  const db = getDb();
  const claim = db
    .prepare(
      `SELECT c.id, c.match_id, c.claimant_report_id, c.status, c.verification_result,
              c.attempts_count, c.last_attempt_at, c.review_notes, c.created_at, c.updated_at,
              m.lost_report_id, m.found_report_id, m.overall_score,
              lr.item_name AS lost_item_name, lr.case_reference AS lost_case_reference,
              fr.item_name AS found_item_name, fr.case_reference AS found_case_reference
       FROM claims c
       JOIN matches m ON m.id = c.match_id
       JOIN reports lr ON lr.id = m.lost_report_id
       JOIN reports fr ON fr.id = m.found_report_id
       WHERE c.id = ?`
    )
    .get(claimId) as Record<string, unknown> | undefined;

  if (!claim) {
    throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
  }

  const isParty =
    requesterReportId === claim.lost_report_id || requesterReportId === claim.found_report_id;

  if (!isParty) {
    throw new AppError(403, 'FORBIDDEN', 'Your case token does not authorize access to this claim');
  }

  const questions = db
    .prepare(
      `SELECT id, claim_id, question, question_type, created_at
       FROM verification_questions
       WHERE claim_id = ?
       ORDER BY created_at ASC`
    )
    .all(claimId);

  const attempts = db
    .prepare(
      `SELECT id, result, score, attempted_at
       FROM verification_attempts
       WHERE claim_id = ?
       ORDER BY attempted_at DESC`
    )
    .all(claimId);

  return {
    ...claim,
    questions,
    attempts,
    max_attempts: MAX_VERIFICATION_ATTEMPTS
  };
}

export function evaluateVerificationAnswers(params: {
  claimId: string;
  requesterReportId: string;
  answers: { question_id: string; answer: string }[];
}) {
  const db = getDb();
  const claim = db
    .prepare(
      `SELECT c.id, c.match_id, c.claimant_report_id, c.status, c.attempts_count,
              m.lost_report_id, m.found_report_id
       FROM claims c
       JOIN matches m ON m.id = c.match_id
       WHERE c.id = ?`
    )
    .get(params.claimId) as
    | {
        id: string;
        match_id: string;
        claimant_report_id: string;
        status: string;
        attempts_count: number;
        lost_report_id: string;
        found_report_id: string;
      }
    | undefined;

  if (!claim) {
    throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
  }

  if (claim.claimant_report_id !== params.requesterReportId) {
    throw new AppError(403, 'FORBIDDEN', 'Only the claimant case holder can submit verification answers');
  }

  if (claim.status === 'verification_passed' || claim.status === 'approved') {
    throw new AppError(400, 'ALREADY_VERIFIED', 'This claim has already passed verification');
  }

  if (claim.attempts_count >= MAX_VERIFICATION_ATTEMPTS) {
    throw new AppError(
      429,
      'MAX_ATTEMPTS_EXCEEDED',
      'Maximum verification attempts exceeded. This claim has been escalated for manual review.'
    );
  }

  const questions = db
    .prepare(
      `SELECT id, question, question_type, expected_answer_reference
       FROM verification_questions WHERE claim_id = ?`
    )
    .all(params.claimId) as {
    id: string;
    question: string;
    question_type: string;
    expected_answer_reference: string;
  }[];

  if (questions.length === 0) {
    throw new AppError(400, 'NO_QUESTIONS', 'No verification questions found for this claim');
  }

  const answerMap = new Map(params.answers.map((a) => [a.question_id, a.answer]));
  let totalScore = 0;
  let scoredCount = 0;
  let requiresManualReview = false;

  for (const q of questions) {
    const submitted = answerMap.get(q.id) ?? '';
    if (q.expected_answer_reference === 'MANUAL_REVIEW_REQUIRED') {
      requiresManualReview = true;
      continue;
    }

    const ev = db
      .prepare('SELECT protected_value, normalized_hash FROM private_verification_evidence WHERE id = ?')
      .get(q.expected_answer_reference) as { protected_value: string; normalized_hash: string } | undefined;

    if (!ev) {
      requiresManualReview = true;
      continue;
    }

    const normalizedExpected = normalizeAnswer(ev.protected_value);
    const s = scoreAnswerMatch(submitted, normalizedExpected, ev.normalized_hash);
    totalScore += s;
    scoredCount += 1;
  }

  const avgScore = scoredCount > 0 ? totalScore / scoredCount : 0;
  const nextAttempts = claim.attempts_count + 1;

  let nextStatus: 'verification_passed' | 'requires_review' | 'verification_failed';
  let resultSummary: string;

  if (requiresManualReview) {
    nextStatus = 'requires_review';
    resultSummary = 'Submitted details require human verification review.';
  } else if (avgScore >= 0.85) {
    nextStatus = 'verification_passed';
    resultSummary = 'Ownership evidence verified successfully.';
  } else if (avgScore >= 0.45 || nextAttempts >= MAX_VERIFICATION_ATTEMPTS) {
    nextStatus = 'requires_review';
    resultSummary =
      nextAttempts >= MAX_VERIFICATION_ATTEMPTS
        ? 'Maximum attempts reached; escalated for manual review.'
        : 'Partial match on ownership evidence; escalated for manual review.';
  } else {
    nextStatus = 'verification_failed';
    resultSummary = 'Submitted details did not match the private verification evidence.';
  }

  const recoveryStatus =
    nextStatus === 'verification_passed'
      ? 'verification_passed'
      : nextStatus === 'requires_review'
        ? 'human_review'
        : 'verification_in_progress';

  const runTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO verification_attempts (id, claim_id, submitted_summary, score, result)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.claimId,
      `Answered ${params.answers.length} question(s)`,
      Math.round(avgScore * 100),
      nextStatus
    );

    db.prepare(
      `UPDATE claims
       SET status = ?, verification_result = ?, attempts_count = ?, last_attempt_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, resultSummary, nextAttempts, params.claimId);

    if (nextStatus === 'verification_passed') {
      db.prepare("UPDATE matches SET status = 'verified', updated_at = datetime('now') WHERE id = ?").run(
        claim.match_id
      );
    }

    db.prepare(
      `UPDATE recovery_cases
       SET status = ?, updated_at = datetime('now')
       WHERE match_id = ?`
    ).run(recoveryStatus, claim.match_id);

    const recRow = db
      .prepare('SELECT id FROM recovery_cases WHERE match_id = ?')
      .get(claim.match_id) as { id: string } | undefined;

    if (recRow) {
      db.prepare(
        `INSERT INTO recovery_events (id, recovery_case_id, actor_role, event_type, notes)
         VALUES (?, ?, 'system', ?, ?)`
      ).run(crypto.randomUUID(), recRow.id, nextStatus, resultSummary);
    }
  });

  runTx();

  recordAuditLog({
    actorType: 'case_token',
    actorReference: params.requesterReportId,
    action: 'VERIFICATION_ATTEMPTED',
    entityType: 'claim',
    entityId: params.claimId,
    metadata: { result: nextStatus, attempt: nextAttempts }
  });

  return {
    claim_id: params.claimId,
    match_id: claim.match_id,
    status: nextStatus,
    verification_result: resultSummary,
    attempts_count: nextAttempts,
    max_attempts: MAX_VERIFICATION_ATTEMPTS,
    lost_report_id: claim.lost_report_id,
    found_report_id: claim.found_report_id
  };
}
