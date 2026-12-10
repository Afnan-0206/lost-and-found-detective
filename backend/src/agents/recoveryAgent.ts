import { getDb } from '../db/database.js';
import { createNotification } from '../services/notificationService.js';
import { SAFE_HANDOVER_LOCATIONS } from '../services/recoveryService.js';

/**
 * Notification & Recovery Agent:
 * - Dispatches match and verification notifications to private case portals (by report_id)
 * - Suggests safe public handover procedures
 * - Never discloses private personal info or private locations
 */
export async function notifyMatchesFound(sourceReportId: string): Promise<number> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.id AS match_id, m.overall_score, m.confidence_label,
              lr.id AS lost_report_id, lr.item_name AS lost_item_name,
              fr.id AS found_report_id, fr.item_name AS found_item_name
       FROM matches m
       JOIN reports lr ON lr.id = m.lost_report_id
       JOIN reports fr ON fr.id = m.found_report_id
       WHERE (m.lost_report_id = ? OR m.found_report_id = ?)
         AND m.overall_score >= 50`
    )
    .all(sourceReportId, sourceReportId) as {
    match_id: string;
    overall_score: number;
    confidence_label: string;
    lost_report_id: string;
    lost_item_name: string;
    found_report_id: string;
    found_item_name: string;
  }[];

  let notified = 0;
  for (const row of rows) {
    const isHigh = row.overall_score >= 85;
    const notifType = isHigh ? 'high_compatibility_match' : 'potential_match';
    const title = isHigh ? 'High-Compatibility Match Found' : 'New Potential Match Found';

    createNotification({
      reportId: row.lost_report_id,
      title,
      message: `A found item ("${row.found_item_name}") scored ${row.overall_score}/100 against your lost report ("${row.lost_item_name}"). Review the signals and initiate ownership verification.`,
      type: notifType,
      relatedEntityType: 'match',
      relatedEntityId: row.match_id
    });

    createNotification({
      reportId: row.found_report_id,
      title,
      message: `Your found item ("${row.found_item_name}") matched a lost report ("${row.lost_item_name}") with a ${row.overall_score}/100 compatibility score.`,
      type: notifType,
      relatedEntityType: 'match',
      relatedEntityId: row.match_id
    });

    notified += 2;
  }

  return notified;
}

export function notifyVerificationOutcome(params: {
  claimId: string;
  matchId: string;
  status: 'verification_passed' | 'requires_review' | 'verification_failed';
  lostReportId: string;
  foundReportId: string;
}) {
  if (params.status === 'verification_passed') {
    createNotification({
      reportId: params.lostReportId,
      title: 'Ownership Verified',
      message: `Your ownership verification passed! You can now coordinate a safe handover (e.g., ${SAFE_HANDOVER_LOCATIONS[0].name}).`,
      type: 'claim_accepted',
      relatedEntityType: 'claim',
      relatedEntityId: params.claimId
    });
    createNotification({
      reportId: params.foundReportId,
      title: 'Claimant Ownership Verified',
      message:
        'A claimant passed ownership verification for the item you found. Please coordinate a safe public handover.',
      type: 'handover_coordination',
      relatedEntityType: 'match',
      relatedEntityId: params.matchId
    });
  } else if (params.status === 'requires_review') {
    createNotification({
      reportId: params.lostReportId,
      title: 'Claim Escalated for Review',
      message: 'Your ownership verification requires manual review before handover.',
      type: 'admin_review_required',
      relatedEntityType: 'claim',
      relatedEntityId: params.claimId
    });
  } else {
    createNotification({
      reportId: params.lostReportId,
      title: 'Verification Did Not Pass',
      message: 'Your answers did not match the private verification evidence. Please review your details carefully.',
      type: 'verification_result',
      relatedEntityType: 'claim',
      relatedEntityId: params.claimId
    });
  }
}
