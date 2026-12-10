import { env } from './config/env.js';
import { getDb } from './db/database.js';
import { runMigrations } from './db/migrations.js';
import { seedDemoDataIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

async function bootstrap() {
  const db = getDb();
  runMigrations(db);
  await seedDemoDataIfEmpty();

  const app = createApp();
  app.listen(env.port, () => {
    console.info(`[Lost & Found Detective API] Listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
