import { Router, type Response } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, seedUserDefaults } from './db.ts';
import {
  type AuthedRequest,
  hashPassword,
  verifyPassword,
  signAccessToken,
  issueRefreshToken,
  clearRefreshCookie,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  isSmtpConfigured,
  createPasswordResetToken,
  consumePasswordResetToken,
  sendPasswordResetEmail,
  validateSafeOutboundUrl,
  requireAuth,
  verifyCsrfForCookieRoute,
  rateLimit,
  encryptSecret,
  REFRESH_COOKIE_NAME,
} from './security.ts';
import {
  evaluateAtsScore,
  validateOptimizedDraftAgainstMaster,
  type StructuredResume,
  type JobForScoring,
} from './atsEngine.ts';
import {
  parseResumeWithAi,
  summarizeAndExtractJobWithAi,
  rewriteResumeWithAi,
  buildDeterministicChanges,
} from './aiService.ts';
import {
  RESUMES_DIR,
  EXPORTS_DIR,
  resolveConfinedPath,
  validateMagicBytes,
  extractTextFromUploadedResume,
  heuristicParseResumeText,
  generateTextPdfBuffer,
  generateDocxBuffer,
  verifyExportReadback,
  type ResumeTemplate,
} from './resumeFiles.ts';
import {
  detectAtsFromUrl,
  runSourceIngestion,
  importManualJob,
} from './ingestion.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max per PRD
});

function apiError(res: Response, status: number, code: string, message: string, field: string | null = null, requestId?: string) {
  return res.status(status).json({ code, message, field, requestId: requestId || null });
}

