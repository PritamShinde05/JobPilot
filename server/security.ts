import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

const ACCESS_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const ENC_KEY_RAW = process.env.CONNECTOR_ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');
const ENC_KEY = crypto.createHash('sha256').update(ENC_KEY_RAW).digest();

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes per PRD
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const REFRESH_COOKIE_NAME = 'jobpilot_refresh_token';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  onboardingDone: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  requestId?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAccessToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, onboardingDone: user.onboardingDone },
    ACCESS_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS }
  );
}

export function verifyAccessToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, ACCESS_SECRET) as jwt.JwtPayload;
    return {
      id: String(payload.sub),
      email: String(payload.email),
      name: String(payload.name),
      onboardingDone: Boolean(payload.onboardingDone),
    };
  } catch {
    return null;
  }
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto === 'https';
}

export function issueRefreshToken(userId: string, res: Response, req?: Request): string {
  const rawToken = crypto.randomBytes(40).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(crypto.randomUUID(), userId, tokenHash, expiresAt, new Date().toISOString());

  const tlsAttrs = isHttpsRequest(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  const cookieValue = `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/api/v1/auth; HttpOnly${tlsAttrs}; Max-Age=${REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60}`;
  res.append('Set-Cookie', cookieValue);
  return rawToken;
}

export function clearRefreshCookie(res: Response, req?: Request): void {
  const tlsAttrs = isHttpsRequest(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=; Path=/api/v1/auth; HttpOnly${tlsAttrs}; Max-Age=0`
  );
}

export function validateRefreshToken(rawToken: string): { userId: string; tokenId: string } | null {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const row = db
    .prepare(`SELECT id, user_id, expires_at, revoked FROM refresh_tokens WHERE token_hash = ?`)
    .get(tokenHash) as { id: string; user_id: string; expires_at: string; revoked: number } | undefined;

  if (!row || row.revoked) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return { userId: row.user_id, tokenId: row.id };
}

export function rotateRefreshToken(
  rawToken: string,
  res: Response,
  req?: Request
): { status: 'ok'; userId: string } | { status: 'reused' | 'expired' | 'invalid' } {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const row = db
    .prepare(`SELECT id, user_id, expires_at, revoked FROM refresh_tokens WHERE token_hash = ?`)
    .get(tokenHash) as { id: string; user_id: string; expires_at: string; revoked: number } | undefined;

  if (!row) return { status: 'invalid' };
  if (row.revoked) {
    // Refresh token reuse/replay detected — revoke the user's entire active refresh token family
    db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?`).run(row.user_id);
    return { status: 'reused' };
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE id = ?`).run(row.id);
    return { status: 'expired' };
  }

  const rotateTx = db.transaction(() => {
    const info = db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE id = ? AND revoked = 0`).run(row.id);
    if (info.changes === 0) {
      db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?`).run(row.user_id);
      return false;
    }
    return true;
  });

  if (!rotateTx()) {
    return { status: 'reused' };
  }
  issueRefreshToken(row.user_id, res, req);
  return { status: 'ok', userId: row.user_id };
}

export function revokeRefreshToken(rawToken: string): void {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?`).run(tokenHash);
}

export function revokeAllUserRefreshTokens(userId: string): void {
  db.prepare(`UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?`).run(userId);
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim());
}

export function createPasswordResetToken(userId: string): { rawToken: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  // Invalidate any prior unused reset tokens for this user
  db.prepare(`UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL`).run(now, userId);
  db.prepare(`
    INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
    VALUES (?, ?, ?, ?, NULL, ?)
  `).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now);

  return { rawToken, expiresAt };
}

export function consumePasswordResetToken(rawToken: string): { userId: string } | null {
  const cleaned = rawToken.trim();
  if (!cleaned || cleaned.length < 20) return null;
  const tokenHash = crypto.createHash('sha256').update(cleaned).digest('hex');
  const now = new Date().toISOString();

  const row = db
    .prepare(`SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?`)
    .get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

  if (!row || row.used_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  const updated = db
    .prepare(`UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`)
    .run(now, row.id);
  if (updated.changes === 0) return null;

  return { userId: row.user_id };
}

export async function sendPasswordResetEmail(toEmail: string, resetUrl: string): Promise<void> {
  if (!isSmtpConfigured()) return;
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER?.trim() || undefined;
  const pass = process.env.SMTP_PASSWORD?.trim() || undefined;
  const from = process.env.SMTP_FROM?.trim() || 'no-reply@jobpilot.local';

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user && pass ? { user, pass } : undefined,
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: 'JobPilot — Reset your password',
    text: `You requested a password reset for your JobPilot account.\n\nOpen this link within 30 minutes to set a new password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this message.`,
  });
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(ciphertext: string): string {
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new Error('Invalid encrypted secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return decipher.update(Buffer.from(dataHex, 'hex')).toString('utf8') + decipher.final('utf8');
}

export function requestIdMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const reqId = crypto.randomUUID().slice(0, 12);
  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Authentication required. Please sign in.',
      field: null,
      requestId: req.requestId,
    });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifyAccessToken(token);
  if (!user) {
    res.status(401).json({
      code: 'TOKEN_EXPIRED',
      message: 'Session expired or invalid token.',
      field: null,
      requestId: req.requestId,
    });
    return;
  }
  const dbUser = db
    .prepare(`SELECT id, email, name, onboarding_done FROM users WHERE id = ?`)
    .get(user.id) as { id: string; email: string; name: string; onboarding_done: number } | undefined;

  if (!dbUser) {
    res.status(401).json({
      code: 'USER_NOT_FOUND',
      message: 'User account no longer exists.',
      field: null,
      requestId: req.requestId,
    });
    return;
  }

  req.user = {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    onboardingDone: Boolean(dbUser.onboarding_done),
  };
  next();
}

export function verifyCsrfForCookieRoute(req: Request): boolean {
  const xReq = req.headers['x-requested-with'];
  if (xReq === 'JobPilotSPA' || xReq === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

// Simple in-memory sliding window rate limiter
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.user?.id || 'anon'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please wait a moment and try again.',
        field: null,
        requestId: req.requestId,
      });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// SSRF protection for outbound URL fetches
export function validateSafeOutboundUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error('Private, loopback, or metadata network addresses are blocked.');
  }

  return parsed;
}
