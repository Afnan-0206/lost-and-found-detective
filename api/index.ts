import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from '../backend/dist/app.js';
import { getDb } from '../backend/dist/db/database.js';
import { runMigrations } from '../backend/dist/db/migrations.js';
import { seedDemoDataIfEmpty } from '../backend/dist/db/seed.js';

const app = createApp();
let initPromise: Promise<void> | null = null;

async function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const db = getDb();
      runMigrations(db);
      await seedDemoDataIfEmpty();
    })();
  }
  await initPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await ensureInitialized();
  app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}

