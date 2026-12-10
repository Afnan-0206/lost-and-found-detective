import crypto from 'crypto';
import zlib from 'zlib';
import { getDb } from './database.js';
import { runMigrations } from './migrations.js';
import { storageService } from '../storage/storageService.js';
import { buildPrivateCaseUrl, hashCaseToken } from '../security/caseTokenService.js';
import { findAndPersistMatchesForReport } from '../services/matchingEngine.js';
import { normalizeAnswer, hashNormalizedAnswer } from '../services/verificationService.js';
import { createNotification } from '../services/notificationService.js';

function createDemoPng(bgRgb: [number, number, number], accentRgb: [number, number, number]): Buffer {
  const width = 160;
  const height = 120;
  const rawData = Buffer.alloc((width * 3 + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    rawData[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 3;
      const isAccent = x >= 45 && x <= 115 && y >= 35 && y <= 85;
      const [r, g, b] = isAccent ? accentRgb : bgRgb;
      rawData[idx] = r;
      rawData[idx + 1] = g;
      rawData[idx + 2] = b;
    }
  }

  function crc32(buf: Buffer): number {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const idat = zlib.deflateSync(rawData);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

const DEMO_CASES_META = [
  {
    id: 'demo-report-lost-wallet',
    case_reference: 'LFD-DEMO01',
    report_type: 'lost' as const,
    item_name: 'Black Leather Bi-fold Wallet',
    demo_token: 'demo-token-lost-wallet-256bit-capability-key-01'
  },
  {
    id: 'demo-report-found-wallet',
    case_reference: 'LFD-DEMO02',
    report_type: 'found' as const,
    item_name: 'Dark Leather Bi-fold Wallet',
    demo_token: 'demo-token-found-wallet-256bit-capability-key-02'
  },
  {
    id: 'demo-report-other-wallet',
    case_reference: 'LFD-DEMO03',
    report_type: 'found' as const,
    item_name: 'Brown Canvas Travel Wallet',
    demo_token: 'demo-token-other-wallet-256bit-capability-key-03'
  },
  {
    id: 'demo-report-lost-headphones',
    case_reference: 'LFD-DEMO04',
    report_type: 'lost' as const,
    item_name: 'White Wireless Headphones',
    demo_token: 'demo-token-lost-phones-256bit-capability-key-04'
  },
  {
    id: 'demo-report-found-headphones',
    case_reference: 'LFD-DEMO05',
    report_type: 'found' as const,
    item_name: 'White Wireless Earbuds in Black Case',
    demo_token: 'demo-token-found-phones-256bit-capability-key-05'
  }
];

export function getDemoCaseLinks() {
  const db = getDb();
  const existingIds = new Set(
    (db.prepare('SELECT id FROM reports WHERE is_demo = 1').all() as { id: string }[]).map((r) => r.id)
  );

  return DEMO_CASES_META.filter((d) => existingIds.has(d.id)).map((d) => ({
    report_id: d.id,
    case_reference: d.case_reference,
    report_type: d.report_type,
    item_name: d.item_name,
    access_token: d.demo_token,
    private_case_url: buildPrivateCaseUrl(d.id, d.demo_token)
  }));
}

export async function seedDemoDataIfEmpty(): Promise<void> {
  const db = getDb();
  const count = (db.prepare('SELECT COUNT(*) as cnt FROM reports').get() as { cnt: number }).cnt;
  if (count > 0) return;
  await insertDemoRecords();
}

export async function resetAndSeedDemoData() {
  const db = getDb();
  // Only delete demo records, never erase real user-submitted reports
  db.prepare('DELETE FROM reports WHERE is_demo = 1').run();
  await insertDemoRecords();
  return getDemoCaseLinks();
}

async function insertDemoRecords(): Promise<void> {
  const db = getDb();
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  // 1. Lost Black Leather Wallet
  const lostWalletId = 'demo-report-lost-wallet';
  db.prepare(
    `INSERT INTO reports (
      id, case_reference, report_type, item_name, category, public_description,
      location_label, approximate_latitude, approximate_longitude, event_timestamp, status, is_demo
    ) VALUES (?, 'LFD-DEMO01', 'lost', ?, 'wallet_bag', ?, ?, ?, ?, ?, 'active', 1)`
  ).run(
    lostWalletId,
    'Black Leather Bi-fold Wallet',
    '[DEMO] Black pebbled leather bi-fold wallet last seen near the College Cafeteria seating area.',
    'College Cafeteria (Main Quad)',
    37.7749,
    -122.4194,
    hoursAgo(14)
  );
  db.prepare(
    `INSERT INTO item_attributes (
      id, report_id, item_type, primary_colour, secondary_colour, brand,
      visible_features, distinctive_features
    ) VALUES (?, ?, 'wallet', 'black', 'silver', 'Fossil', ?, ?)`
  ).run(
    crypto.randomUUID(),
    lostWalletId,
    JSON.stringify(['bi-fold', 'pebbled leather', 'silver corner clasp']),
    JSON.stringify(['slight scuff on bottom edge'])
  );

  const lostWalletImg = await storageService.saveImage(
    createDemoPng([30, 34, 42], [65, 70, 82]),
    'demo-lost-wallet.png',
    'image/png'
  );
  db.prepare(
    `INSERT INTO report_images (id, report_id, storage_path, original_name, mime_type, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    lostWalletId,
    lostWalletImg.storagePath,
    lostWalletImg.originalName,
    lostWalletImg.mimeType,
    lostWalletImg.sizeBytes
  );

  // 2. Found Dark Leather Wallet (Compatible Match)
  const foundWalletId = 'demo-report-found-wallet';
  db.prepare(
    `INSERT INTO reports (
      id, case_reference, report_type, item_name, category, public_description,
      location_label, approximate_latitude, approximate_longitude, event_timestamp, custody_status, status, is_demo
    ) VALUES (?, 'LFD-DEMO02', 'found', ?, 'wallet_bag', ?, ?, ?, ?, ?, 'reception_desk', 'active', 1)`
  ).run(
    foundWalletId,
    'Dark Leather Bi-fold Wallet',
    '[DEMO] Found a dark leather bi-fold wallet on a bench outside the College Cafeteria. Handed to reception.',
    'College Cafeteria Patio',
    37.7751,
    -122.4192,
    hoursAgo(10)
  );
  db.prepare(
    `INSERT INTO item_attributes (
      id, report_id, item_type, primary_colour, secondary_colour, brand,
      visible_features, distinctive_features
    ) VALUES (?, ?, 'wallet', 'dark', 'silver', 'Fossil', ?, ?)`
  ).run(
    crypto.randomUUID(),
    foundWalletId,
    JSON.stringify(['bi-fold', 'leather texture', 'metallic clasp']),
    JSON.stringify(['minor wear on edge'])
  );

  const foundWalletImg = await storageService.saveImage(
    createDemoPng([26, 30, 38], [58, 63, 75]),
    'demo-found-wallet.png',
    'image/png'
  );
  db.prepare(
    `INSERT INTO report_images (id, report_id, storage_path, original_name, mime_type, size_bytes)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    foundWalletId,
    foundWalletImg.storagePath,
    foundWalletImg.originalName,
    foundWalletImg.mimeType,
    foundWalletImg.sizeBytes
  );

  const ev1 = 'A.M.';
  const ev2 = 'Blue metro pass';
  db.prepare(
    `INSERT INTO private_verification_evidence (id, report_id, evidence_type, question_prompt, protected_value, normalized_hash)
     VALUES (?, ?, 'hidden_initials', 'What initials are embossed inside the inner leather flap?', ?, ?)`
  ).run(crypto.randomUUID(), foundWalletId, ev1, hashNormalizedAnswer(normalizeAnswer(ev1)));

  db.prepare(
    `INSERT INTO private_verification_evidence (id, report_id, evidence_type, question_prompt, protected_value, normalized_hash)
     VALUES (?, ?, 'inner_item', 'What specific pass or card is tucked in the hidden inner slot?', ?, ?)`
  ).run(crypto.randomUUID(), foundWalletId, ev2, hashNormalizedAnswer(normalizeAnswer(ev2)));

  // 3. Similar but non-matching Brown Canvas Wallet (False-positive rejection demo)
  const otherWalletId = 'demo-report-other-wallet';
  db.prepare(
    `INSERT INTO reports (
      id, case_reference, report_type, item_name, category, public_description,
      location_label, approximate_latitude, approximate_longitude, event_timestamp, custody_status, status, is_demo
    ) VALUES (?, 'LFD-DEMO03', 'found', ?, 'wallet_bag', ?, ?, ?, ?, ?, 'security_office', 'active', 1)`
  ).run(
    otherWalletId,
    'Brown Canvas Travel Wallet',
    '[DEMO] Brown zippered canvas travel wallet found near Sports Complex parking.',
    'Sports Complex Parking',
    37.792,
    -122.441,
    hoursAgo(240)
  );
  db.prepare(
    `INSERT INTO item_attributes (
      id, report_id, item_type, primary_colour, secondary_colour, brand,
      visible_features, distinctive_features
    ) VALUES (?, ?, 'wallet', 'brown', 'tan', 'Herschel', ?, ?)`
  ).run(
    crypto.randomUUID(),
    otherWalletId,
    JSON.stringify(['zippered', 'canvas fabric']),
    JSON.stringify([])
  );

  // 4. Lost White Wireless Headphones
  const lostPhonesId = 'demo-report-lost-headphones';
  db.prepare(
    `INSERT INTO reports (
      id, case_reference, report_type, item_name, category, public_description,
      location_label, approximate_latitude, approximate_longitude, event_timestamp, status, is_demo
    ) VALUES (?, 'LFD-DEMO04', 'lost', ?, 'electronics', ?, ?, ?, ?, ?, 'active', 1)`
  ).run(
    lostPhonesId,
    'White Wireless Headphones',
    '[DEMO] White wireless over-ear headphones left on the 2nd floor study table in Central Library.',
    'Central Library 2nd Floor',
    37.7765,
    -122.4175,
    hoursAgo(48)
  );
  db.prepare(
    `INSERT INTO item_attributes (
      id, report_id, item_type, primary_colour, secondary_colour, brand,
      visible_features, distinctive_features
    ) VALUES (?, ?, 'headphones', 'white', 'red', 'Sony', ?, ?)`
  ).run(
    crypto.randomUUID(),
    lostPhonesId,
    JSON.stringify(['over-ear', 'white headband', 'padded earcups']),
    JSON.stringify(['red silicone ear-cup sleeve'])
  );

  // 5. Found White Wireless Earbuds (Distinguishing differences)
  const foundPhonesId = 'demo-report-found-headphones';
  db.prepare(
    `INSERT INTO reports (
      id, case_reference, report_type, item_name, category, public_description,
      location_label, approximate_latitude, approximate_longitude, event_timestamp, custody_status, status, is_demo
    ) VALUES (?, 'LFD-DEMO05', 'found', ?, 'electronics', ?, ?, ?, ?, ?, 'security_office', 'active', 1)`
  ).run(
    foundPhonesId,
    'White Wireless Earbuds in Black Case',
    '[DEMO] White wireless earbuds inside a matte black charging case found near Central Library entrance.',
    'Central Library Entrance',
    37.7766,
    -122.4177,
    hoursAgo(20)
  );
  db.prepare(
    `INSERT INTO item_attributes (
      id, report_id, item_type, primary_colour, secondary_colour, brand,
      visible_features, distinctive_features
    ) VALUES (?, ?, 'earbuds', 'white', 'black', 'Apple', ?, ?)`
  ).run(
    crypto.randomUUID(),
    foundPhonesId,
    JSON.stringify(['in-ear', 'matte black case']),
    JSON.stringify([])
  );

  // Store ONLY SHA-256 hashes of demo tokens in case_access_tokens
  for (const d of DEMO_CASES_META) {
    db.prepare(
      `INSERT INTO case_access_tokens (id, report_id, token_hash)
       VALUES (?, ?, ?)`
    ).run(crypto.randomUUID(), d.id, hashCaseToken(d.demo_token));
  }

  findAndPersistMatchesForReport(lostWalletId, 40);
  findAndPersistMatchesForReport(lostPhonesId, 40);

  const walletMatch = db
    .prepare('SELECT id, overall_score FROM matches WHERE lost_report_id = ? AND found_report_id = ?')
    .get(lostWalletId, foundWalletId) as { id: string; overall_score: number } | undefined;

  if (walletMatch) {
    createNotification({
      reportId: lostWalletId,
      title: 'High-Compatibility Match Found',
      message: `[DEMO] Found Dark Leather Bi-fold Wallet scored ${walletMatch.overall_score}/100 against your lost wallet.`,
      type: 'high_compatibility_match',
      relatedEntityType: 'match',
      relatedEntityId: walletMatch.id
    });
  }
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  const db = getDb();
  runMigrations(db);
  seedDemoDataIfEmpty()
    .then(() => {
      console.info('[Seed] Demo dataset ready.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}
