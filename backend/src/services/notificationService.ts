import crypto from 'crypto';
import { getDb } from '../db/database.js';

export type NotificationType =
  | 'potential_match'
  | 'high_compatibility_match'
  | 'verification_request'
  | 'verification_result'
  | 'claim_accepted'
  | 'admin_review_required'
  | 'handover_coordination'
  | 'item_recovered';

export function createNotification(params: {
  reportId: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedEntityType?: string;
  relatedEntityId?: string;
}): string {
  const db = getDb();

  if (params.relatedEntityId) {
    const existing = db
      .prepare(
        `SELECT id FROM notifications
         WHERE report_id = ? AND type = ? AND related_entity_id = ? AND read_at IS NULL`
      )
      .get(params.reportId, params.type, params.relatedEntityId) as { id: string } | undefined;
    if (existing) {
      return existing.id;
    }
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO notifications (id, report_id, title, message, type, related_entity_type, related_entity_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.reportId,
    params.title,
    params.message,
    params.type,
    params.relatedEntityType ?? null,
    params.relatedEntityId ?? null
  );
  return id;
}

export function listCaseNotifications(reportId: string) {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT id, report_id, title, message, type, related_entity_type, related_entity_id, read_at, created_at
       FROM notifications
       WHERE report_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(reportId);

  const unreadRow = db
    .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE report_id = ? AND read_at IS NULL')
    .get(reportId) as { cnt: number };

  return {
    notifications: items,
    unread_count: unreadRow.cnt
  };
}

export function markNotificationRead(reportId: string, notificationId: string): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE notifications SET read_at = COALESCE(read_at, datetime('now'))
       WHERE id = ? AND report_id = ?`
    )
    .run(notificationId, reportId);
  return Number(res.changes) > 0;
}

export function markAllNotificationsRead(reportId: string): number {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE notifications SET read_at = datetime('now')
       WHERE report_id = ? AND read_at IS NULL`
    )
    .run(reportId);
  return Number(res.changes);
}