function hydrateJobRow(row: any, userId: string) {
  const sources = db
    .prepare(`SELECT source_name, source_job_id, url, seen_at FROM job_sources WHERE job_id = ?`)
    .all(row.id) as any[];
  const userState = db
    .prepare(`SELECT state, collection_id, note FROM job_user_state WHERE user_id = ? AND job_id = ?`)
    .get(userId, row.id) as { state: string; collection_id: string | null; note: string } | undefined;
  const opt = db
    .prepare(`SELECT id, status, score_after FROM optimizations WHERE user_id = ? AND job_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(userId, row.id) as { id: string; status: string; score_after: number } | undefined;
  const app = db
    .prepare(`SELECT id, status FROM applications WHERE user_id = ? AND job_id = ? ORDER BY applied_at DESC LIMIT 1`)
    .get(userId, row.id) as { id: string; status: string } | undefined;

  return {
    id: row.id,
    companyId: row.company_id,
    companyName: row.company_name,
    companyType: row.company_type,
    title: row.title,
    location: row.location,
    city: row.city,
    state: row.state,
    country: row.country,
    workMode: row.work_mode,
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    expMin: row.exp_min,
    expMax: row.exp_max,
    education: row.education,
    descriptionText: row.description_text,
    aiSummary: row.ai_summary,
    skills: JSON.parse(row.skills_json || '[]'),
    requiredSkills: JSON.parse(row.required_skills_json || '[]'),
    preferredSkills: JSON.parse(row.preferred_skills_json || '[]'),
    responsibilities: JSON.parse(row.responsibilities_json || '[]'),
    postedAt: row.posted_at,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    status: row.status,
    matchScore: row.match_score,
    sources,
    userState: userState || null,
    optimization: opt || null,
    application: app || null,
  };
}

export function createApiRouter(): Router {
  const router = Router();

  // ============================================================================
  // 1. AUTHENTICATION ROUTES
  // ============================================================================
  router.post('/auth/register', rateLimit(15, 60_000), async (req: AuthedRequest, res) => {
    try {
      const { name, email, password } = req.body || {};
      if (!name || String(name).trim().length < 2) {
        return apiError(res, 400, 'VALIDATION_ERROR', 'Name must be at least 2 characters.', 'name', req.requestId);
      }
      const normEmail = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
        return apiError(res, 400, 'VALIDATION_ERROR', 'Enter a valid email address.', 'email', req.requestId);
      }
      if (!password || String(password).length < 8) {
        return apiError(res, 400, 'VALIDATION_ERROR', 'Password must be at least 8 characters.', 'password', req.requestId);
      }

      const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(normEmail);
      if (existing) {
        return apiError(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.', 'email', req.requestId);
      }

      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(String(password));
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO users (id, email, password_hash, name, onboarding_done, created_at)
        VALUES (?, ?, ?, ?, 0, ?)
      `).run(userId, normEmail, passwordHash, String(name).trim(), now);

      seedUserDefaults(userId);

      const authUser = { id: userId, email: normEmail, name: String(name).trim(), onboardingDone: false };
      const accessToken = signAccessToken(authUser);
      issueRefreshToken(userId, res, req);

      return res.status(201).json({ accessToken, user: authUser });
    } catch (err: any) {
      return apiError(res, 500, 'REGISTER_FAILED', err?.message || 'Registration failed', null, req.requestId);
    }
  });

  router.post('/auth/login', rateLimit(20, 60_000), async (req: AuthedRequest, res) => {
    try {
      const { email, password } = req.body || {};
      const normEmail = String(email || '').trim().toLowerCase();
      if (!normEmail || !password) {
        return apiError(res, 400, 'VALIDATION_ERROR', 'Email and password are required.', 'email', req.requestId);
      }

      const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(normEmail) as any;
      if (!user) {
        return apiError(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.', 'password', req.requestId);
      }

      if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
        const minsLeft = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
        return apiError(
          res,
          423,
          'ACCOUNT_LOCKED',
          `Account locked after 5 failed attempts. Try again in ${minsLeft} minute(s).`,
          'password',
          req.requestId
        );
      }

      const valid = await verifyPassword(String(password), user.password_hash);
      if (!valid) {
        const attempts = (user.failed_login_attempts || 0) + 1;
        const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
        db.prepare(`UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?`).run(
          attempts,
          lockUntil,
          user.id
        );
        if (lockUntil) {
          return apiError(
            res,
            423,
            'ACCOUNT_LOCKED',
            'Account locked for 15 minutes after 5 failed login attempts.',
            'password',
            req.requestId
          );
        }
        return apiError(
          res,
          401,
          'INVALID_CREDENTIALS',
          `Incorrect email or password. ${5 - attempts} attempt(s) remaining before lockout.`,
          'password',
          req.requestId
        );
      }

      db.prepare(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?`).run(user.id);
      const authUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        onboardingDone: Boolean(user.onboarding_done),
      };
      const accessToken = signAccessToken(authUser);
      issueRefreshToken(user.id, res, req);

      return res.json({ accessToken, user: authUser });
    } catch (err: any) {
      return apiError(res, 500, 'LOGIN_FAILED', err?.message || 'Login failed', null, req.requestId);
    }
  });

  router.post('/auth/refresh', (req: AuthedRequest, res) => {
    if (!verifyCsrfForCookieRoute(req)) {
      return apiError(res, 403, 'CSRF_BLOCKED', 'Cross-site refresh request blocked.', null, req.requestId);
    }
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawToken) {
      return apiError(res, 401, 'NO_REFRESH_TOKEN', 'No active session found.', null, req.requestId);
    }
    const rotated = rotateRefreshToken(String(rawToken), res, req);
    if (rotated.status !== 'ok') {
      clearRefreshCookie(res, req);
      const code = rotated.status === 'reused' ? 'REFRESH_TOKEN_REUSED' : 'INVALID_REFRESH_TOKEN';
      return apiError(res, 401, code, 'Session expired. Please sign in again.', null, req.requestId);
    }
    const user = db.prepare(`SELECT id, email, name, onboarding_done FROM users WHERE id = ?`).get(rotated.userId) as any;
    if (!user) {
      clearRefreshCookie(res, req);
      return apiError(res, 401, 'USER_NOT_FOUND', 'Account not found.', null, req.requestId);
    }
    const authUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      onboardingDone: Boolean(user.onboarding_done),
    };
    const accessToken = signAccessToken(authUser);
    return res.json({ accessToken, user: authUser });
  });

  router.post('/auth/logout', (req: AuthedRequest, res) => {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawToken) revokeRefreshToken(String(rawToken));
    clearRefreshCookie(res, req);
    return res.json({ ok: true });
  });

  router.post('/auth/forgot', rateLimit(10, 60_000), async (req: AuthedRequest, res) => {
    const { email } = req.body || {};
    const normEmail = String(email || '').trim().toLowerCase();
    if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'A valid email address is required.', 'email', req.requestId);
    }

    const smtpReady = isSmtpConfigured();
    if (smtpReady) {
      const user = db.prepare(`SELECT id, email FROM users WHERE email = ?`).get(normEmail) as
        | { id: string; email: string }
        | undefined;
      if (user) {
        const { rawToken } = createPasswordResetToken(user.id);
        const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
        const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
        await sendPasswordResetEmail(user.email, resetUrl).catch(() => {});
      }
    }

    return res.json({
      message: smtpReady
        ? 'If an account matches that email, password reset instructions have been sent.'
        : 'Email delivery (SMTP) is not configured on this server. Configure SMTP_HOST to send reset links, or sign in to change your password in Settings.',
      smtpConfigured: smtpReady,
    });
  });

  router.post('/auth/reset-password', rateLimit(10, 60_000), async (req: AuthedRequest, res) => {
    const { token, newPassword } = req.body || {};
    if (!token || typeof token !== 'string' || token.trim().length < 20) {
      return apiError(res, 400, 'INVALID_RESET_TOKEN', 'A valid password reset token is required.', 'token', req.requestId);
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'New password must be 8–128 characters.', 'newPassword', req.requestId);
    }

    const consumed = consumePasswordResetToken(token);
    if (!consumed) {
      return apiError(res, 400, 'INVALID_RESET_TOKEN', 'Reset token is invalid, expired, or has already been used.', 'token', req.requestId);
    }

    const hash = await hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?`).run(
      hash,
      consumed.userId
    );
    revokeAllUserRefreshTokens(consumed.userId);
    clearRefreshCookie(res, req);

    return res.json({ ok: true, message: 'Password updated successfully. You can sign in now.' });
  });

  router.post('/auth/change-password', requireAuth, rateLimit(10, 60_000), async (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof currentPassword !== 'string') {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Current password is required.', 'currentPassword', req.requestId);
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'New password must be 8–128 characters.', 'newPassword', req.requestId);
    }

    const user = db.prepare(`SELECT id, email, name, onboarding_done, password_hash FROM users WHERE id = ?`).get(req.user!.id) as any;
    if (!user) {
      return apiError(res, 404, 'USER_NOT_FOUND', 'User not found.', null, req.requestId);
    }
    const valid = await verifyPassword(currentPassword, user.password_hash);
    if (!valid) {
      return apiError(res, 401, 'INVALID_CREDENTIALS', 'Current password is incorrect.', 'currentPassword', req.requestId);
    }

    const hash = await hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?`).run(hash, user.id);
    revokeAllUserRefreshTokens(user.id);

    const authUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      onboardingDone: Boolean(user.onboarding_done),
    };
    const accessToken = signAccessToken(authUser);
    issueRefreshToken(user.id, res, req);

    return res.json({ ok: true, accessToken, user: authUser, message: 'Password updated successfully.' });
  });

  // ============================================================================
  // 2. PROFILE & PREFERENCES (/me)
  // ============================================================================
  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db.prepare(`SELECT id, email, name, onboarding_done, ai_settings_json, notification_settings_json, created_at FROM users WHERE id = ?`).get(req.user!.id) as any;
    const prefs = db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(req.user!.id) as any;

    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      onboardingDone: Boolean(user.onboarding_done),
      aiSettings: JSON.parse(user.ai_settings_json || '{}'),
      notificationSettings: JSON.parse(user.notification_settings_json || '{}'),
      createdAt: user.created_at,
      preferences: prefs
        ? {
            roles: JSON.parse(prefs.roles_json || '[]'),
            seniority: prefs.seniority,
            skills: JSON.parse(prefs.skills_json || '[]'),
            locations: JSON.parse(prefs.locations_json || '[]'),
            salaryMin: prefs.salary_min,
            expYears: prefs.exp_years,
            noticePeriod: prefs.notice_period,
            companyTypes: JSON.parse(prefs.company_types_json || '[]'),
            workMode: prefs.work_mode,
          }
        : null,
    });
  });

  router.put('/me', requireAuth, (req: AuthedRequest, res) => {
    const { name, aiSettings, notificationSettings } = req.body || {};
    const current = db.prepare(`SELECT name, ai_settings_json, notification_settings_json FROM users WHERE id = ?`).get(req.user!.id) as any;

    const nextName = name ? String(name).trim() : current.name;
    const nextAi = aiSettings ? JSON.stringify(aiSettings) : current.ai_settings_json;
    const nextNotif = notificationSettings ? JSON.stringify(notificationSettings) : current.notification_settings_json;

    db.prepare(`UPDATE users SET name = ?, ai_settings_json = ?, notification_settings_json = ? WHERE id = ?`).run(
      nextName,
      nextAi,
      nextNotif,
      req.user!.id
    );
    return res.json({ ok: true, name: nextName });
  });

  router.put('/me/preferences', requireAuth, (req: AuthedRequest, res) => {
    const p = req.body || {};
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO user_preferences (user_id, roles_json, seniority, skills_json, locations_json, salary_min, exp_years, notice_period, company_types_json, work_mode, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        roles_json = excluded.roles_json,
        seniority = excluded.seniority,
        skills_json = excluded.skills_json,
        locations_json = excluded.locations_json,
        salary_min = excluded.salary_min,
        exp_years = excluded.exp_years,
        notice_period = excluded.notice_period,
        company_types_json = excluded.company_types_json,
        work_mode = excluded.work_mode,
        updated_at = excluded.updated_at
    `).run(
      req.user!.id,
      JSON.stringify(Array.isArray(p.roles) ? p.roles : []),
      String(p.seniority || 'Mid-Senior'),
      JSON.stringify(Array.isArray(p.skills) ? p.skills : []),
      JSON.stringify(Array.isArray(p.locations) ? p.locations : []),
      Number(p.salaryMin || 0),
      Number(p.expYears ?? 3),
      String(p.noticePeriod || '30 days'),
      JSON.stringify(Array.isArray(p.companyTypes) ? p.companyTypes : []),
      String(p.workMode || 'any'),
      now
    );

    if (p.completeOnboarding) {
      db.prepare(`UPDATE users SET onboarding_done = 1 WHERE id = ?`).run(req.user!.id);
    }
    return res.json({ ok: true });
  });

  router.post('/me/export', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const payload = {
      exportedAt: new Date().toISOString(),
      user: db.prepare(`SELECT id, email, name, onboarding_done, ai_settings_json, notification_settings_json, created_at FROM users WHERE id = ?`).get(userId),
      preferences: db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId),
      resumes: db.prepare(`SELECT id, kind, parent_id, job_id, name, original_filename, content_json, ats_score, created_at FROM resumes WHERE user_id = ?`).all(userId),
      companies: db.prepare(`SELECT * FROM companies WHERE user_id = ?`).all(userId),
      savedJobs: db.prepare(`SELECT * FROM job_user_state WHERE user_id = ?`).all(userId),
      applications: db.prepare(`SELECT * FROM applications WHERE user_id = ?`).all(userId),
      alerts: db.prepare(`SELECT * FROM alerts WHERE user_id = ?`).all(userId),
    };
    res.setHeader('Content-Disposition', 'attachment; filename="jobpilot-data-export.json"');
    res.setHeader('Content-Type', 'application/json');
    return res.send(JSON.stringify(payload, null, 2));
  });

  router.delete('/me', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    // Remove stored resume files
    const files = db.prepare(`SELECT file_key FROM resumes WHERE user_id = ? AND file_key IS NOT NULL`).all(userId) as Array<{ file_key: string }>;
    for (const f of files) {
      try {
        const p = resolveConfinedPath(RESUMES_DIR, f.file_key);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore missing file
      }
    }
    db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
    clearRefreshCookie(res, req);
    return res.json({ ok: true });
  });

  // ============================================================================
  // 3. DASHBOARD (Screen 4)
  // ============================================================================
  router.get('/dashboard/summary', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const newToday = (
      db.prepare(`SELECT COUNT(*) as c FROM jobs WHERE user_id = ? AND status = 'active' AND first_seen_at >= ?`).get(userId, since24h) as { c: number }
    ).c;

    const matchingCount = (
      db.prepare(`SELECT COUNT(*) as c FROM jobs j LEFT JOIN job_user_state s ON s.job_id = j.id AND s.user_id = j.user_id WHERE j.user_id = ? AND j.status = 'active' AND j.match_score >= 65 AND COALESCE(s.state, '') != 'hidden'`).get(userId) as { c: number }
    ).c;

    const savedCount = (
      db.prepare(`SELECT COUNT(*) as c FROM job_user_state WHERE user_id = ? AND state = 'saved'`).get(userId) as { c: number }
    ).c;

    const activeAppsCount = (
      db.prepare(`SELECT COUNT(*) as c FROM applications WHERE user_id = ? AND status IN ('Applied', 'Screening', 'Interview', 'Offer')`).get(userId) as { c: number }
    ).c;

    const bestMatchRows = db
      .prepare(`
        SELECT j.* FROM jobs j
        LEFT JOIN job_user_state s ON s.job_id = j.id AND s.user_id = j.user_id
        WHERE j.user_id = ? AND j.status = 'active' AND COALESCE(s.state, '') != 'hidden'
        ORDER BY j.match_score DESC, j.posted_at DESC
        LIMIT 6
      `)
      .all(userId) as any[];

    const watchedFreshRows = db
      .prepare(`
        SELECT j.* FROM jobs j
        INNER JOIN companies c ON c.id = j.company_id
        LEFT JOIN job_user_state s ON s.job_id = j.id AND s.user_id = j.user_id
        WHERE j.user_id = ? AND j.status = 'active' AND c.watch = 1 AND COALESCE(s.state, '') != 'hidden'
        ORDER BY j.first_seen_at DESC
        LIMIT 8
      `)
      .all(userId) as any[];

    const sources = db
      .prepare(`SELECT id, name, route, status, last_sync_at FROM sources WHERE user_id = ? ORDER BY name ASC`)
      .all(userId) as any[];

    const masterResume = db
      .prepare(`SELECT id, name FROM resumes WHERE user_id = ? AND kind = 'master' ORDER BY created_at DESC LIMIT 1`)
      .get(userId) as any;

    return res.json({
      counters: {
        newToday,
        matchingPreferences: matchingCount,
        savedJobs: savedCount,
        applicationsInProgress: activeAppsCount,
      },
      bestMatches: bestMatchRows.map((r) => hydrateJobRow(r, userId)),
      watchedFresh: watchedFreshRows.map((r) => hydrateJobRow(r, userId)),
      sources,
      hasMasterResume: Boolean(masterResume),
    });
  });

  // ============================================================================
  // 4. RESUMES (Screens 3 & 16)
  // ============================================================================
  router.post(
    '/resumes',
    requireAuth,
    (req: AuthedRequest, res, next) => {
      upload.single('file')(req, res, (err: any) => {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return apiError(res, 413, 'FILE_TOO_LARGE', 'Resume file exceeds the 5 MB limit.', 'file', req.requestId);
          }
          return apiError(res, 400, 'UPLOAD_ERROR', err.message || 'Invalid file upload.', 'file', req.requestId);
        }
        if (err) {
          return apiError(res, 400, 'UPLOAD_ERROR', err.message || 'Invalid file upload.', 'file', req.requestId);
        }
        next();
      });
    },
    async (req: AuthedRequest, res) => {
    try {
      const file = req.file;
      if (!file) {
        return apiError(res, 400, 'NO_FILE', 'Upload a .pdf or .docx resume file (up to 5 MB).', 'file', req.requestId);
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (ext !== '.pdf' && ext !== '.docx') {
        return apiError(res, 400, 'INVALID_FILE_TYPE', 'Only .pdf and .docx files are supported.', 'file', req.requestId);
      }

      if (!validateMagicBytes(file.buffer, ext)) {
        return apiError(res, 400, 'INVALID_FILE_SIGNATURE', 'File contents do not match a valid PDF or DOCX document.', 'file', req.requestId);
      }

      const rawText = await extractTextFromUploadedResume(file.buffer, ext);
      if (!rawText || rawText.length < 30) {
        return apiError(
          res,
          422,
          'UNREADABLE_RESUME',
          'No selectable text could be extracted from this file. Please upload a text-based PDF or DOCX (not a scanned image).',
          'file',
          req.requestId
        );
      }

      const fileKey = `${crypto.randomUUID()}${ext}`;
      const destPath = resolveConfinedPath(RESUMES_DIR, fileKey);
      fs.writeFileSync(destPath, file.buffer);

      let structured: StructuredResume;
      let parseMode = 'ai';
      try {
        structured = await parseResumeWithAi(rawText);
      } catch {
        parseMode = 'heuristic';
        structured = heuristicParseResumeText(rawText, req.user!.name, req.user!.email);
      }

      const resumeId = crypto.randomUUID();
      const now = new Date().toISOString();
      const kind = req.body?.kind === 'master' ? 'master' : 'draft';

      db.prepare(`
        INSERT INTO resumes (id, user_id, kind, name, file_key, original_filename, mime_type, content_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        resumeId,
        req.user!.id,
        kind,
        file.originalname.replace(/\.(pdf|docx)$/i, '') + (kind === 'draft' ? ' (Draft)' : ''),
        fileKey,
        file.originalname,
        file.mimetype,
        JSON.stringify(structured),
        now
      );

      return res.status(201).json({
        id: resumeId,
        parseMode,
        rawText,
        content: structured,
        originalFilename: file.originalname,
      });
    } catch (err: any) {
      return apiError(res, 500, 'RESUME_UPLOAD_FAILED', err?.message || 'Failed to process resume.', 'file', req.requestId);
    }
  });

  router.get('/resumes', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT r.*, j.title as job_title, j.company_name
        FROM resumes r
        LEFT JOIN jobs j ON j.id = r.job_id
        WHERE r.user_id = ?
        ORDER BY CASE WHEN r.kind = 'master' THEN 0 WHEN r.kind = 'optimized' THEN 1 ELSE 2 END, r.created_at DESC
      `)
      .all(req.user!.id) as any[];

    return res.json(
      rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        parentId: r.parent_id,
        jobId: r.job_id,
        jobTitle: r.job_title,
        companyName: r.company_name,
        name: r.name,
        originalFilename: r.original_filename,
        mimeType: r.mime_type,
        content: JSON.parse(r.content_json),
        atsScore: r.ats_score,
        createdAt: r.created_at,
      }))
    );
  });

  router.get('/resumes/:id/parsed', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', null, req.requestId);
    return res.json({
      id: row.id,
      kind: row.kind,
      name: row.name,
      originalFilename: row.original_filename,
      content: JSON.parse(row.content_json),
      atsScore: row.ats_score,
      createdAt: row.created_at,
    });
  });

  router.put('/resumes/:id', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', null, req.requestId);

    const { name, content, confirmMaster, keepOldVersions } = req.body || {};
    const nextName = name ? String(name).trim() : row.name;
    const nextContent = content ? JSON.stringify(content) : row.content_json;

    if (confirmMaster) {
      if (keepOldVersions === false) {
        const oldFiles = db
          .prepare(`SELECT file_key FROM resumes WHERE user_id = ? AND id != ? AND file_key IS NOT NULL`)
          .all(req.user!.id, row.id) as Array<{ file_key: string }>;
        for (const f of oldFiles) {
          try {
            const p = resolveConfinedPath(RESUMES_DIR, f.file_key);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // Ignore missing file
          }
        }
        db.prepare(`DELETE FROM resumes WHERE user_id = ? AND id != ?`).run(req.user!.id, row.id);
      } else {
        // Demote previous masters to optimized/archived version when replacing master
        db.prepare(`UPDATE resumes SET kind = 'optimized' WHERE user_id = ? AND kind = 'master' AND id != ?`).run(
          req.user!.id,
          row.id
        );
      }
      db.prepare(`UPDATE resumes SET kind = 'master', name = ?, content_json = ? WHERE id = ?`).run(
        nextName.replace(/ \(Draft\)$/, '') || 'Master Resume',
        nextContent,
        row.id
      );
      db.prepare(`UPDATE users SET onboarding_done = 1 WHERE id = ?`).run(req.user!.id);
    } else {
      db.prepare(`UPDATE resumes SET name = ?, content_json = ? WHERE id = ?`).run(nextName, nextContent, row.id);
    }

    return res.json({ ok: true, id: row.id });
  });

  router.post('/resumes/:id/duplicate', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', null, req.requestId);

    const newId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO resumes (id, user_id, kind, parent_id, job_id, name, content_json, ats_score, created_at)
      VALUES (?, ?, 'optimized', ?, ?, ?, ?, ?, ?)
    `).run(
      newId,
      req.user!.id,
      row.id,
      row.job_id,
      `${row.name} (Copy)`,
      row.content_json,
      row.ats_score,
      new Date().toISOString()
    );
    return res.status(201).json({ id: newId });
  });

  router.get('/resumes/:id/download', requireAuth, async (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', null, req.requestId);

    const format = String(req.query.format || 'original');
    const template = (String(req.query.template || 'single-column') as ResumeTemplate);

    if (format === 'original' && row.file_key) {
      const filePath = resolveConfinedPath(RESUMES_DIR, row.file_key);
      if (fs.existsSync(filePath)) {
        const safeOriginal = String(row.original_filename || 'resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
        res.setHeader('Content-Disposition', `attachment; filename="${safeOriginal}"`);
        return res.sendFile(filePath);
      }
    }

    const content = JSON.parse(row.content_json) as StructuredResume;
    if (format === 'docx') {
      const buf = await generateDocxBuffer(content, template);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${row.name.replace(/[^a-z0-9-_ ]/gi, '_')}.docx"`);
      return res.send(buf);
    }

    const buf = await generateTextPdfBuffer(content, template);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${row.name.replace(/[^a-z0-9-_ ]/gi, '_')}.pdf"`);
    return res.send(buf);
  });

  router.delete('/resumes/:id', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', null, req.requestId);
    if (row.file_key) {
      try {
        const p = resolveConfinedPath(RESUMES_DIR, row.file_key);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore
      }
    }
    db.prepare(`DELETE FROM resumes WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    return res.json({ ok: true });
  });

  // ============================================================================
  // 5. JOBS FEED, DETAILS, IMPORT, FILTERS (Screens 5, 6, 7)
  // ============================================================================
  router.get('/jobs', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'best_match');
    const cursor = Number(req.query.cursor || 0);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));

    let filters: any = {};
    if (req.query.filters) {
      try {
        filters = JSON.parse(String(req.query.filters));
      } catch {
        filters = {};
      }
    }

    const allRows = db
      .prepare(`
        SELECT j.*, s.state as user_state, a.id as app_id
        FROM jobs j
        LEFT JOIN job_user_state s ON s.job_id = j.id AND s.user_id = j.user_id
        LEFT JOIN applications a ON a.job_id = j.id AND a.user_id = j.user_id
        WHERE j.user_id = ?
      `)
      .all(userId) as any[];

    let filtered = allRows.filter((r) => {
      if (filters.hideHidden !== false && r.user_state === 'hidden') return false;
      if (filters.hideApplied && r.app_id) return false;
      if (filters.onlySaved && r.user_state !== 'saved') return false;
      if (filters.onlyUnseen && r.user_state) return false;
      if (r.status === 'closed' && !filters.includeClosed) return false;

      if (q) {
        const hay = `${r.title} ${r.company_name} ${r.location} ${r.skills_json} ${r.description_text}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (filters.titleKeywords) {
        const kw = String(filters.titleKeywords).toLowerCase();
        if (!r.title.toLowerCase().includes(kw)) return false;
      }
      if (Array.isArray(filters.companyTypes) && filters.companyTypes.length > 0) {
        if (!filters.companyTypes.includes(r.company_type)) return false;
      }
      if (Array.isArray(filters.workModes) && filters.workModes.length > 0) {
        if (!filters.workModes.includes(r.work_mode)) return false;
      }
      if (filters.location) {
        if (!r.location.toLowerCase().includes(String(filters.location).toLowerCase())) return false;
      }
      if (filters.salaryMin && Number(filters.salaryMin) > 0) {
        if (!r.salary_max || r.salary_max < Number(filters.salaryMin)) return false;
      }
      if (filters.freshnessDays && Number(filters.freshnessDays) > 0) {
        const cutoff = Date.now() - Number(filters.freshnessDays) * 24 * 60 * 60 * 1000;
        if (new Date(r.posted_at).getTime() < cutoff) return false;
      }
      if (Array.isArray(filters.includeSkills) && filters.includeSkills.length > 0) {
        const jobSkills = new Set(JSON.parse(r.skills_json || '[]').map((s: string) => s.toLowerCase()));
        const hasAll = filters.includeSkills.some((sk: string) => jobSkills.has(sk.toLowerCase()));
        if (!hasAll) return false;
      }
      if (Array.isArray(filters.excludeSkills) && filters.excludeSkills.length > 0) {
        const jobSkills = new Set(JSON.parse(r.skills_json || '[]').map((s: string) => s.toLowerCase()));
        const hasExcluded = filters.excludeSkills.some((sk: string) => jobSkills.has(sk.toLowerCase()));
        if (hasExcluded) return false;
      }
      if (Array.isArray(filters.excludeCompanies) && filters.excludeCompanies.length > 0) {
        const compLower = r.company_name.toLowerCase();
        if (filters.excludeCompanies.some((c: string) => compLower.includes(c.toLowerCase()))) return false;
      }
      if (filters.onlyNewToday) {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        if (new Date(r.first_seen_at).getTime() < cutoff) return false;
      }
      if (filters.minMatchScore) {
        if (r.match_score < Number(filters.minMatchScore)) return false;
      }
      return true;
    });

    // Sort with secondary tie-breaker
    filtered.sort((a, b) => {
      if (sort === 'newest') {
        return new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime() || b.match_score - a.match_score;
      }
      if (sort === 'salary_desc') {
        return (b.salary_max || 0) - (a.salary_max || 0) || b.match_score - a.match_score;
      }
      if (sort === 'company_asc') {
        return a.company_name.localeCompare(b.company_name) || b.match_score - a.match_score;
      }
      if (sort === 'skills_matched') {
        const sa = JSON.parse(a.skills_json || '[]').length;
        const sb = JSON.parse(b.skills_json || '[]').length;
        return sb - sa || b.match_score - a.match_score;
      }
      // best_match default
      return b.match_score - a.match_score || new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime();
    });

    const total = filtered.length;
    const pageRows = filtered.slice(cursor, cursor + limit);
    const nextCursor = cursor + pageRows.length < total ? cursor + pageRows.length : null;

    return res.json({
      total,
      nextCursor,
      items: pageRows.map((r) => hydrateJobRow(r, userId)),
    });
  });

  router.get('/jobs/:id', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Job listing not found.', null, req.requestId);
    return res.json(hydrateJobRow(row, req.user!.id));
  });

  router.post('/jobs/:id/analyze', requireAuth, rateLimit(20, 60_000), async (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Job listing not found.', null, req.requestId);

    const existingResp = JSON.parse(row.responsibilities_json || '[]');
    if (existingResp.length > 0 && row.ai_summary) {
      return res.json({ cached: true, job: hydrateJobRow(row, req.user!.id) });
    }

    try {
      const parsed = await summarizeAndExtractJobWithAi(row.title, row.company_name, row.description_text);
      const mergedSkills = Array.from(new Set([...JSON.parse(row.skills_json || '[]'), ...parsed.requiredSkills, ...parsed.preferredSkills]));
      db.prepare(`
        UPDATE jobs
        SET ai_summary = ?, skills_json = ?, required_skills_json = ?, preferred_skills_json = ?, responsibilities_json = ?, exp_min = ?, exp_max = ?, education = ?
        WHERE id = ? AND user_id = ?
      `).run(
        parsed.aiSummary,
        JSON.stringify(mergedSkills),
        JSON.stringify(parsed.requiredSkills),
        JSON.stringify(parsed.preferredSkills),
        JSON.stringify(parsed.responsibilities),
        parsed.expMin,
        parsed.expMax,
        parsed.education,
        row.id,
        req.user!.id
      );
      const updated = db.prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`).get(row.id, req.user!.id) as any;
      return res.json({ cached: false, job: hydrateJobRow(updated, req.user!.id) });
    } catch (err: any) {
      return apiError(res, 502, 'AI_ANALYSIS_FAILED', err?.message || 'AI job analysis failed.', null, req.requestId);
    }
  });

  router.post('/jobs/import', requireAuth, rateLimit(20, 60_000), async (req: AuthedRequest, res) => {
    try {
      const { url, text, companyName, title, location } = req.body || {};
      const result = await importManualJob(req.user!.id, { url, text, companyName, title, location });
      const row = db.prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`).get(result.jobId, req.user!.id);
      return res.status(result.inserted ? 201 : 200).json({
        job: hydrateJobRow(row, req.user!.id),
        inserted: result.inserted,
      });
    } catch (err: any) {
      return apiError(res, 400, 'IMPORT_FAILED', err?.message || 'Could not import job.', null, req.requestId);
    }
  });

  router.post('/jobs/:id/hide', requireAuth, (req: AuthedRequest, res) => {
    const job = db.prepare(`SELECT id FROM jobs WHERE id = ? AND user_id = ?`).get(req.params.id, req.user!.id);
    if (!job) return apiError(res, 404, 'NOT_FOUND', 'Job not found.', null, req.requestId);
    db.prepare(`
      INSERT INTO job_user_state (user_id, job_id, state, updated_at)
      VALUES (?, ?, 'hidden', ?)
      ON CONFLICT(user_id, job_id) DO UPDATE SET state = 'hidden', updated_at = excluded.updated_at
    `).run(req.user!.id, req.params.id, new Date().toISOString());
    return res.json({ ok: true });
  });

  router.post('/jobs/:id/apply-click', requireAuth, (req: AuthedRequest, res) => {
    const job = db.prepare(`SELECT id FROM jobs WHERE id = ? AND user_id = ?`).get(req.params.id, req.user!.id);
    if (!job) return apiError(res, 404, 'NOT_FOUND', 'Job not found.', null, req.requestId);

    const rawUrl = String(req.body?.sourceUrl || '').trim();
    if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
      return apiError(res, 400, 'INVALID_URL', 'Only HTTP/HTTPS source URLs are allowed.', 'sourceUrl', req.requestId);
    }

    db.prepare(`
      INSERT INTO apply_clicks (id, user_id, job_id, source_url, clicked_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), req.user!.id, req.params.id, rawUrl, new Date().toISOString());
    return res.json({ ok: true });
  });

  router.get('/filters/presets', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM filter_presets WHERE user_id = ? ORDER BY created_at DESC`)
      .all(req.user!.id) as any[];
    return res.json(rows.map((r) => ({ id: r.id, name: r.name, filters: JSON.parse(r.filters_json), createdAt: r.created_at })));
  });

  router.post('/filters/presets', requireAuth, (req: AuthedRequest, res) => {
    const { name, filters } = req.body || {};
    if (!name || !String(name).trim()) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Preset name is required.', 'name', req.requestId);
    }
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO filter_presets (id, user_id, name, filters_json, created_at) VALUES (?, ?, ?, ?, ?)`).run(
      id,
      req.user!.id,
      String(name).trim(),
      JSON.stringify(filters || {}),
      new Date().toISOString()
    );
    return res.status(201).json({ id, name: String(name).trim(), filters: filters || {} });
  });

  router.delete('/filters/presets/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM filter_presets WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    return res.json({ ok: true });
  });

  // ============================================================================
  // 6. ATS ANALYSIS & AI OPTIMIZATION (Screens 8, 9, 10)
  // ============================================================================
  router.post('/optimizations/preview-ats', requireAuth, (req: AuthedRequest, res) => {
    const { jobId, resumeId } = req.body || {};
    const job = db.prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`).get(jobId, req.user!.id) as any;
    if (!job) return apiError(res, 404, 'JOB_NOT_FOUND', 'Job not found.', 'jobId', req.requestId);

    const resumeRow = resumeId
      ? (db.prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`).get(resumeId, req.user!.id) as any)
      : (db.prepare(`SELECT * FROM resumes WHERE user_id = ? AND kind = 'master' ORDER BY created_at DESC LIMIT 1`).get(req.user!.id) as any);

    if (!resumeRow) {
      return apiError(res, 404, 'RESUME_NOT_FOUND', 'Please upload and confirm a master resume first.', 'resumeId', req.requestId);
    }

    const resume = JSON.parse(resumeRow.content_json) as StructuredResume;
    const jobForScore: JobForScoring = {
      title: job.title,
      descriptionText: job.description_text,
      requiredSkills: JSON.parse(job.required_skills_json || '[]'),
      preferredSkills: JSON.parse(job.preferred_skills_json || '[]'),
      allSkills: JSON.parse(job.skills_json || '[]'),
      expMin: job.exp_min,
      expMax: job.exp_max,
    };

    const evaluation = evaluateAtsScore(resume, jobForScore);
    return res.json({
      resumeId: resumeRow.id,
      resumeName: resumeRow.name,
      jobId: job.id,
      evaluation,
    });
  });

  router.post('/optimizations', requireAuth, rateLimit(15, 60_000), async (req: AuthedRequest, res) => {
    const { jobId, resumeId, disabledTerms } = req.body || {};
    const userId = req.user!.id;

    const job = db.prepare(`SELECT * FROM jobs WHERE id = ? AND user_id = ?`).get(jobId, userId) as any;
    if (!job) return apiError(res, 404, 'JOB_NOT_FOUND', 'Job not found.', 'jobId', req.requestId);

    const resumeRow = resumeId
      ? (db.prepare(`SELECT * FROM resumes WHERE id = ? AND user_id = ?`).get(resumeId, userId) as any)
      : (db.prepare(`SELECT * FROM resumes WHERE user_id = ? AND kind = 'master' ORDER BY created_at DESC LIMIT 1`).get(userId) as any);

    if (!resumeRow) {
      return apiError(res, 404, 'RESUME_NOT_FOUND', 'No master resume found. Upload a resume first.', 'resumeId', req.requestId);
    }

    const userRow = db.prepare(`SELECT ai_settings_json FROM users WHERE id = ?`).get(userId) as any;
    const aiSettings = JSON.parse(userRow?.ai_settings_json || '{"tone":"standard","resumeLength":"1_page","atsTarget":80}');

    const masterResume = JSON.parse(resumeRow.content_json) as StructuredResume;
    const jobForScore: JobForScoring = {
      title: job.title,
      descriptionText: job.description_text,
      requiredSkills: JSON.parse(job.required_skills_json || '[]'),
      preferredSkills: JSON.parse(job.preferred_skills_json || '[]'),
      allSkills: JSON.parse(job.skills_json || '[]'),
      expMin: job.exp_min,
      expMax: job.exp_max,
    };

    const beforeEval = evaluateAtsScore(masterResume, jobForScore);
    const optId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO optimizations (id, user_id, job_id, resume_id, status, score_before, score_after, breakdown_json, keyword_analysis_json, draft_json, blocked_reasons_json, model, created_at)
      VALUES (?, ?, ?, ?, 'reading_jd', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      optId,
      userId,
      job.id,
      resumeRow.id,
      beforeEval.totalScore,
      beforeEval.totalScore,
      JSON.stringify(beforeEval.breakdown),
      JSON.stringify({ found: beforeEval.foundKeywords, missing: beforeEval.missingKeywords }),
      JSON.stringify(masterResume),
      JSON.stringify(beforeEval.blockers),
      process.env.AI_MODEL || 'gemini-4-hydrogen',
      now
    );

    // Run 2-pass optimization asynchronously so POST returns 202 Accepted per PRD
    void (async () => {
      try {
        db.prepare(`UPDATE optimizations SET status = 'matching' WHERE id = ?`).run(optId);
        const disabledSet = new Set((Array.isArray(disabledTerms) ? disabledTerms : []).map((t: string) => t.toLowerCase()));

        const allowedImplied = beforeEval.missingKeywords
          .filter((k) => k.status === 'implied' && !disabledSet.has(k.term.toLowerCase()))
          .map((k) => k.term);
        const presentTerms = beforeEval.foundKeywords.map((k) => k.term);
        const gapTerms = beforeEval.missingKeywords
          .filter((k) => k.status === 'gap')
          .map((k) => k.term);

        db.prepare(`UPDATE optimizations SET status = 'rewriting' WHERE id = ?`).run(optId);

        // Pass 1
        const rewrite1 = await rewriteResumeWithAi({
          masterResume,
          jobTitle: job.title,
          companyName: job.company_name,
          jobDescription: job.description_text,
          allowedImpliedTerms: [...presentTerms, ...allowedImplied],
          gapTerms,
          tone: aiSettings.tone || 'standard',
          resumeLength: aiSettings.resumeLength || '1_page',
        });

        let candidateDraft: StructuredResume = {
          ...masterResume,
          summary: rewrite1.summary,
          skills: rewrite1.skills,
          experience: masterResume.experience.map((exp, idx) => {
            const found = rewrite1.experienceBullets.find((b) => b.experienceIndex === idx);
            return found?.bullets?.length ? { ...exp, bullets: found.bullets } : exp;
          }),
        };

        const val1 = validateOptimizedDraftAgainstMaster(masterResume, candidateDraft, gapTerms);
        candidateDraft = val1.sanitized;
        const removedAll = [...val1.removedHallucinations];

        db.prepare(`UPDATE optimizations SET status = 'rescoring' WHERE id = ?`).run(optId);
        let afterEval = evaluateAtsScore(candidateDraft, jobForScore);

        // Pass 2 if below target and implied terms remain unused (PRD 2-pass cap)
        const target = Number(aiSettings.atsTarget || 80);
        const unusedImplied = afterEval.missingKeywords
          .filter((k) => k.status === 'implied' && !disabledSet.has(k.term.toLowerCase()))
          .map((k) => k.term);

        if (afterEval.totalScore < target && unusedImplied.length > 0) {
          const rewrite2 = await rewriteResumeWithAi({
            masterResume: candidateDraft,
            jobTitle: job.title,
            companyName: job.company_name,
            jobDescription: job.description_text,
            allowedImpliedTerms: unusedImplied,
            gapTerms,
            tone: aiSettings.tone || 'standard',
            resumeLength: aiSettings.resumeLength || '1_page',
            customNote: `Incorporate these implied terms truthfully if supported: ${unusedImplied.join(', ')}`,
          });

          const candidate2: StructuredResume = {
            ...candidateDraft,
            summary: rewrite2.summary,
            skills: rewrite2.skills,
            experience: candidateDraft.experience.map((exp, idx) => {
              const found = rewrite2.experienceBullets.find((b) => b.experienceIndex === idx);
              return found?.bullets?.length ? { ...exp, bullets: found.bullets } : exp;
            }),
          };

          const val2 = validateOptimizedDraftAgainstMaster(masterResume, candidate2, gapTerms);
          candidateDraft = val2.sanitized;
          removedAll.push(...val2.removedHallucinations);
          afterEval = evaluateAtsScore(candidateDraft, jobForScore);
        }

        const changes = buildDeterministicChanges(masterResume, candidateDraft, [
          ...beforeEval.foundKeywords,
          ...beforeEval.missingKeywords,
        ]);

        const insertChange = db.prepare(`
          INSERT INTO optimization_changes (id, optimization_id, section, item_path, before_text, after_text, targeted_terms_json, decision)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
        `);
        db.prepare(`DELETE FROM optimization_changes WHERE optimization_id = ?`).run(optId);
        for (const ch of changes) {
          insertChange.run(
            crypto.randomUUID(),
            optId,
            ch.section,
            ch.itemPath,
            ch.beforeText,
            ch.afterText,
            JSON.stringify(ch.targetedTerms)
          );
        }

        db.prepare(`
          UPDATE optimizations
          SET status = 'completed',
              score_after = ?,
              breakdown_json = ?,
              keyword_analysis_json = ?,
              draft_json = ?,
              blocked_reasons_json = ?,
              removed_hallucinations_json = ?
          WHERE id = ?
        `).run(
          afterEval.totalScore,
          JSON.stringify(afterEval.breakdown),
          JSON.stringify({ found: afterEval.foundKeywords, missing: afterEval.missingKeywords }),
          JSON.stringify(candidateDraft),
          JSON.stringify(afterEval.blockers),
          JSON.stringify(removedAll),
          optId
        );
      } catch (err: any) {
        db.prepare(`UPDATE optimizations SET status = 'failed', error_message = ? WHERE id = ?`).run(
          err?.message || 'AI optimization failed.',
          optId
        );
      }
    })();

    return res.status(202).json({ optimizationId: optId, status: 'reading_jd' });
  });

  router.get('/optimizations/:id', requireAuth, (req: AuthedRequest, res) => {
    const row = db
      .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!row) return apiError(res, 404, 'NOT_FOUND', 'Optimization run not found.', null, req.requestId);

    return res.json({
      id: row.id,
      jobId: row.job_id,
      resumeId: row.resume_id,
      status: row.status,
      scoreBefore: row.score_before,
      scoreAfter: row.score_after,
      breakdown: JSON.parse(row.breakdown_json || '{}'),
      keywordAnalysis: JSON.parse(row.keyword_analysis_json || '{}'),
      blockedReasons: JSON.parse(row.blocked_reasons_json || '[]'),
      removedHallucinations: JSON.parse(row.removed_hallucinations_json || '[]'),
      errorMessage: row.error_message,
      model: row.model,
      createdAt: row.created_at,
    });
  });

  router.get('/optimizations/:id/events', requireAuth, (req: AuthedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const interval = setInterval(() => {
      const row = db
        .prepare(`SELECT status, score_after, error_message FROM optimizations WHERE id = ? AND user_id = ?`)
        .get(req.params.id, req.user!.id) as any;
      if (!row) {
        res.write(`data: ${JSON.stringify({ status: 'failed', error: 'Not found' })}\n\n`);
        clearInterval(interval);
        res.end();
        return;
      }
      res.write(`data: ${JSON.stringify(row)}\n\n`);
      if (row.status === 'completed' || row.status === 'failed') {
        clearInterval(interval);
        res.end();
      }
    }, 800);

    req.on('close', () => clearInterval(interval));
  });

  router.get('/optimizations/:id/draft', requireAuth, (req: AuthedRequest, res) => {
    const opt = db
      .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!opt) return apiError(res, 404, 'NOT_FOUND', 'Optimization not found.', null, req.requestId);

    const job = db.prepare(`SELECT id, title, company_name FROM jobs WHERE id = ?`).get(opt.job_id) as any;
    const masterRow = db.prepare(`SELECT content_json FROM resumes WHERE id = ?`).get(opt.resume_id) as any;
    const changes = db
      .prepare(`SELECT * FROM optimization_changes WHERE optimization_id = ?`)
      .all(opt.id) as any[];

    return res.json({
      id: opt.id,
      job,
      status: opt.status,
      scoreBefore: opt.score_before,
      scoreAfter: opt.score_after,
      breakdown: JSON.parse(opt.breakdown_json || '{}'),
      keywordAnalysis: JSON.parse(opt.keyword_analysis_json || '{}'),
      blockedReasons: JSON.parse(opt.blocked_reasons_json || '[]'),
      removedHallucinations: JSON.parse(opt.removed_hallucinations_json || '[]'),
      master: masterRow ? JSON.parse(masterRow.content_json) : null,
      draft: JSON.parse(opt.draft_json || '{}'),
      changes: changes.map((c) => ({
        id: c.id,
        section: c.section,
        itemPath: c.item_path,
        beforeText: c.before_text,
        afterText: c.after_text,
        targetedTerms: JSON.parse(c.targeted_terms_json || '[]'),
        decision: c.decision,
      })),
    });
  });

  router.patch('/optimizations/:id/draft', requireAuth, (req: AuthedRequest, res) => {
    const opt = db
      .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!opt) return apiError(res, 404, 'NOT_FOUND', 'Optimization not found.', null, req.requestId);

    const { changeId, decision, bulkDecision, sectionFilter, manualDraft } = req.body || {};
    let draft = JSON.parse(opt.draft_json) as StructuredResume;

    if (manualDraft && typeof manualDraft === 'object') {
      const masterRow = db.prepare(`SELECT content_json FROM resumes WHERE id = ?`).get(opt.resume_id) as { content_json: string } | undefined;
      const anchor = masterRow ? (JSON.parse(masterRow.content_json) as StructuredResume) : draft;
      draft = {
        ...anchor,
        summary: typeof manualDraft.summary === 'string' ? manualDraft.summary : draft.summary,
        skills: Array.isArray(manualDraft.skills)
          ? manualDraft.skills.map((s: any) => String(s).trim()).filter(Boolean)
          : draft.skills,
        experience: anchor.experience.map((mExp, idx) => {
          const editedExp = Array.isArray(manualDraft.experience) ? manualDraft.experience[idx] : undefined;
          return {
            ...mExp,
            bullets: Array.isArray(editedExp?.bullets)
              ? editedExp.bullets.map((b: any) => String(b).trim()).filter(Boolean)
              : mExp.bullets,
          };
        }),
      };
    }

    const applyTextAtPath = (itemPath: string, text: string) => {
      if (itemPath === 'summary') {
        draft.summary = text;
      } else if (itemPath === 'skills') {
        draft.skills = text.split(',').map((s) => s.trim()).filter(Boolean);
      } else if (itemPath.startsWith('experience.')) {
        const parts = itemPath.split('.');
        const expIdx = Number(parts[1]);
        const bIdx = Number(parts[3]);
        if (draft.experience[expIdx] && Array.isArray(draft.experience[expIdx].bullets)) {
          draft.experience[expIdx].bullets[bIdx] = text;
        }
      }
    };

    if (changeId && (decision === 'accepted' || decision === 'rejected')) {
      const ch = db.prepare(`SELECT * FROM optimization_changes WHERE id = ? AND optimization_id = ?`).get(changeId, opt.id) as any;
      if (ch) {
        db.prepare(`UPDATE optimization_changes SET decision = ? WHERE id = ?`).run(decision, ch.id);
        applyTextAtPath(ch.item_path, decision === 'accepted' ? ch.after_text : ch.before_text);
      }
    }

    if (bulkDecision === 'accepted' || bulkDecision === 'rejected') {
      const changes = sectionFilter
        ? (db.prepare(`SELECT * FROM optimization_changes WHERE optimization_id = ? AND section = ?`).all(opt.id, sectionFilter) as any[])
        : (db.prepare(`SELECT * FROM optimization_changes WHERE optimization_id = ?`).all(opt.id) as any[]);

      for (const ch of changes) {
        db.prepare(`UPDATE optimization_changes SET decision = ? WHERE id = ?`).run(bulkDecision, ch.id);
        applyTextAtPath(ch.item_path, bulkDecision === 'accepted' ? ch.after_text : ch.before_text);
      }
    }

    const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(opt.job_id) as any;
    const evaluation = evaluateAtsScore(draft, {
      title: job.title,
      descriptionText: job.description_text,
      requiredSkills: JSON.parse(job.required_skills_json || '[]'),
      preferredSkills: JSON.parse(job.preferred_skills_json || '[]'),
      allSkills: JSON.parse(job.skills_json || '[]'),
      expMin: job.exp_min,
      expMax: job.exp_max,
    });

    db.prepare(`
      UPDATE optimizations
      SET draft_json = ?, score_after = ?, breakdown_json = ?, keyword_analysis_json = ?, blocked_reasons_json = ?
      WHERE id = ?
    `).run(
      JSON.stringify(draft),
      evaluation.totalScore,
      JSON.stringify(evaluation.breakdown),
      JSON.stringify({ found: evaluation.foundKeywords, missing: evaluation.missingKeywords }),
      JSON.stringify(evaluation.blockers),
      opt.id
    );

    const updatedChanges = db.prepare(`SELECT * FROM optimization_changes WHERE optimization_id = ?`).all(opt.id) as any[];
    return res.json({
      scoreAfter: evaluation.totalScore,
      breakdown: evaluation.breakdown,
      keywordAnalysis: { found: evaluation.foundKeywords, missing: evaluation.missingKeywords },
      blockedReasons: evaluation.blockers,
      draft,
      changes: updatedChanges.map((c) => ({
        id: c.id,
        section: c.section,
        itemPath: c.item_path,
        beforeText: c.before_text,
        afterText: c.after_text,
        targetedTerms: JSON.parse(c.targeted_terms_json || '[]'),
        decision: c.decision,
      })),
    });
  });

  router.post('/optimizations/:id/regenerate', requireAuth, rateLimit(15, 60_000), async (req: AuthedRequest, res) => {
    try {
      const opt = db
        .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
        .get(req.params.id, req.user!.id) as any;
      if (!opt) return apiError(res, 404, 'NOT_FOUND', 'Optimization not found.', null, req.requestId);

      const { section, note } = req.body || {};
      const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(opt.job_id) as any;
      const masterRow = db.prepare(`SELECT content_json FROM resumes WHERE id = ?`).get(opt.resume_id) as any;
      const masterResume = JSON.parse(masterRow.content_json) as StructuredResume;
      const currentDraft = JSON.parse(opt.draft_json) as StructuredResume;

      const beforeEval = evaluateAtsScore(masterResume, {
        title: job.title,
        descriptionText: job.description_text,
        requiredSkills: JSON.parse(job.required_skills_json || '[]'),
        preferredSkills: JSON.parse(job.preferred_skills_json || '[]'),
        allSkills: JSON.parse(job.skills_json || '[]'),
        expMin: job.exp_min,
        expMax: job.exp_max,
      });

      const rawGapTerms = beforeEval.missingKeywords.filter((k) => k.status === 'gap').map((k) => k.term);
      const noteStr = note ? String(note) : '';
      const noteLower = noteStr.toLowerCase();
      // Keep anti-hallucination validator active even when a user supplies a note;
      // only permit gap terms explicitly disclosed in the user's truthful note.
      const effectiveGapTerms = noteStr
        ? rawGapTerms.filter((t) => !noteLower.includes(t.toLowerCase()))
        : rawGapTerms;

      const rewrite = await rewriteResumeWithAi({
        masterResume: currentDraft,
        jobTitle: job.title,
        companyName: job.company_name,
        jobDescription: job.description_text,
        allowedImpliedTerms: [
          ...beforeEval.foundKeywords.map((k) => k.term),
          ...beforeEval.missingKeywords.filter((k) => k.status === 'implied').map((k) => k.term),
        ],
        gapTerms: effectiveGapTerms,
        tone: 'standard',
        resumeLength: '1_page',
        customNote: noteStr || undefined,
        targetSection: section ? String(section) : undefined,
      });

      const updated: StructuredResume = {
        ...currentDraft,
        summary: rewrite.summary || currentDraft.summary,
        skills: rewrite.skills?.length ? rewrite.skills : currentDraft.skills,
        experience: currentDraft.experience.map((exp, idx) => {
          const found = rewrite.experienceBullets.find((b) => b.experienceIndex === idx);
          return found?.bullets?.length ? { ...exp, bullets: found.bullets } : exp;
        }),
      };

      const validated = validateOptimizedDraftAgainstMaster(
        masterResume,
        updated,
        effectiveGapTerms,
        noteStr || undefined
      );

      const afterEval = evaluateAtsScore(validated.sanitized, {
        title: job.title,
        descriptionText: job.description_text,
        requiredSkills: JSON.parse(job.required_skills_json || '[]'),
        preferredSkills: JSON.parse(job.preferred_skills_json || '[]'),
        allSkills: JSON.parse(job.skills_json || '[]'),
        expMin: job.exp_min,
        expMax: job.exp_max,
      });

      const changes = buildDeterministicChanges(masterResume, validated.sanitized, [
        ...beforeEval.foundKeywords,
        ...beforeEval.missingKeywords,
      ]);
      db.prepare(`DELETE FROM optimization_changes WHERE optimization_id = ?`).run(opt.id);
      const ins = db.prepare(`
        INSERT INTO optimization_changes (id, optimization_id, section, item_path, before_text, after_text, targeted_terms_json, decision)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
      `);
      for (const ch of changes) {
        ins.run(crypto.randomUUID(), opt.id, ch.section, ch.itemPath, ch.beforeText, ch.afterText, JSON.stringify(ch.targetedTerms));
      }

      db.prepare(`
        UPDATE optimizations SET draft_json = ?, score_after = ?, breakdown_json = ?, keyword_analysis_json = ?, blocked_reasons_json = ? WHERE id = ?
      `).run(
        JSON.stringify(validated.sanitized),
        afterEval.totalScore,
        JSON.stringify(afterEval.breakdown),
        JSON.stringify({ found: afterEval.foundKeywords, missing: afterEval.missingKeywords }),
        JSON.stringify(afterEval.blockers),
        opt.id
      );

      return res.json({ ok: true, scoreAfter: afterEval.totalScore });
    } catch (err: any) {
      return apiError(res, 500, 'REGENERATE_FAILED', err?.message || 'Failed to regenerate section.', null, req.requestId);
    }
  });

  router.post('/optimizations/:id/export', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const opt = db
        .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
        .get(req.params.id, req.user!.id) as any;
      if (!opt) return apiError(res, 404, 'NOT_FOUND', 'Optimization not found.', null, req.requestId);

      const format = String(req.query.format || req.body?.format || 'pdf') === 'docx' ? 'docx' : 'pdf';
      const template = (String(req.query.template || req.body?.template || 'single-column') as ResumeTemplate);
      const customFilename = String(req.body?.filename || 'Optimized_Resume').replace(/[^a-zA-Z0-9-_ ]/g, '_');

      const draft = JSON.parse(opt.draft_json) as StructuredResume;
      const buffer =
        format === 'docx' ? await generateDocxBuffer(draft, template) : await generateTextPdfBuffer(draft, template);

      const readback = await verifyExportReadback(buffer, format, draft);
      const exportFileKey = `${crypto.randomUUID()}.${format}`;
      const exportPath = resolveConfinedPath(EXPORTS_DIR, exportFileKey);
      fs.writeFileSync(exportPath, buffer);

      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 min expiry per PRD

      db.prepare(`
        INSERT INTO signed_exports (token, user_id, filename, mime_type, file_path, expires_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        token,
        req.user!.id,
        `${customFilename}.${format}`,
        format === 'docx'
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf',
        exportFileKey,
        expiresAt
      );

      return res.json({
        downloadUrl: `/api/v1/exports/download/${token}`,
        expiresAt,
        filename: `${customFilename}.${format}`,
        verified: readback.verified,
        warnings: readback.warnings,
      });
    } catch (err: any) {
      return apiError(res, 500, 'EXPORT_FAILED', err?.message || 'Failed to generate resume file.', null, req.requestId);
    }
  });

  router.get('/exports/download/:token', (req, res) => {
    const row = db.prepare(`SELECT * FROM signed_exports WHERE token = ?`).get(req.params.token) as any;
    if (!row) return apiError(res, 404, 'EXPIRED_OR_INVALID', 'Download link not found or expired.');
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return apiError(res, 410, 'LINK_EXPIRED', 'Signed download link expired (10 minute limit). Generate a new export.');
    }
    const filePath = resolveConfinedPath(EXPORTS_DIR, row.file_path);
    if (!fs.existsSync(filePath)) return apiError(res, 404, 'FILE_MISSING', 'Export file no longer exists.');
    const safeExportName = String(row.filename || 'resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${safeExportName}"`);
    return res.sendFile(filePath);
  });

  router.post('/optimizations/:id/save-resume', requireAuth, (req: AuthedRequest, res) => {
    const opt = db
      .prepare(`SELECT * FROM optimizations WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!opt) return apiError(res, 404, 'NOT_FOUND', 'Optimization not found.', null, req.requestId);

    const job = db.prepare(`SELECT title, company_name FROM jobs WHERE id = ?`).get(opt.job_id) as any;
    const defaultLabel = `${job?.company_name || 'Company'} ${job?.title || 'Role'}, ${new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })}`;
    const name = String(req.body?.name || defaultLabel).trim();

    const resumeId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO resumes (id, user_id, kind, parent_id, job_id, name, content_json, ats_score, created_at)
      VALUES (?, ?, 'optimized', ?, ?, ?, ?, ?, ?)
    `).run(resumeId, req.user!.id, opt.resume_id, opt.job_id, name, opt.draft_json, opt.score_after, new Date().toISOString());

    return res.status(201).json({ id: resumeId, name, atsScore: opt.score_after });
  });

  // ============================================================================
  // 7. SAVED JOBS & COLLECTIONS (Screen 12)
  // ============================================================================
  router.get('/saved', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const rows = db
      .prepare(`
        SELECT j.*, s.collection_id, s.note, s.updated_at as saved_at
        FROM job_user_state s
        INNER JOIN jobs j ON j.id = s.job_id
        WHERE s.user_id = ? AND s.state = 'saved'
        ORDER BY s.updated_at DESC
      `)
      .all(userId) as any[];

    const collections = db.prepare(`SELECT * FROM collections WHERE user_id = ? ORDER BY created_at ASC`).all(userId);
    return res.json({
      collections,
      items: rows.map((r) => ({
        ...hydrateJobRow(r, userId),
        collectionId: r.collection_id,
        note: r.note,
        savedAt: r.saved_at,
      })),
    });
  });

  router.post('/saved', requireAuth, (req: AuthedRequest, res) => {
    const { jobId, collectionId, note } = req.body || {};
    const job = db.prepare(`SELECT id FROM jobs WHERE id = ? AND user_id = ?`).get(jobId, req.user!.id);
    if (!job) return apiError(res, 404, 'NOT_FOUND', 'Job not found.', 'jobId', req.requestId);

    if (collectionId) {
      const ownedCol = db.prepare(`SELECT id FROM collections WHERE id = ? AND user_id = ?`).get(collectionId, req.user!.id);
      if (!ownedCol) return apiError(res, 404, 'NOT_FOUND', 'Collection not found.', 'collectionId', req.requestId);
    }

    const existing = db
      .prepare(`SELECT collection_id, note FROM job_user_state WHERE user_id = ? AND job_id = ?`)
      .get(req.user!.id, jobId) as any;

    const nextCol = collectionId !== undefined ? collectionId || null : existing?.collection_id || null;
    const nextNote = note !== undefined ? String(note) : existing?.note || '';

    db.prepare(`
      INSERT INTO job_user_state (user_id, job_id, state, collection_id, note, updated_at)
      VALUES (?, ?, 'saved', ?, ?, ?)
      ON CONFLICT(user_id, job_id) DO UPDATE SET
        state = 'saved',
        collection_id = excluded.collection_id,
        note = excluded.note,
        updated_at = excluded.updated_at
    `).run(req.user!.id, jobId, nextCol, nextNote, new Date().toISOString());

    return res.json({ ok: true });
  });

  router.delete('/saved/:jobId', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM job_user_state WHERE user_id = ? AND job_id = ? AND state = 'saved'`).run(
      req.user!.id,
      req.params.jobId
    );
    return res.json({ ok: true });
  });

  router.put('/collections', requireAuth, (req: AuthedRequest, res) => {
    const { id, name, action } = req.body || {};
    if (action === 'delete' && id) {
      db.prepare(`DELETE FROM collections WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
      return res.json({ ok: true });
    }
    if (!name || !String(name).trim()) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Collection name is required.', 'name', req.requestId);
    }
    if (id) {
      db.prepare(`UPDATE collections SET name = ? WHERE id = ? AND user_id = ?`).run(String(name).trim(), id, req.user!.id);
      return res.json({ id, name: String(name).trim() });
    }
    const newId = crypto.randomUUID();
    db.prepare(`INSERT INTO collections (id, user_id, name, created_at) VALUES (?, ?, ?, ?)`).run(
      newId,
      req.user!.id,
      String(name).trim(),
      new Date().toISOString()
    );
    return res.status(201).json({ id: newId, name: String(name).trim() });
  });

  // ============================================================================
  // 8. APPLICATIONS TRACKER (Screen 13)
  // ============================================================================
  router.get('/applications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT a.*, j.title as job_title, j.company_name, j.location, r.name as resume_name, r.ats_score as resume_ats_score
        FROM applications a
        INNER JOIN jobs j ON j.id = a.job_id
        LEFT JOIN resumes r ON r.id = a.resume_id
        WHERE a.user_id = ?
        ORDER BY a.applied_at DESC
      `)
      .all(req.user!.id) as any[];

    return res.json(
      rows.map((a) => ({
        id: a.id,
        jobId: a.job_id,
        jobTitle: a.job_title,
        companyName: a.company_name,
        location: a.location,
        resumeId: a.resume_id,
        resumeName: a.resume_name,
        resumeAtsScore: a.resume_ats_score,
        status: a.status,
        appliedAt: a.applied_at,
        notes: a.notes,
        contacts: a.contacts,
        interviewDate: a.interview_date,
        reminderAt: a.reminder_at,
        events: db.prepare(`SELECT * FROM application_events WHERE application_id = ? ORDER BY at DESC`).all(a.id),
      }))
    );
  });

  router.post('/applications', requireAuth, (req: AuthedRequest, res) => {
    const { jobId, resumeId, notes, status } = req.body || {};
    const job = db.prepare(`SELECT id, title, company_name FROM jobs WHERE id = ? AND user_id = ?`).get(jobId, req.user!.id) as any;
    if (!job) return apiError(res, 404, 'NOT_FOUND', 'Job not found.', 'jobId', req.requestId);

    if (resumeId) {
      const ownedResume = db.prepare(`SELECT id FROM resumes WHERE id = ? AND user_id = ?`).get(resumeId, req.user!.id);
      if (!ownedResume) return apiError(res, 404, 'NOT_FOUND', 'Resume not found.', 'resumeId', req.requestId);
    }

    const existing = db.prepare(`SELECT id FROM applications WHERE user_id = ? AND job_id = ?`).get(req.user!.id, jobId) as any;
    if (existing) return res.json({ id: existing.id, alreadyTracked: true });

    const appId = crypto.randomUUID();
    const now = new Date().toISOString();
    const initialStatus = status || 'Applied';

    db.prepare(`
      INSERT INTO applications (id, user_id, job_id, resume_id, status, applied_at, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(appId, req.user!.id, jobId, resumeId || null, initialStatus, now, String(notes || ''));

    db.prepare(`
      INSERT INTO application_events (id, application_id, from_status, to_status, note, at)
      VALUES (?, ?, NULL, ?, 'Application recorded', ?)
    `).run(crypto.randomUUID(), appId, initialStatus, now);

    return res.status(201).json({ id: appId, status: initialStatus });
  });

  router.patch('/applications/:id', requireAuth, (req: AuthedRequest, res) => {
    const app = db.prepare(`SELECT * FROM applications WHERE id = ? AND user_id = ?`).get(req.params.id, req.user!.id) as any;
    if (!app) return apiError(res, 404, 'NOT_FOUND', 'Application not found.', null, req.requestId);

    const { status, notes, contacts, interviewDate, reminderDays } = req.body || {};
    const now = new Date().toISOString();

    if (status && status !== app.status) {
      db.prepare(`UPDATE applications SET status = ? WHERE id = ?`).run(status, app.id);
      db.prepare(`
        INSERT INTO application_events (id, application_id, from_status, to_status, note, at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(crypto.randomUUID(), app.id, app.status, status, `Moved from ${app.status} to ${status}`, now);
    }

    let reminderAt = app.reminder_at;
    if (reminderDays && Number(reminderDays) > 0) {
      reminderAt = new Date(Date.now() + Number(reminderDays) * 24 * 60 * 60 * 1000).toISOString();
      const job = db.prepare(`SELECT title, company_name FROM jobs WHERE id = ?`).get(app.job_id) as any;
      db.prepare(`
        INSERT INTO notifications (id, user_id, type, title, message, ref_type, ref_id, created_at)
        VALUES (?, ?, 'follow_up', ?, ?, 'application', ?, ?)
      `).run(
        crypto.randomUUID(),
        req.user!.id,
        `Follow-up scheduled (${reminderDays}d)`,
        `Reminder set for ${job?.title} at ${job?.company_name} on ${new Date(reminderAt).toLocaleDateString()}.`,
        app.id,
        now
      );
    }

    db.prepare(`
      UPDATE applications
      SET notes = COALESCE(?, notes),
          contacts = COALESCE(?, contacts),
          interview_date = COALESCE(?, interview_date),
          reminder_at = ?
      WHERE id = ?
    `).run(
      notes !== undefined ? String(notes) : null,
      contacts !== undefined ? String(contacts) : null,
      interviewDate !== undefined ? interviewDate || null : null,
      reminderAt,
      app.id
    );

    return res.json({ ok: true });
  });

  // ============================================================================
  // 9. COMPANIES & SOURCES (Screen 14)
  // ============================================================================
  router.get('/companies', requireAuth, (req: AuthedRequest, res) => {
    const rows = db.prepare(`SELECT * FROM companies WHERE user_id = ? ORDER BY watch DESC, name ASC`).all(req.user!.id);
    return res.json(rows);
  });

  router.post('/companies', requireAuth, (req: AuthedRequest, res) => {
    const { name, type, careersUrl } = req.body || {};
    if (!name || !careersUrl) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Company name and careers URL are required.', 'careersUrl', req.requestId);
    }
    let parsedUrl: URL;
    try {
      parsedUrl = validateSafeOutboundUrl(String(careersUrl));
    } catch (err: any) {
      return apiError(res, 400, 'INVALID_URL', err?.message || 'Unsafe or invalid careers URL.', 'careersUrl', req.requestId);
    }

    const { atsType, atsSlug } = detectAtsFromUrl(parsedUrl.toString());
    const id = crypto.randomUUID();
    try {
      db.prepare(`
        INSERT INTO companies (id, user_id, name, type, website, careers_url, ats_type, ats_slug, watch, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        id,
        req.user!.id,
        String(name).trim(),
        String(type || 'product'),
        parsedUrl.origin,
        parsedUrl.toString(),
        atsType,
        atsSlug,
        new Date().toISOString()
      );
      return res.status(201).json({ id, atsType, atsSlug });
    } catch (err: any) {
      return apiError(res, 400, 'COMPANY_CREATE_FAILED', err?.message || 'Could not add company.', 'careersUrl', req.requestId);
    }
  });

  router.patch('/companies/:id', requireAuth, (req: AuthedRequest, res) => {
    const { watch } = req.body || {};
    db.prepare(`UPDATE companies SET watch = ? WHERE id = ? AND user_id = ?`).run(watch ? 1 : 0, req.params.id, req.user!.id);
    return res.json({ ok: true });
  });

  router.delete('/companies/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM companies WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    return res.json({ ok: true });
  });

  router.get('/sources', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`SELECT id, name, route, status, consecutive_failures, last_sync_at, created_at, (config_json_encrypted IS NOT NULL) as has_config FROM sources WHERE user_id = ?`)
      .all(req.user!.id);
    return res.json(rows);
  });

  router.patch('/sources/:id', requireAuth, (req: AuthedRequest, res) => {
    const { config, revoke } = req.body || {};
    if (revoke) {
      db.prepare(`UPDATE sources SET config_json_encrypted = NULL, status = 'unconfigured' WHERE id = ? AND user_id = ?`).run(
        req.params.id,
        req.user!.id
      );
      return res.json({ ok: true, status: 'unconfigured' });
    }
    if (config && typeof config === 'object') {
      const enc = encryptSecret(JSON.stringify(config));
      db.prepare(`UPDATE sources SET config_json_encrypted = ?, status = 'ok', consecutive_failures = 0 WHERE id = ? AND user_id = ?`).run(
        enc,
        req.params.id,
        req.user!.id
      );
      return res.json({ ok: true, status: 'ok' });
    }
    return apiError(res, 400, 'INVALID_CONFIG', 'Provide configuration fields or revoke flag.');
  });

  router.post('/sources/:id/sync', requireAuth, rateLimit(10, 60_000), async (req: AuthedRequest, res) => {
    try {
      const owned = db.prepare(`SELECT id FROM sources WHERE id = ? AND user_id = ?`).get(req.params.id, req.user!.id);
      if (!owned) return apiError(res, 404, 'NOT_FOUND', 'Connector source not found.', null, req.requestId);
      const result = await runSourceIngestion(req.user!.id, req.params.id);
      return res.json(result);
    } catch (err: any) {
      return apiError(res, 500, 'SYNC_FAILED', err?.message || 'Ingestion sync failed.', null, req.requestId);
    }
  });

  // ============================================================================
  // 10. ALERTS & NOTIFICATIONS (Screen 15)
  // ============================================================================
  router.get('/alerts', requireAuth, (req: AuthedRequest, res) => {
    const rows = db.prepare(`SELECT * FROM alerts WHERE user_id = ? ORDER BY created_at DESC`).all(req.user!.id) as any[];
    return res.json(
      rows.map((a) => ({
        id: a.id,
        name: a.name,
        filters: JSON.parse(a.filters_json || '{}'),
        frequency: a.frequency,
        channel: a.channel,
        lastSentAt: a.last_sent_at,
        createdAt: a.created_at,
      }))
    );
  });

  router.post('/alerts', requireAuth, (req: AuthedRequest, res) => {
    const { name, filters, frequency, channel } = req.body || {};
    if (!name || !String(name).trim()) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Alert name is required.', 'name', req.requestId);
    }
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO alerts (id, user_id, name, filters_json, frequency, channel, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      String(name).trim(),
      JSON.stringify(filters || {}),
      String(frequency || 'daily'),
      String(channel || 'in_app'),
      new Date().toISOString()
    );
    return res.status(201).json({ id });
  });

  router.patch('/alerts/:id', requireAuth, (req: AuthedRequest, res) => {
    const existing = db
      .prepare(`SELECT * FROM alerts WHERE id = ? AND user_id = ?`)
      .get(req.params.id, req.user!.id) as any;
    if (!existing) return apiError(res, 404, 'NOT_FOUND', 'Alert not found.', null, req.requestId);

    const { name, filters, frequency, channel } = req.body || {};
    const nextName = name !== undefined ? String(name).trim() : existing.name;
    if (!nextName) {
      return apiError(res, 400, 'VALIDATION_ERROR', 'Alert name cannot be empty.', 'name', req.requestId);
    }
    const nextFilters = filters !== undefined ? JSON.stringify(filters) : existing.filters_json;
    const nextFrequency = frequency !== undefined ? String(frequency) : existing.frequency;
    const nextChannel = channel !== undefined ? String(channel) : existing.channel;

    db.prepare(`
      UPDATE alerts SET name = ?, filters_json = ?, frequency = ?, channel = ? WHERE id = ? AND user_id = ?
    `).run(nextName, nextFilters, nextFrequency, nextChannel, existing.id, req.user!.id);

    return res.json({
      id: existing.id,
      name: nextName,
      filters: JSON.parse(nextFilters || '{}'),
      frequency: nextFrequency,
      channel: nextChannel,
    });
  });

  router.delete('/alerts/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`DELETE FROM alerts WHERE id = ? AND user_id = ?`).run(req.params.id, req.user!.id);
    return res.json({ ok: true });
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40`)
      .all(req.user!.id);
    return res.json(rows);
  });

  router.post('/notifications/read', requireAuth, (req: AuthedRequest, res) => {
    const { id } = req.body || {};
    const now = new Date().toISOString();
    if (id) {
      db.prepare(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?`).run(now, id, req.user!.id);
    } else {
      db.prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`).run(now, req.user!.id);
    }
    return res.json({ ok: true });
  });

  // ============================================================================
  // 11. ADMIN / INGESTION HEALTH (Screen 17)
  // ============================================================================
  router.get('/admin/ingestion-runs', requireAuth, (req: AuthedRequest, res) => {
    const runs = db
      .prepare(`SELECT * FROM ingestion_runs WHERE user_id = ? ORDER BY started_at DESC LIMIT 50`)
      .all(req.user!.id);
    const sources = db
      .prepare(`SELECT id, name, route, status, consecutive_failures, last_sync_at FROM sources WHERE user_id = ?`)
      .all(req.user!.id);
    return res.json({ sources, runs });
  });

  router.post('/admin/ingestion/retry', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { sourceId } = req.body || {};
      if (sourceId) {
        const owned = db.prepare(`SELECT id FROM sources WHERE id = ? AND user_id = ?`).get(sourceId, req.user!.id);
        if (!owned) return apiError(res, 404, 'NOT_FOUND', 'Connector source not found.', 'sourceId', req.requestId);
        db.prepare(`UPDATE sources SET status = 'ok', consecutive_failures = 0 WHERE id = ? AND user_id = ?`).run(
          sourceId,
          req.user!.id
        );
        const result = await runSourceIngestion(req.user!.id, sourceId);
        return res.json(result);
      }
      const sources = db
        .prepare(`SELECT id FROM sources WHERE user_id = ? AND status IN ('ok', 'delayed', 'paused')`)
        .all(req.user!.id) as Array<{ id: string }>;
      let totalInserted = 0;
      for (const s of sources) {
        const r = await runSourceIngestion(req.user!.id, s.id);
        totalInserted += r.inserted;
      }
      return res.json({ ok: true, syncedSources: sources.length, totalInserted });
    } catch (err: any) {
      return apiError(res, 500, 'RETRY_FAILED', err?.message || 'Failed to retry ingestion.', null, req.requestId);
    }
  });

  return router;
}
