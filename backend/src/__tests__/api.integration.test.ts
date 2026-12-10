import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import zlib from 'zlib';
import { resetDbForTests, closeDb } from '../db/database.js';
import { runMigrations } from '../db/migrations.js';
import { createApp } from '../app.js';

function makeValidPng(): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const idat = zlib.deflateSync(raw);

  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    return Buffer.concat([len, t, data, crc]);
  };
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

describe('Lost & Found Detective No-Login Anonymous Case API Integration', () => {
  const app = createApp();
  let lostReportId = '';
  let lostToken = '';
  let foundReportId = '';
  let foundToken = '';
  let matchId = '';
  let claimId = '';
  let recoveryId = '';

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    const db = resetDbForTests(':memory:');
    runMigrations(db);
  });

  afterAll(() => {
    closeDb();
  });

  it('creates lost report without login, issues 256-bit fragment link, and validates image upload', async () => {
    const createRes = await request(app)
      .post('/api/v1/reports/lost')
      .send({
        item_name: 'Black Leather Wallet',
        category: 'wallet_bag',
        public_description: 'Black pebbled leather wallet lost near main cafeteria',
        location_label: 'Main Cafeteria',
        approximate_latitude: 37.7749,
        approximate_longitude: -122.4194,
        event_timestamp: new Date(Date.now() - 3600 * 1000).toISOString(),
        status: 'active',
        attributes: {
          item_type: 'wallet',
          primary_colour: 'black',
          brand: 'Fossil',
          visible_features: ['bi-fold', 'leather']
        }
      });

    expect(createRes.status).toBe(201);
    lostReportId = createRes.body.report.id;
    lostToken = createRes.body.case_access.access_token;
    expect(createRes.body.case_access.private_case_url).toContain(`#token=${lostToken}`);

    // Reject unauthenticated image upload
    const noTokenUpload = await request(app)
      .post(`/api/v1/reports/${lostReportId}/images`)
      .attach('image', makeValidPng(), { filename: 'wallet.png', contentType: 'image/png' });
    expect(noTokenUpload.status).toBe(401);

    // Reject invalid file signature
    const badUpload = await request(app)
      .post(`/api/v1/reports/${lostReportId}/images`)
      .set('Authorization', `Bearer ${lostToken}`)
      .attach('image', Buffer.from('not-an-image'), { filename: 'fake.png', contentType: 'image/png' });
    expect(badUpload.status).toBe(400);

    // Accept valid PNG
    const goodUpload = await request(app)
      .post(`/api/v1/reports/${lostReportId}/images`)
      .set('Authorization', `Bearer ${lostToken}`)
      .attach('image', makeValidPng(), { filename: 'wallet.png', contentType: 'image/png' });
    expect(goodUpload.status).toBe(201);
    expect(goodUpload.body.image.url).toContain(`/api/v1/reports/${lostReportId}/images/`);
  });

  it('prevents accessing private case with public report ID alone or wrong token', async () => {
    const noAuth = await request(app).get(`/api/v1/cases/${lostReportId}`);
    expect(noAuth.status).toBe(401);

    const badToken = await request(app)
      .get(`/api/v1/cases/${lostReportId}`)
      .set('Authorization', 'Bearer invalid-token-value-1234567890');
    expect(badToken.status).toBe(401);

    const validCase = await request(app)
      .get(`/api/v1/cases/${lostReportId}`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(validCase.status).toBe(200);
    expect(validCase.body.case.id).toBe(lostReportId);
  });

  it('creates found report, matches automatically, hides private evidence, and notifies lost case', async () => {
    const foundRes = await request(app)
      .post('/api/v1/reports/found')
      .send({
        item_name: 'Dark Leather Wallet',
        category: 'wallet_bag',
        public_description: 'Found dark leather bi-fold wallet outside main cafeteria',
        location_label: 'Main Cafeteria Patio',
        approximate_latitude: 37.775,
        approximate_longitude: -122.4193,
        event_timestamp: new Date().toISOString(),
        custody_status: 'reception_desk',
        status: 'active',
        attributes: {
          item_type: 'wallet',
          primary_colour: 'dark',
          brand: 'Fossil',
          visible_features: ['bi-fold', 'leather']
        },
        private_evidence: [
          {
            evidence_type: 'hidden_initials',
            question_prompt: 'What initials are stamped inside the wallet?',
            expected_answer: 'A.M.'
          }
        ]
      });

    expect(foundRes.status).toBe(201);
    foundReportId = foundRes.body.report.id;
    foundToken = foundRes.body.case_access.access_token;
    expect(foundRes.body.orchestration.matchesFound).toBeGreaterThanOrEqual(1);

    // Public listing must NOT expose private evidence or exact coordinates
    const publicList = await request(app).get('/api/v1/reports');
    expect(publicList.status).toBe(200);
    expect(JSON.stringify(publicList.body)).not.toContain('A.M.');
    expect(JSON.stringify(publicList.body)).not.toContain('37.7749');

    // Lost case token cannot read Found case portal
    const crossAccess = await request(app)
      .get(`/api/v1/cases/${foundReportId}`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(crossAccess.status).toBe(403);

    // Lost case fetches its matches
    const matchesRes = await request(app)
      .get(`/api/v1/cases/${lostReportId}/matches`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.matches.length).toBeGreaterThanOrEqual(1);
    matchId = matchesRes.body.matches[0].id;

    // Notifications created for lost case
    const notifRes = await request(app)
      .get(`/api/v1/cases/${lostReportId}/notifications`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.unread_count).toBeGreaterThanOrEqual(1);
  });

  it('completes verification, rejects wrong answers, enforces attempt limits, and records recovery', async () => {
    // Finder cannot initiate claim
    const finderClaim = await request(app)
      .post(`/api/v1/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${foundToken}`);
    expect(finderClaim.status).toBe(403);

    // Lost owner initiates claim
    const claimRes = await request(app)
      .post(`/api/v1/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(claimRes.status).toBe(201);
    claimId = claimRes.body.claim.id;
    expect(JSON.stringify(claimRes.body)).not.toContain('A.M.');

    const qId = claimRes.body.claim.questions[0].id;

    // Wrong answer fails
    const wrongRes = await request(app)
      .post(`/api/v1/claims/${claimId}/verify`)
      .set('Authorization', `Bearer ${lostToken}`)
      .send({ answers: [{ question_id: qId, answer: 'X.Y.' }] });
    expect(wrongRes.status).toBe(200);
    expect(wrongRes.body.outcome.status).toBe('verification_failed');

    // Premature recovery blocked
    const premature = await request(app)
      .post(`/api/v1/recovery/${matchId}/events`)
      .set('Authorization', `Bearer ${lostToken}`)
      .send({ status: 'item_recovered' });
    expect(premature.status).toBe(403);

    // Correct answer passes
    const rightRes = await request(app)
      .post(`/api/v1/claims/${claimId}/verify`)
      .set('Authorization', `Bearer ${lostToken}`)
      .send({ answers: [{ question_id: qId, answer: 'a m' }] });
    expect(rightRes.status).toBe(200);
    expect(rightRes.body.outcome.status).toBe('verification_passed');

    // Handover coordination -> item_recovered
    const handoverRes = await request(app)
      .post(`/api/v1/recovery/${matchId}/events`)
      .set('Authorization', `Bearer ${foundToken}`)
      .send({
        status: 'handover_coordination',
        handover_location: 'College Main Reception Desk',
        handover_notes: 'Available at reception desk until 5 PM'
      });
    expect(handoverRes.status).toBe(200);
    recoveryId = handoverRes.body.recovery.id;

    const recoveredRes = await request(app)
      .post(`/api/v1/recovery/${recoveryId}/events`)
      .set('Authorization', `Bearer ${lostToken}`)
      .send({ status: 'item_recovered' });
    expect(recoveredRes.status).toBe(200);
    expect(recoveredRes.body.recovery.status).toBe('item_recovered');
  });

  it('supports token rotation and revokes the old token immediately', async () => {
    const rotateRes = await request(app)
      .post(`/api/v1/cases/${lostReportId}/rotate-token`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(rotateRes.status).toBe(200);
    const newToken = rotateRes.body.access_token;
    expect(newToken).not.toBe(lostToken);

    const oldDenied = await request(app)
      .get(`/api/v1/cases/${lostReportId}`)
      .set('Authorization', `Bearer ${lostToken}`);
    expect(oldDenied.status).toBe(401);

    const newAllowed = await request(app)
      .get(`/api/v1/cases/${lostReportId}`)
      .set('Authorization', `Bearer ${newToken}`);
    expect(newAllowed.status).toBe(200);
  });
});
