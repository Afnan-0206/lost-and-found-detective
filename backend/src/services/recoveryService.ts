import crypto from 'crypto';
import { getDb } from '../db/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from './auditService.js';
import { createNotification } from './notificationService.js';

export const RECOVERY_STATUSES = [
  'potential_match_identified',
  'claim_requested',
  'verification_in_progress',
  'verification_passed',
  'human_review',
  'handover_coordination',
  'item_recovered',
  'case_closed'
] as const;

export type RecoveryStatus = (typeof RECOVERY_STATUSES)[number];

export interface SafeHandoverSuggestion {
  name: string;
  category: string;
  address: string;
  latitude: number;
  longitude: number;
}

export const SAFE_HANDOVER_LOCATIONS: SafeHandoverSuggestion[] = [
  {
    name: 'College Main Reception Desk',
    category: 'reception',
    address: 'Main Quad Building A, Ground Floor',
    latitude: 37.775,
    longitude: -122.419
  },
  {
    name: 'Campus Security Office',
    category: 'security_office',
    address: 'North Gate Security Pavilion',
    latitude: 37.776,
    longitude: -122.418
  },
  {
    name: 'Official Lost & Found Counter',
    category: 'lost_and_found',
    address: 'Student Union Lobby',
    latitude: 37.7755,
    longitude: -122.4178
  },
  {
    name: 'Corporate / Office Front Desk',
    category: 'reception',
    address: 'Lobby Visitor Reception',
    latitude: 37.7745,
    longitude: -122.4195
  }
];

export function getRecoveryCase(recoveryId: string, requesterReportId: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT rc.*, m.lost_report_id, m.found_report_id, m.overall_score, m.confidence_label,
              lr.item_name AS lost_item_name, lr.case_reference AS lost_case_reference,
              fr.item_name AS found_item_name, fr.case_reference AS found_case_reference,
              fr.custody_status,
              c.status AS claim_status
       FROM recovery_cases rc
       JOIN matches m ON m.id = rc.match_id
       JOIN reports lr ON lr.id = m.lost_report_id
       JOIN reports fr ON fr.id = m.found_report_id
       LEFT JOIN claims c ON c.id = rc.claim_id
       WHERE rc.id = ? OR rc.match_id = ?`
    )
    .get(recoveryId, recoveryId) as Record<string, unknown> | undefined;

  if (!row) {
    throw new AppError(404, 'RECOVERY_NOT_FOUND', 'Recovery case not found');
  }

  const isParty =
    requesterReportId === row.lost_report_id || requesterReportId === row.found_report_id;

  if (!isParty) {
    throw new AppError(403, 'FORBIDDEN', 'Your case token does not authorize access to this recovery case');
  }

  const events = db
    .prepare(
      `SELECT id, actor_role, event_type, notes, created_at
       FROM recovery_events
       WHERE recovery_case_id = ?
       ORDER BY created_at ASC`
    )
    .all(String(row.id));

  return {
    ...row,
    events,
    safe_handover_suggestions: SAFE_HANDOVER_LOCATIONS
  };
}

export function addRecoveryEvent(params: {
  recoveryId: string;
  requesterReportId: string;
  status: RecoveryStatus;
  handoverLocation?: string;
  handoverLatitude?: number | null;
  handoverLongitude?: number | null;
  handoverNotes?: string;
}) {
  const db = getDb();
  const existing = db
    .prepare(
      `SELECT rc.*, m.lost_report_id, m.found_report_id, c.status AS claim_status
       FROM recovery_cases rc
       JOIN matches m ON m.id = rc.match_id
       LEFT JOIN claims c ON c.id = rc.claim_id
       WHERE rc.id = ? OR rc.match_id = ?`
    )
    .get(params.recoveryId, params.recoveryId) as
    | {
        id: string;
        match_id: string;
        claim_id: string | null;
        status: RecoveryStatus;
        lost_report_id: string;
        found_report_id: string;
        claim_status: string | null;
      }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'RECOVERY_NOT_FOUND', 'Recovery case not found');
  }

  const isLostOwner = params.requesterReportId === existing.lost_report_id;
  const isFinder = params.requesterReportId === existing.found_report_id;
  if (!isLostOwner && !isFinder) {
    throw new AppError(403, 'FORBIDDEN', 'Unauthorized to update recovery status');
  }

  const requiresVerifiedClaim =
    params.status === 'handover_coordination' ||
    params.status === 'item_recovered' ||
    params.status === 'case_closed';

  if (
    requiresVerifiedClaim &&
    existing.claim_status !== 'verification_passed' &&
    existing.claim_status !== 'approved'
  ) {
    throw new AppError(
      403,
      'VERIFICATION_REQUIRED',
      'Ownership verification must pass before handover or recovery.'
    );
  }

  const actorRole = isLostOwner ? 'owner' : 'finder';
  const recoveredAt = params.status === 'item_recovered' ? new Date().toISOString() : null;

  const runTx = db.transaction(() => {
    db.prepare(
      `UPDATE recovery_cases
       SET status = ?,
           handover_location = COALESCE(?, handover_location),
           handover_latitude = COALESCE(?, handover_latitude),
           handover_longitude = COALESCE(?, handover_longitude),
           handover_notes = COALESCE(?, handover_notes),
           recovered_at = COALESCE(?, recovered_at),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      params.status,
      params.handoverLocation ?? null,
      params.handoverLatitude ?? null,
      params.handoverLongitude ?? null,
      params.handoverNotes ?? null,
      recoveredAt,
      existing.id
    );

    db.prepare(
      `INSERT INTO recovery_events (id, recovery_case_id, actor_role, event_type, notes)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      existing.id,
      actorRole,
      params.status,
      params.handoverNotes ??
        (params.handoverLocation ? `Handover location set: ${params.handoverLocation}` : null)
    );

    if (params.status === 'item_recovered' || params.status === 'case_closed') {
      const reportStatus = params.status === 'item_recovered' ? 'recovered' : 'closed';
      db.prepare("UPDATE reports SET status = ?, updated_at = datetime('now') WHERE id IN (?, ?)").run(
        reportStatus,
        existing.lost_report_id,
        existing.found_report_id
      );
      db.prepare("UPDATE matches SET status = 'recovered', updated_at = datetime('now') WHERE id = ?").run(
        existing.match_id
      );
    }
  });

  runTx();

  recordAuditLog({
    actorType: 'case_token',
    actorReference: params.requesterReportId,
    action: 'RECOVERY_EVENT_RECORDED',
    entityType: 'recovery_case',
    entityId: existing.id,
    metadata: { status: params.status, handoverLocation: params.handoverLocation }
  });

  const otherReportId = isLostOwner ? existing.found_report_id : existing.lost_report_id;

  if (params.status === 'handover_coordination') {
    createNotification({
      reportId: otherReportId,
      title: 'Handover Coordination Updated',
      message: params.handoverLocation
        ? `Safe handover proposed at: ${params.handoverLocation}`
        : 'Handover details have been updated. Check your recovery timeline.',
      type: 'handover_coordination',
      relatedEntityType: 'recovery_case',
      relatedEntityId: existing.id
    });
  } else if (params.status === 'item_recovered') {
    for (const rid of [existing.lost_report_id, existing.found_report_id]) {
      createNotification({
        reportId: rid,
        title: 'Item Recovered!',
        message: 'The item has been marked as safely recovered.',
        type: 'item_recovered',
        relatedEntityType: 'recovery_case',
        relatedEntityId: existing.id
      });
    }
  }

  return getRecoveryCase(existing.id, params.requesterReportId);
}
