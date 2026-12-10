import { Router } from 'express';
import { z } from 'zod';
import { requireCaseToken } from '../middleware/caseAuth.js';
import { verificationLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import { getClaimPublicView } from '../services/verificationService.js';
import { agentOrchestrator } from '../agents/orchestrator.js';

const router = Router();

const verifyAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        question_id: z.string().min(1),
        answer: z.string().trim().min(1, 'Answer cannot be empty').max(500)
      })
    )
    .min(1)
});

router.get('/:id', requireCaseToken, (req, res, next) => {
  try {
    const claim = getClaimPublicView(String(req.params.id), req.caseContext!.reportId);
    res.json({ claim });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/verify',
  requireCaseToken,
  verificationLimiter,
  validateBody(verifyAnswersSchema),
  async (req, res, next) => {
    try {
      const { answers } = req.body as z.infer<typeof verifyAnswersSchema>;
      const outcome = await agentOrchestrator.handleVerificationSubmission(
        String(req.params.id),
        req.caseContext!.reportId,
        answers
      );
      const updatedClaim = getClaimPublicView(String(req.params.id), req.caseContext!.reportId);
      res.json({ outcome, claim: updatedClaim });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
