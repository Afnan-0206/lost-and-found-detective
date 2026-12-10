import { Router } from 'express';
import { getDb } from '../db/database.js';
import { AppError } from '../middleware/errorHandler.js';
import { requireCaseToken } from '../middleware/caseAuth.js';
import { findAndPersistMatchesForReport } from '../services/matchingEngine.js';
import { agentOrchestrator } from '../agents/orchestrator.js';

const router = Router();

export function formatMatchRow(row: Record<string, unknown>) {
  const db = getDb();
  const getReportSummary = (reportId: string) => {
    const r = db
      .prepare(
        `SELECT id, case_reference, report_type, item_name, category, public_description,
                location_label, event_timestamp, custody_status, status, created_at
         FROM reports WHERE id = ?`
      )
      .get(reportId) as Record<string, unknown> | undefined;

    if (!r) return null;

    const images = db
      .prepare('SELECT id, original_name, mime_type FROM report_images WHERE report_id = ?')
      .all(reportId) as { id: string; original_name: string; mime_type: string }[];

    const attr = db
      .prepare(
        `SELECT item_type, primary_colour, secondary_colour, brand, model, visible_features
         FROM item_attributes WHERE report_id = ?`
      )
      .get(reportId) as Record<string, unknown> | undefined;

    return {
      ...r,
      images: images.map((img) => ({
        ...img,
        url: `/api/v1/reports/${reportId}/images/${img.id}/file`
      })),
      attributes: attr
        ? {
            ...attr,
            visible_features: JSON.parse(String(attr.visible_features || '[]'))
          }
        : null
    };
  };

  const claim = db
    .prepare(
      'SELECT id, status, claimant_report_id, verification_result FROM claims WHERE match_id = ? LIMIT 1'
    )
    .get(String(row.id)) as Record<string, unknown> | undefined;

  const recovery = db
    .prepare(
      'SELECT id, status, handover_location, handover_notes, recovered_at FROM recovery_cases WHERE match_id = ?'
    )
    .get(String(row.id)) as Record<string, unknown> | undefined;

  return {
    id: row.id,
    lost_report_id: row.lost_report_id,
    found_report_id: row.found_report_id,
    match_score: row.overall_score,
    confidence_label: row.confidence_label,
    signals: JSON.parse(String(row.component_scores)),
    available_signals: JSON.parse(String(row.available_signals)),
    explanation: JSON.parse(String(row.explanation)),
    pairwise_visual_analysis: row.pairwise_visual_analysis
      ? JSON.parse(String(row.pairwise_visual_analysis))
      : null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    lost_report: getReportSummary(String(row.lost_report_id)),
    found_report: getReportSummary(String(row.found_report_id)),
    claim: claim ?? null,
    recovery: recovery ?? null
  };
}

router.get('/:id', requireCaseToken, (req, res, next) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(String(req.params.id)) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    next(new AppError(404, 'MATCH_NOT_FOUND', 'Match not found'));
    return;
  }

  const requesterId = req.caseContext!.reportId;
  if (row.lost_report_id !== requesterId && row.found_report_id !== requesterId) {
    next(new AppError(403, 'FORBIDDEN', 'Your case token does not authorize access to this match'));
    return;
  }

  res.json({ match: formatMatchRow(row) });
});

router.post('/:id/recalculate', requireCaseToken, (req, res, next) => {
  const db = getDb();
  const row = db
    .prepare('SELECT id, lost_report_id, found_report_id FROM matches WHERE id = ?')
    .get(String(req.params.id)) as
    | { id: string; lost_report_id: string; found_report_id: string }
    | undefined;

  if (!row) {
    next(new AppError(404, 'MATCH_NOT_FOUND', 'Match not found'));
    return;
  }

  const requesterId = req.caseContext!.reportId;
  if (row.lost_report_id !== requesterId && row.found_report_id !== requesterId) {
    next(new AppError(403, 'FORBIDDEN', 'Unauthorized to recalculate this match'));
    return;
  }

  findAndPersistMatchesForReport(row.lost_report_id, 40);
  const refreshed = db.prepare('SELECT * FROM matches WHERE id = ?').get(String(req.params.id)) as Record<
    string,
    unknown
  >;
  res.json({ match: formatMatchRow(refreshed) });
});

router.post('/:id/claim', requireCaseToken, async (req, res, next) => {
  try {
    const claim = await agentOrchestrator.handleClaimInitiation(
      String(req.params.id),
      req.caseContext!.reportId
    );
    res.status(201).json({ claim });
  } catch (err) {
    next(err);
  }
});

export default router;
