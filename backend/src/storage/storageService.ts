import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

export interface StoredFile {
  storagePath: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  exifStripped: boolean;
}

export interface StorageProvider {
  saveImage(buffer: Buffer, originalName: string, mimeType: string): Promise<StoredFile>;
  readImage(storagePath: string): Promise<Buffer>;
  deleteImage(storagePath: string): Promise<void>;
  getAbsolutePath(storagePath: string): string;
}

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function detectMimeFromSignature(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Strips EXIF / XMP / comment metadata segments from JPEG (APP1-APP15, COM)
 * and PNG (eXIf, tEXt, zTXt, iTXt) buffers without external native dependencies.
 */
export function stripImageMetadata(buffer: Buffer, mimeType: string): { buffer: Buffer; stripped: boolean } {
  if (mimeType === 'image/jpeg') {
    if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      return { buffer, stripped: false };
    }
    const chunks: Buffer[] = [buffer.subarray(0, 2)];
    let offset = 2;
    let stripped = false;
    while (offset + 1 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      if (marker === 0xda || marker === 0xd9) {
        chunks.push(buffer.subarray(offset));
        break;
      }
      if (offset + 3 >= buffer.length) break;
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        chunks.push(buffer.subarray(offset, offset + 2));
        offset += 2;
        continue;
      }
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buffer.length) {
        chunks.push(buffer.subarray(offset));
        break;
      }
      // Strip APP1..APP15 (0xE1..0xEF) and COM (0xFE) to remove EXIF/GPS/XMP
      if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
        stripped = true;
      } else {
        chunks.push(buffer.subarray(offset, offset + 2 + segLen));
      }
      offset += 2 + segLen;
    }
    return { buffer: Buffer.concat(chunks), stripped };
  }

  if (mimeType === 'image/png') {
    const pngSig = buffer.subarray(0, 8);
    const chunks: Buffer[] = [pngSig];
    let offset = 8;
    let stripped = false;
    const STRIP_PNG_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt']);
    while (offset + 12 <= buffer.length) {
      const length = buffer.readUInt32BE(offset);
      const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
      const totalChunkLen = 12 + length;
      if (offset + totalChunkLen > buffer.length) {
        chunks.push(buffer.subarray(offset));
        break;
      }
      if (STRIP_PNG_CHUNKS.has(type)) {
        stripped = true;
      } else {
        chunks.push(buffer.subarray(offset, offset + totalChunkLen));
      }
      offset += totalChunkLen;
      if (type === 'IEND') break;
    }
    return { buffer: Buffer.concat(chunks), stripped };
  }

  return { buffer, stripped: false };
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(baseDir = env.uploadDir) {
    this.baseDir = path.resolve(baseDir);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  async saveImage(buffer: Buffer, originalName: string, claimedMime: string): Promise<StoredFile> {
    const maxBytes = env.maxFileSizeMb * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxBytes) {
      throw new AppError(400, 'INVALID_FILE_SIZE', `Image must be between 1 byte and ${env.maxFileSizeMb}MB`);
    }

    const detectedMime = detectMimeFromSignature(buffer);
    if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
      throw new AppError(400, 'INVALID_IMAGE_TYPE', 'Only valid JPEG, PNG, and WebP images are allowed');
    }

    if (
      claimedMime &&
      claimedMime !== detectedMime &&
      !(claimedMime === 'image/jpg' && detectedMime === 'image/jpeg')
    ) {
      throw new AppError(400, 'MIME_MISMATCH', 'File content does not match declared image type');
    }

    const sanitized = stripImageMetadata(buffer, detectedMime);
    const ext = MIME_TO_EXT[detectedMime] || '.bin';
    const safeFilename = `${crypto.randomUUID()}${ext}`;
    const fullPath = path.join(this.baseDir, safeFilename);

    await fs.promises.writeFile(fullPath, sanitized.buffer);

    return {
      storagePath: safeFilename,
      originalName: path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_'),
      mimeType: detectedMime,
      sizeBytes: sanitized.buffer.length,
      exifStripped: sanitized.stripped
    };
  }

  getAbsolutePath(storagePath: string): string {
    const cleanName = path.basename(storagePath);
    const resolved = path.resolve(this.baseDir, cleanName);
    if (!resolved.startsWith(this.baseDir)) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid storage path');
    }
    return resolved;
  }

  async readImage(storagePath: string): Promise<Buffer> {
    const fullPath = this.getAbsolutePath(storagePath);
    if (!fs.existsSync(fullPath)) {
      throw new AppError(404, 'IMAGE_NOT_FOUND', 'Image file not found');
    }
    return fs.promises.readFile(fullPath);
  }

  async deleteImage(storagePath: string): Promise<void> {
    const fullPath = this.getAbsolutePath(storagePath);
    if (fs.existsSync(fullPath)) {
      await fs.promises.unlink(fullPath);
    }
  }
}

export const storageService = new LocalStorageProvider();
