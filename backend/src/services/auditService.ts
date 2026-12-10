import crypto from 'crypto';
import { getDb } from '../db/database.js';

export function recordAuditLog(params: {
  actorType: 'case_token' | 'system' | 'demo';
  actorReference?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (id, actor_type, actor_reference, action, entity_type, entity_id, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.actorType,
    params.actorReference ?? null,
    params.action,
    params.entityType,
    params.entityId,
    params.metadata ? JSON.stringify(params.metadata) : null
  );
}
