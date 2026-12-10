import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isVercel = process.env.VERCEL === '1';
const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isVercel,
  appBaseUrl: process.env.APP_BASE_URL || vercelUrl || 'http://localhost:5173',
  corsOrigin: process.env.CORS_ORIGIN || vercelUrl || 'http://localhost:5173',
  databasePath:
    process.env.DATABASE_PATH ||
    (isVercel ? '/tmp/detective.db' : path.resolve(__dirname, '../../data/detective.db')),
  uploadDir:
    process.env.UPLOAD_DIRECTORY ||
    process.env.UPLOAD_DIR ||
    (isVercel ? '/tmp/uploads' : path.resolve(__dirname, '../../uploads')),
  maxFileSizeMb: Number(process.env.MAX_FILE_SIZE_MB || 8),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || '',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 15000)
};
