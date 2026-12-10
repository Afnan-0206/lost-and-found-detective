import { Router } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { getDemoCaseLinks, resetAndSeedDemoData } from '../db/seed.js';

const router = Router();

router.get('/cases', (_req, res) => {
  const cases = getDemoCaseLinks();
  res.json({ demo_cases: cases });
});

router.post('/reset', async (_req, res, next) => {
  try {
    if (env.nodeEnv === 'production') {
      throw new AppError(403, 'FORBIDDEN', 'Demo reset is disabled in production');
    }
    const cases = await resetAndSeedDemoData();
    res.json({
      message: 'Demo dataset reset to clean initial state.',
      demo_cases: cases
    });
  } catch (err) {
    next(err);
  }
});

export default router;
