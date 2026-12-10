import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { requireCaseAccess, requireCaseToken } from '../middleware/caseAuth.js';
import { validateBody } from '../middleware/validate.js';
import { rotateCaseToken } from '../security/caseTokenService.js';
import { agentOrchestrator } from '../agents/orchestrator.js';
import {
  listCaseNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../services/notificationService.js';
import { recordAuditLog } from '../services/auditService.js';
import { formatMatchRow } from './matches.js';

const router = Router();

const updateCaseSchema = z.object({
  item_name: z.string().trim().min(2).max(120).optional(),
  public_description: z.string().trim().min(5).max(2000).optional(),
  location_label: z.string().trim().min(2).max(200).optional(),
  approximate_latitude: z.number().min(-90).max(90).nullable().optional(),
  approximate_longitude: z.number().min(-180).max(180).nullable().optional(),
  custody_status: z
    .enum(['safely_stored', 'reception_desk', 'security_office', 'awaiting_collection'])
    .nullable()
    .optional(),
  status: z.enum(['draft', 'active', 'closed']).optional(),
  attributes: z
    .object({
      item_type: z.string().trim().max(80).nullable().optional(),
      primary_colour: z.string().trim().max(40).nullable().optional(),
      secondary_colour: z.string().trim().max(40).nullable().optional(),
      brand: z.string().trim().max(80).nullable().optional(),
      model: z.string().trim().max(80).nullable().optional(),
      size: z.string().trim().max(40).nullable().optional(),
      visible_features: z.array(z.string().trim().max(120)).optional(),
      distinctive_features: z.array(z.string().trim().max(120)).optional()
    })
    .optional()
});

function hydratePrivateCase(reportId: string) {
  const db = getDb();
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as
    | Record<string, unknown>
    | undefined;
  if (!report) return null;

  const images = db
    .prepare('SELECT id, original_name, mime_type, size_bytes, created_at FROM report_images WHERE report_id = ?')
    .all(reportId) as Record<string, unknown>[];

  const attr = db.prepare('SELECT * FROM item_attributes WHERE report_id = ?').get(reportId) as
    | Record<string, unknown>
    | undefined;

  const evidencePrompts = db
    .prepare(
      `SELECT id, evidence_type, question_prompt, created_at
       FROM private_verification_evidence WHERE report_id = ?`
    )
    .all(reportId);

  const agentRuns = db
    .prepare(
      `SELECT id, agent_name, trigger_event, status, output_reference, error, started_at, completed_at
       FROM agent_runs WHERE input_reference = ? ORDER BY started_at DESC LIMIT 20`
    )
    .all(reportId);

  return {
    ...report,
    images: images.map((img) => ({
      ...img,
      url: `/api/v1/reports/${reportId}/images/${img.id}/file`
    })),
    attributes: attr
      ? {
          ...attr,
          visible_features: JSON.parse(String(attr.visible_features || '[]')),
          distinctive_features: JSON.parse(String(attr.distinctive_features || '[]')),
          uncertain_attributes: JSON.parse(String(attr.uncertain_attributes || '[]')),
          ai_analysis_metadata: attr.ai_analysis_metadata
            ? JSON.parse(String(attr.ai_analysis_metadata))
            : null
        }
      : null,
    private_evidence_prompts: evidencePrompts,
    agent_runs: agentRuns
  };
}

router.get('/me', requireCaseToken, (req, res, next) => {
  const data = hydratePrivateCase(req.caseContext!.reportId);
  if (!data) {
    next(new AppError(404, 'CASE_NOT_FOUND', 'Case not found'));
    return;
  }
  res.json({ case: data });
});

router.get('/:id', requireCaseToken, requireCaseAccess('id'), (req, res, next) => {
  const data = hydratePrivateCase(String(req.params.id));
  if (!data) {
    next(new AppError(404, 'CASE_NOT_FOUND', 'Case not found'));
    return;
  }
  res.json({ case: data });
});

router.patch(
  '/:id',
  requireCaseToken,
  requireCaseAccess('id'),
  validateBody(updateCaseSchema),
  async (req, res, next) => {
    try {
      const db = getDb();
      const reportId = String(req.params.id);
      const existing = db
        .prepare('SELECT id, status FROM reports WHERE id = ?')
        .get(reportId) as { id: string; status: string } | undefined;

      if (!existing) {
        throw new AppError(404, 'CASE_NOT_FOUND', 'Case not found');
      }

      const body = req.body as z.infer<typeof updateCaseSchema>;

      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE reports
           SET item_name = COALESCE(?, item_name),
               public_description = COALESCE(?, public_description),
               location_label = COALESCE(?, location_label),
               approximate_latitude = COALESCE(?, approximate_latitude),
               approximate_longitude = COALESCE(?, approximate_longitude),
               custody_status = COALESCE(?, custody_status),
               status = COALESCE(?, status),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          body.item_name ?? null,
          body.public_description ?? null,
          body.location_label ?? null,
          body.approximate_latitude ?? null,
          body.approximate_longitude ?? null,
          body.custody_status ?? null,
          body.status ?? null,
          reportId
        );

        if (body.attributes) {
          db.prepare(
            `UPDATE item_attributes
             SET item_type = COALESCE(?, item_type),
                 primary_colour = COALESCE(?, primary_colour),
                 secondary_colour = COALESCE(?, secondary_colour),
                 brand = COALESCE(?, brand),
                 model = COALESCE(?, model),
                 size = COALESCE(?, size),
                 visible_features = COALESCE(?, visible_features),
                 distinctive_features = COALESCE(?, distinctive_features),
                 updated_at = datetime('now')
             WHERE report_id = ?`
          ).run(
            body.attributes.item_type ?? null,
            body.attributes.primary_colour ?? null,
            body.attributes.secondary_colour ?? null,
            body.attributes.brand ?? null,
            body.attributes.model ?? null,
            body.attributes.size ?? null,
            body.attributes.visible_features ? JSON.stringify(body.attributes.visible_features) : null,
            body.attributes.distinctive_features
              ? JSON.stringify(body.attributes.distinctive_features)
              : null,
            reportId
          );
        }
      });

      tx();

      const finalStatus = body.status ?? existing.status;
      let orchestration = null;
      if (finalStatus === 'active') {
        orchestration = await agentOrchestrator.handleReportPipeline(reportId, 'CASE_ACTIVATED');
      }

      res.json({ case: hydratePrivateCase(reportId), orchestration });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/rotate-token', requireCaseToken, requireCaseAccess('id'), (req, res) => {
  const reportId = String(req.params.id);
  const rotated = rotateCaseToken(reportId);

  recordAuditLog({
    actorType: 'case_token',
    actorReference: reportId,
    action: 'CASE_TOKEN_ROTATED',
    entityType: 'report',
    entityId: reportId
  });

  res.json({
    access_token: rotated.rawToken,
    private_case_url: rotated.privateCaseUrl
  });
});

router.get('/:id/matches', requireCaseToken, requireCaseAccess('id'), (req, res) => {
  const db = getDb();
  const reportId = String(req.params.id);
  const rows = db
    .prepare(
      `SELECT * FROM matches
       WHERE lost_report_id = ? OR found_report_id = ?
       ORDER BY overall_score DESC`
    )
    .all(reportId, reportId) as Record<string, unknown>[];

  res.json({ matches: rows.map(formatMatchRow) });
});

router.get('/:id/notifications', requireCaseToken, requireCaseAccess('id'), (req, res) => {
  const result = listCaseNotifications(String(req.params.id));
  res.json(result);
});

router.patch('/:id/notifications/read-all', requireCaseToken, requireCaseAccess('id'), (req, res) => {
  const updated = markAllNotificationsRead(String(req.params.id));
  res.json({ updated });
});

router.patch(
  '/:id/notifications/:notifId/read',
  requireCaseToken,
  requireCaseAccess('id'),
  (req, res, next) => {
    const ok = markNotificationRead(String(req.params.id), String(req.params.notifId));
    if (!ok) {
      next(new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found'));
      return;
    }
    res.json({ message: 'Notification marked as read' });
  }
);

export default router;
