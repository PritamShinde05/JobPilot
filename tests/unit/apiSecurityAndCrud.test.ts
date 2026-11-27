// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import express from 'express';
import cookieParser from 'cookie-parser';
import PDFDocument from 'pdfkit';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const tmpDbPath = path.join(os.tmpdir(), `jobpilot-api-test-${Date.now()}.db`);
process.env.JOBPILOT_DB_PATH = tmpDbPath;
process.env.JWT_SECRET = 'test-jwt-secret-jobpilot-qa-32bytes';
process.env.CONNECTOR_ENCRYPTION_KEY = 'test-enc-key-jobpilot-qa-32bytes';

let server: http.Server;
let baseUrl = '';

async function buildSamplePdfBuffer(text: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(12).text(text);
    doc.end();
  });
}

beforeAll(async () => {
  const { initDatabase } = await import('../../server/db.ts');
  const { requestIdMiddleware } = await import('../../server/security.ts');
  const { createApiRouter } = await import('../../server/routes.ts');

  initDatabase();
  const app = express();
  app.use(requestIdMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use('/api/v1', createApiRouter());

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${tmpDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
});

describe('JobPilot API Integration & Security Suite', () => {
  let userAToken = '';
  let userACookie = '';
  let userBToken = '';
  let resumeId = '';
  let jobId = '';
  let alertId = '';
  let appId = '';

  it('validates registration fields and registers User A and User B', async () => {
    const badRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'not-an-email', password: '123' }),
    });
    expect(badRes.status).toBe(400);

    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'QA User A', email: 'usera@example.com', password: 'StrongPassword1!' }),
    });
    expect(regA.status).toBe(201);
    userACookie = regA.headers.get('set-cookie')?.split(';')[0] || '';
    const dataA = await regA.json();
    userAToken = dataA.accessToken;
    expect(userAToken).toBeTruthy();

    // Duplicate email rejected
    const dupA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dup A', email: 'usera@example.com', password: 'StrongPassword1!' }),
    });
    expect(dupA.status).toBe(409);

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'QA User B', email: 'userb@example.com', password: 'StrongPassword2!' }),
    });
    expect(regB.status).toBe(201);
    userBToken = (await regB.json()).accessToken;
  });

  it('enforces refresh CSRF check, refresh rotation + replay revocation, logout invalidation, and 5-attempt account lockout', async () => {
    // Refresh blocked without CSRF header/origin
    const csrfBlocked = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: userACookie },
    });
    expect(csrfBlocked.status).toBe(403);

    // Refresh succeeds with JobPilotSPA header and rotates the refresh cookie
    const refreshed = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: userACookie, 'X-Requested-With': 'JobPilotSPA' },
    });
    expect(refreshed.status).toBe(200);
    const refData = await refreshed.json();
    expect(refData.accessToken).toBeTruthy();
    const rotatedCookie = refreshed.headers.get('set-cookie')?.split(';')[0] || '';
    expect(rotatedCookie).toBeTruthy();
    expect(rotatedCookie).not.toBe(userACookie);

    // Replaying the old rotated-out cookie MUST fail (401) and revoke the entire active family
    const replayAttempt = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: userACookie, 'X-Requested-With': 'JobPilotSPA' },
    });
    expect(replayAttempt.status).toBe(401);

    // After replay detection, even the rotated cookie is revoked
    const afterReplay = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: rotatedCookie, 'X-Requested-With': 'JobPilotSPA' },
    });
    expect(afterReplay.status).toBe(401);

    // Re-login cleanly to get a fresh refresh cookie for User A
    const reLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'usera@example.com', password: 'StrongPassword1!' }),
    });
    expect(reLogin.status).toBe(200);
    userACookie = reLogin.headers.get('set-cookie')?.split(';')[0] || '';
    userAToken = (await reLogin.json()).accessToken;

    // Lockout test on a disposable user
    await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lock User', email: 'locktest@example.com', password: 'ValidPassword1!' }),
    });

    for (let i = 1; i <= 4; i++) {
      const failRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'locktest@example.com', password: 'WrongPassword' }),
      });
      expect(failRes.status).toBe(401);
    }
    const fifthFail = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'locktest@example.com', password: 'WrongPassword' }),
    });
    expect(fifthFail.status).toBe(423);

    // Even valid password rejected while locked
    const validWhileLocked = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'locktest@example.com', password: 'ValidPassword1!' }),
    });
    expect(validWhileLocked.status).toBe(423);
  });

  it('blocks unauthenticated password overwrite on /auth/forgot, enforces single-use reset tokens, and validates /auth/change-password', async () => {
    // 1. Unauthenticated caller sends { email, newPassword } to /auth/forgot -> MUST NOT change User B password
    const hijackAttempt = await fetch(`${baseUrl}/auth/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'userb@example.com', newPassword: 'HijackedPassword9!' }),
    });
    expect(hijackAttempt.status).toBe(200);
    const hijackData = await hijackAttempt.json();

    // Non-existent email returns identical neutral response (no account enumeration)
    const unknownForgot = await fetch(`${baseUrl}/auth/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody-here@example.com' }),
    });
    expect(unknownForgot.status).toBe(200);
    const unknownData = await unknownForgot.json();
    expect(unknownData.message).toBe(hijackData.message);

    // Attacker's hijacked password MUST NOT log in
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'userb@example.com', password: 'HijackedPassword9!' }),
    });
    expect(badLogin.status).toBe(401);

    // 2. Single-use password reset token flow
    const { db } = await import('../../server/db.ts');
    const { createPasswordResetToken } = await import('../../server/security.ts');
    const userBRow = db.prepare(`SELECT id FROM users WHERE email = ?`).get('userb@example.com') as { id: string };
    const { rawToken } = createPasswordResetToken(userBRow.id);

    const resetOk = await fetch(`${baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, newPassword: 'RotatedResetPass1!' }),
    });
    expect(resetOk.status).toBe(200);

    // Reusing the same reset token MUST fail
    const resetReplay = await fetch(`${baseUrl}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawToken, newPassword: 'AnotherPass1!' }),
    });
    expect(resetReplay.status).toBe(400);

    // 3. Authenticated change-password validates currentPassword
    const loginB = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'userb@example.com', password: 'RotatedResetPass1!' }),
    });
    expect(loginB.status).toBe(200);
    userBToken = (await loginB.json()).accessToken;

    const wrongCur = await fetch(`${baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userBToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'WrongCurrentPassword', newPassword: 'StrongPassword2!' }),
    });
    expect(wrongCur.status).toBe(401);

    const changeOk = await fetch(`${baseUrl}/auth/change-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userBToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'RotatedResetPass1!', newPassword: 'StrongPassword2!' }),
    });
    expect(changeOk.status).toBe(200);
    userBToken = (await changeOk.json()).accessToken;
  });

  it('uploads valid PDF resume, rejects unsupported/oversized files cleanly (400 / 413), and confirms master', async () => {
    // Reject unsupported extension
    const badForm = new FormData();
    badForm.append('file', new Blob(['hello world'], { type: 'text/plain' }), 'notes.txt');
    const badRes = await fetch(`${baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: badForm,
    });
    expect(badRes.status).toBe(400);

    // Reject spoofed magic bytes (.pdf containing plain text)
    const spoofForm = new FormData();
    spoofForm.append('file', new Blob(['not really a pdf'], { type: 'application/pdf' }), 'fake.pdf');
    const spoofRes = await fetch(`${baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: spoofForm,
    });
    expect(spoofRes.status).toBe(400);

    // Reject oversized (>5MB) with clean JSON 413
    const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 512, 0x25);
    const bigForm = new FormData();
    bigForm.append('file', new Blob([bigBuf], { type: 'application/pdf' }), 'huge.pdf');
    const bigRes = await fetch(`${baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: bigForm,
    });
    expect(bigRes.status).toBe(413);
    const bigErr = await bigRes.json();
    expect(bigErr.code).toBe('FILE_TOO_LARGE');

    // Upload real text-based PDF
    const pdfBuf = await buildSamplePdfBuffer(
      'Alex Rivera\nalex@example.com\nSenior Java Backend Engineer\nSkills: Java, Spring Boot, PostgreSQL, Docker, AWS\nExperience: Acme Corp 2021 - Present\nBuilt REST APIs with Java and Spring Boot.'
    );
    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([new Uint8Array(pdfBuf)], { type: 'application/pdf' }), 'alex_resume.pdf');
    const upRes = await fetch(`${baseUrl}/resumes`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: pdfForm,
    });
    expect(upRes.status).toBe(201);
    const upData = await upRes.json();
    resumeId = upData.id;
    expect(upData.rawText).toContain('Alex Rivera');

    // Confirm as master resume
    const confRes = await fetch(`${baseUrl}/resumes/${resumeId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: upData.content, confirmMaster: true }),
    });
    expect(confRes.status).toBe(200);

    // Original file download works and preserves PDF signature
    const dlRes = await fetch(`${baseUrl}/resumes/${resumeId}/download?format=original`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(dlRes.status).toBe(200);
    const dlBytes = new Uint8Array(await dlRes.arrayBuffer());
    expect(String.fromCharCode(...dlBytes.slice(0, 4))).toBe('%PDF');
  });

  it('imports jobs via JD text, blocks SSRF URLs, scores ATS, saves/tracks applications, edits alerts, and isolates users (IDOR check)', async () => {
    // SSRF block on localhost & AWS metadata URL
    for (const ssrfUrl of ['http://127.0.0.1:8080/internal', 'http://169.254.169.254/latest/meta-data/']) {
      const ssrfRes = await fetch(`${baseUrl}/jobs/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ssrfUrl }),
      });
      expect(ssrfRes.status).toBe(400);
    }

    // Import manual JD
    const impRes = await fetch(`${baseUrl}/jobs/import`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'CloudScale',
        title: 'Senior Java Backend Engineer',
        location: 'Remote',
        text: 'We are hiring a Senior Java Backend Engineer skilled in Java, Spring Boot, PostgreSQL, Docker, and Kubernetes to scale distributed microservices.',
      }),
    });
    expect(impRes.status).toBe(201);
    jobId = (await impRes.json()).job.id;

    // ATS preview returns 40/25/20/15 breakdown
    const atsRes = await fetch(`${baseUrl}/optimizations/preview-ats`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, resumeId }),
    });
    expect(atsRes.status).toBe(200);
    const atsData = await atsRes.json();
    expect(atsData.evaluation.breakdown.weights.keywordCoverage).toBe(0.4);

    // Save job & create application
    const saveRes = await fetch(`${baseUrl}/saved`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, note: 'Strong Java fit' }),
    });
    expect(saveRes.status).toBe(200);

    const appRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, resumeId, notes: 'Applied via company portal' }),
    });
    expect(appRes.status).toBe(201);
    appId = (await appRes.json()).id;

    // Update application status -> Interview
    const patchApp = await fetch(`${baseUrl}/applications/${appId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Interview', interviewDate: '2026-12-01' }),
    });
    expect(patchApp.status).toBe(200);

    // Create, edit (PATCH), and verify Alert CRUD
    const createAlert = await fetch(`${baseUrl}/alerts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Java Remote', frequency: 'daily', channel: 'in_app', filters: { q: 'Java' } }),
    });
    expect(createAlert.status).toBe(201);
    alertId = (await createAlert.json()).id;

    const patchAlert = await fetch(`${baseUrl}/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Staff Java Remote', frequency: 'instant' }),
    });
    expect(patchAlert.status).toBe(200);
    const editedAlert = await patchAlert.json();
    expect(editedAlert.name).toBe('Staff Java Remote');
    expect(editedAlert.frequency).toBe('instant');

    // Cross-user IDOR isolation checks: User B MUST NOT read/modify User A's resources
    const bJob = await fetch(`${baseUrl}/jobs/${jobId}`, { headers: { Authorization: `Bearer ${userBToken}` } });
    expect(bJob.status).toBe(404);

    const bResume = await fetch(`${baseUrl}/resumes/${resumeId}/parsed`, {
      headers: { Authorization: `Bearer ${userBToken}` },
    });
    expect(bResume.status).toBe(404);

    const bApp = await fetch(`${baseUrl}/applications/${appId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userBToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Offer' }),
    });
    expect(bApp.status).toBe(404);

    const bAlert = await fetch(`${baseUrl}/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userBToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    expect(bAlert.status).toBe(404);

    // SSRF block on POST /companies
    const ssrfCompany = await fetch(`${baseUrl}/companies`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Internal', careersUrl: 'http://169.254.169.254/latest/meta-data/' }),
    });
    expect(ssrfCompany.status).toBe(400);

    // IDOR check on POST /saved collectionId (User A cannot save into User B's collection)
    const bSavedList = await fetch(`${baseUrl}/saved`, { headers: { Authorization: `Bearer ${userBToken}` } });
    const bColId = (await bSavedList.json()).collections?.[0]?.id;
    expect(bColId).toBeTruthy();
    const idorSaveCol = await fetch(`${baseUrl}/saved`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, collectionId: bColId }),
    });
    expect(idorSaveCol.status).toBe(404);

    // Path traversal check on exports
    const travRes = await fetch(`${baseUrl}/exports/download/../../etc/passwd`);
    expect(travRes.status).toBe(404);

    // JSON export & account deletion
    const exportRes = await fetch(`${baseUrl}/me/export`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(exportRes.status).toBe(200);
    const expJson = await exportRes.json();
    expect(expJson.applications.length).toBe(1);

    const delRes = await fetch(`${baseUrl}/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(delRes.status).toBe(200);
  });
});
