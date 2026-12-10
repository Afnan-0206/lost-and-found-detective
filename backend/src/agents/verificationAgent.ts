import {
  evaluateVerificationAnswers,
  initiateClaimForMatch
} from '../services/verificationService.js';

/**
 * Ownership Verification Agent:
 * - Initiates verification requests using private evidence
 * - Evaluates claimant responses deterministically
 * - Escalates uncertain or max-attempt claims to human review
 * Restrictions: Never exposes expected answers, never bypasses attempt limits.
 */
export async function runVerificationInitiate(matchId: string, requesterReportId: string) {
  return initiateClaimForMatch({ matchId, requesterReportId });
}

export function runVerificationEvaluate(
  claimId: string,
  requesterReportId: string,
  answers: { question_id: string; answer: string }[]
) {
  return evaluateVerificationAnswers({ claimId, requesterReportId, answers });
}
