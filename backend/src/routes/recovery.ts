import { Router } from 'express';
import { z } from 'zod';
import { requireCaseToken } from '../middleware/caseAuth.js';
import { validateBody } from '../middleware/validate.js';
import {
  addRecoveryEvent,
  getRecoveryCase,
  RECOVERY_STATUSES
} from '../services/recoveryService.js';

const router = Router();

const recoveryEventSchema = z.object({
  status: z.enum(RECOVERY_STATUSES),
  handover_location: z.string().trim().max(200).optional(),
  handover_latitude: z.number().min(-90).max(90).nullable().optional(),
  handover_longitude: z.number().min(-180).max(180).nullable().optional(),
  handover_notes: z.string().trim().max(1000).optional()
});

router.get('/:id', requireCaseToken, (req, res, next) => {
  try {
    const data = getRecoveryCase(String(req.params.id), req.caseContext!.reportId);
    res.json({ recovery: data });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/events', requireCaseToken, validateBody(recoveryEventSchema), (req, res, next) => {
  try {
    const body = req.body as z.infer<typeof recoveryEventSchema>;
    const updated = addRecoveryEvent({
      recoveryId: String(req.params.id),
      requesterReportId: req.caseContext!.reportId,
      status: body.status,
      handoverLocation: body.handover_location,
      handoverLatitude: body.handover_latitude,
      handoverLongitude: body.handover_longitude,
      handoverNotes: body.handover_notes
    });
    res.json({ recovery: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
