import { Router } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { validateBody } from '../middleware/validate.js';
import { requireCaseAccess, requireCaseToken } from '../middleware/caseAuth.js';
import { issueCaseToken } from '../security/caseTokenService.js';
import { storageService } from '../storage/storageService.js';
import { aiService } from '../ai/aiService.js';
import { geocodeLocation } from '../services/googleMapsService.js';
import { agentOrchestrator } from '../agents/orchestrator.js';
import { normalizeAnswer, hashNormalizedAnswer } from '../services/verificationService.js';
import { recordAuditLog } from '../services/auditService.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxFileSizeMb * 1024 * 1024,
    files: 5
  }
});

const evidenceItemSchema = z.object({
  evidence_type: z.string().trim().min(2).max(60),
  question_prompt: z.string().trim().min(4).max(240),
  expected_answer: z.string().trim().min(1).max(240)
});

const createReportSchema = z.object({
  item_name: z.string().trim().min(2).max(120),
  category: z.enum([
    'electronics',
    'wallet_bag',
    'keys_id',
    'clothing',
    'jewelry_watch',
    'documents',
    'eyewear',
    'accessories',
    'other'
  ]),
  public_description: z.string().trim().min(5).max(2000),
  location_label: z.string().trim().min(2).max(200),
  approximate_latitude: z.number().min(-90).max(90).nullable().optional(),
  approximate_longitude: z.number().min(-180).max(180).nullable().optional(),
  event_timestamp: z.string().min(4),
  custody_status: z
    .enum(['safely_stored', 'reception_desk', 'security_office', 'awaiting_collection'])
    .nullable()
    .optional(),
  status: z.enum(['draft', 'active']).default('active'),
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
    .optional(),
  private_evidence: z.array(evidenceItemSchema).max(5).optional()
});

