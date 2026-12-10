import { Router } from 'express';
import { getDb } from '../db/database.js';
import { aiService } from '../ai/aiService.js';
import { isGoogleMapsConfigured } from '../services/googleMapsService.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = getDb();
  const dbCheck = db.prepare('SELECT 1 as ok').get() as { ok: number };
  const aiStatus = aiService.getStatus();

  res.json({
    status: dbCheck?.ok === 1 ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    ai: aiStatus,
    maps: {
      available: isGoogleMapsConfigured()
    }
  });
});

export default router;
