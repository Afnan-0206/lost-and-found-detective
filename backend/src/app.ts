import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import { errorHandler } from './middleware/errorHandler.js';
import reportRoutes from './routes/reports.js';
import caseRoutes from './routes/cases.js';
import matchRoutes from './routes/matches.js';
import claimRoutes from './routes/claims.js';
import recoveryRoutes from './routes/recovery.js';
import demoRoutes from './routes/demo.js';
import healthRoutes from './routes/health.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowed = [env.corsOrigin, env.appBaseUrl];
        if (
          allowed.includes(origin) ||
          (env.isVercel && origin.endsWith('.vercel.app'))
        ) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(generalLimiter);

  app.use('/api/v1/health', healthRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/cases', caseRoutes);
  app.use('/api/v1/matches', matchRoutes);
  app.use('/api/v1/claims', claimRoutes);
  app.use('/api/v1/recovery', recoveryRoutes);
  app.use('/api/v1/demo', demoRoutes);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found'
      }
    });
  });

  app.use(errorHandler);
  return app;
}