function generateCaseReference(): string {
  return `LFD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function hydratePublicReport(reportId: string) {
  const db = getDb();
  const report = db
    .prepare(
      `SELECT id, case_reference, report_type, item_name, category, public_description,
              location_label, event_timestamp, custody_status, status, is_demo, created_at, updated_at
       FROM reports WHERE id = ?`
    )
    .get(reportId) as Record<string, unknown> | undefined;

  if (!report) return null;

  const images = db
    .prepare(
      `SELECT id, report_id, original_name, mime_type, size_bytes, created_at
       FROM report_images WHERE report_id = ? AND is_public = 1 ORDER BY created_at ASC`
    )
    .all(reportId) as Record<string, unknown>[];

  const mappedImages = images.map((img) => ({
    ...img,
    url: `/api/v1/reports/${reportId}/images/${img.id}/file`
  }));

  const attr = db
    .prepare(
      `SELECT item_type, primary_colour, secondary_colour, brand, model, size, visible_features
       FROM item_attributes WHERE report_id = ?`
    )
    .get(reportId) as Record<string, unknown> | undefined;

  return {
    ...report,
    images: mappedImages,
    attributes: attr
      ? {
          ...attr,
          visible_features: JSON.parse(String(attr.visible_features || '[]'))
        }
      : null
  };
}

async function handleCreateReport(
  reportType: 'lost' | 'found',
  body: z.infer<typeof createReportSchema>
) {
  const db = getDb();
  const reportId = crypto.randomUUID();
  const caseReference = generateCaseReference();

  let lat = body.approximate_latitude ?? null;
  let lng = body.approximate_longitude ?? null;
  if ((lat === null || lng === null) && body.location_label) {
    const geo = await geocodeLocation(body.location_label);
    if (geo.latitude !== null && geo.longitude !== null) {
      lat = geo.latitude;
      lng = geo.longitude;
    }
  }

  const runTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO reports (
        id, case_reference, report_type, item_name, category, public_description,
        location_label, approximate_latitude, approximate_longitude,
        event_timestamp, custody_status, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      reportId,
      caseReference,
      reportType,
      body.item_name,
      body.category,
      body.public_description,
      body.location_label,
      lat,
      lng,
      body.event_timestamp,
      reportType === 'found' ? (body.custody_status ?? 'safely_stored') : null,
      body.status
    );

    db.prepare(
      `INSERT INTO item_attributes (
        id, report_id, item_type, primary_colour, secondary_colour,
        brand, model, size, visible_features, distinctive_features
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      reportId,
      body.attributes?.item_type ?? null,
      body.attributes?.primary_colour ?? null,
      body.attributes?.secondary_colour ?? null,
      body.attributes?.brand ?? null,
      body.attributes?.model ?? null,
      body.attributes?.size ?? null,
      JSON.stringify(body.attributes?.visible_features ?? []),
      JSON.stringify(body.attributes?.distinctive_features ?? [])
    );

    if (body.private_evidence && body.private_evidence.length > 0) {
      const evStmt = db.prepare(
        `INSERT INTO private_verification_evidence (
          id, report_id, evidence_type, question_prompt, protected_value, normalized_hash
        ) VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const ev of body.private_evidence) {
        const norm = normalizeAnswer(ev.expected_answer);
        evStmt.run(
          crypto.randomUUID(),
          reportId,
          ev.evidence_type,
          ev.question_prompt,
          ev.expected_answer,
          hashNormalizedAnswer(norm)
        );
      }
    }
  });

  runTx();

  const tokenInfo = issueCaseToken(reportId);

  recordAuditLog({
    actorType: 'case_token',
    actorReference: reportId,
    action: 'REPORT_CREATED',
    entityType: 'report',
    entityId: reportId,
    metadata: { type: reportType, category: body.category, status: body.status }
  });

  let orchestration = null;
  if (body.status === 'active') {
    orchestration = await agentOrchestrator.handleReportPipeline(reportId, 'REPORT_CREATED');
  }

  const publicReport = hydratePublicReport(reportId);
  return {
    report: publicReport,
    case_access: {
      report_id: reportId,
      case_reference: caseReference,
      access_token: tokenInfo.rawToken,
      private_case_url: tokenInfo.privateCaseUrl,
      warning:
        'Anyone possessing this private case-access link can view and manage this case. Bookmark or copy it safely.'
    },
    orchestration
  };
}

router.post('/lost', validateBody(createReportSchema), async (req, res, next) => {
  try {
    const result = await handleCreateReport('lost', req.body as z.infer<typeof createReportSchema>);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/found', validateBody(createReportSchema), async (req, res, next) => {
  try {
    const result = await handleCreateReport('found', req.body as z.infer<typeof createReportSchema>);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// Safe public listing endpoint — never exposes private evidence, exact coordinates, or tokens
router.get('/', (req, res) => {
  const db = getDb();
  const type = typeof req.query.type === 'string' ? req.query.type : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
  const offset = (page - 1) * limit;

  const conditions: string[] = ["status IN ('active', 'matched', 'claim_in_progress')"];
  const params: (string | number)[] = [];

  if (type === 'lost' || type === 'found') {
    conditions.push('report_type = ?');
    params.push(type);
  }
  if (category && category !== 'all') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (q) {
    conditions.push('(item_name LIKE ? OR public_description LIKE ? OR location_label LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const where = `WHERE ${conditions.join(' AND ')}`;
  const rows = db
    .prepare(
      `SELECT id FROM reports ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as { id: string }[];

  const totalRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM reports ${where}`)
    .get(...params) as { cnt: number };

  const reports = rows.map((r) => hydratePublicReport(r.id)).filter(Boolean);
  res.json({ reports, page, limit, total: totalRow.cnt });
});

router.get('/:id', (req, res, next) => {
  const report = hydratePublicReport(String(req.params.id));
  if (!report) {
    next(new AppError(404, 'REPORT_NOT_FOUND', 'Report not found'));
    return;
  }
  res.json({ report });
});

// Upload image requires valid private case token for the report
router.post(
  '/:id/images',
  requireCaseToken,
  requireCaseAccess('id'),
  upload.single('image'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const reportId = String(req.params.id);
      const report = db
        .prepare('SELECT id, item_name, category, status FROM reports WHERE id = ?')
        .get(reportId) as { id: string; item_name: string; category: string; status: string } | undefined;

      if (!report) {
        throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found');
      }

      if (!req.file) {
        throw new AppError(400, 'IMAGE_REQUIRED', 'Please attach an image file under field "image"');
      }

      const stored = await storageService.saveImage(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );

      const imageId = crypto.randomUUID();
      const analysis = await aiService.analyseImage(
        req.file.buffer,
        stored.mimeType,
        `${report.item_name} (${report.category})`
      );

      const runTx = db.transaction(() => {
        db.prepare(
          `INSERT INTO report_images (id, report_id, storage_path, original_name, mime_type, size_bytes, image_metadata)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          imageId,
          report.id,
          stored.storagePath,
          stored.originalName,
          stored.mimeType,
          stored.sizeBytes,
          JSON.stringify(analysis)
        );

        db.prepare(
          `UPDATE item_attributes
           SET item_type = COALESCE(item_type, ?),
               primary_colour = COALESCE(primary_colour, ?),
               secondary_colour = COALESCE(secondary_colour, ?),
               brand = COALESCE(brand, ?),
               visible_features = CASE
                 WHEN visible_features = '[]' THEN ?
                 ELSE visible_features
               END,
               distinctive_features = CASE
                 WHEN distinctive_features = '[]' THEN ?
                 ELSE distinctive_features
               END,
               uncertain_attributes = ?,
               analysis_confidence = ?,
               ai_analysis_metadata = ?,
               updated_at = datetime('now')
           WHERE report_id = ?`
        ).run(
          analysis.itemType,
          analysis.primaryColor,
          analysis.secondaryColor,
          analysis.brand,
          JSON.stringify(analysis.visibleCharacteristics ?? []),
          JSON.stringify(analysis.distinctiveVisibleFeatures ?? []),
          JSON.stringify(analysis.uncertainAttributes ?? []),
          analysis.analysisConfidence,
          JSON.stringify({ imageAnalysis: analysis }),
          report.id
        );
      });

      runTx();

      let orchestration = null;
      if (report.status === 'active') {
        orchestration = await agentOrchestrator.handleReportPipeline(report.id, 'IMAGE_UPLOADED');
      }

      res.status(201).json({
        image: {
          id: imageId,
          report_id: report.id,
          original_name: stored.originalName,
          mime_type: stored.mimeType,
          size_bytes: stored.sizeBytes,
          exif_stripped: stored.exifStripped,
          url: `/api/v1/reports/${report.id}/images/${imageId}/file`
        },
        analysis,
        orchestration
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/images/:imageId/file', async (req, res, next) => {
  try {
    const db = getDb();
    const img = db
      .prepare('SELECT storage_path, mime_type FROM report_images WHERE id = ? AND report_id = ?')
      .get(String(req.params.imageId), String(req.params.id)) as
      | { storage_path: string; mime_type: string }
      | undefined;

    if (!img) {
      throw new AppError(404, 'IMAGE_NOT_FOUND', 'Image not found');
    }

    const buffer = await storageService.readImage(img.storage_path);
    res.setHeader('Content-Type', img.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

router.delete(
  '/:id/images/:imageId',
  requireCaseToken,
  requireCaseAccess('id'),
  async (req, res, next) => {
    try {
      const db = getDb();
      const row = db
        .prepare('SELECT id, storage_path FROM report_images WHERE id = ? AND report_id = ?')
        .get(String(req.params.imageId), String(req.params.id)) as
        | { id: string; storage_path: string }
        | undefined;

      if (!row) {
        throw new AppError(404, 'IMAGE_NOT_FOUND', 'Image not found');
      }

      await storageService.deleteImage(row.storage_path);
      db.prepare('DELETE FROM report_images WHERE id = ?').run(row.id);

      res.json({ message: 'Image removed' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
