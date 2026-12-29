import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'hilo_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
export const OTP_TTL_MS = 1000 * 60 * 10; // 10 minutes
export const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;
export const CUSTOM_EMOJI_NAME_REGEX = /^[a-z0-9_]{2,32}$/;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function getMaxAccountsPerEmail(): number {
  const raw = process.env['MAX_ACCOUNTS_PER_EMAIL'];
  if (!raw) return 2; // Testing default per request; set MAX_ACCOUNTS_PER_EMAIL=1 for production.
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 1) return 1;
  return Math.min(parsed, 5);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeUsername(username: string): string {
  return username.trim().replace(/^@+/, '').toLowerCase();
}

export function normalizeEmojiName(name: string): string {
  return name
    .trim()
    .replace(/^:+|:+$/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
}

export function validateUsername(username: string): {
  valid: boolean;
  normalized: string;
  reason?: string;
} {
  const normalized = normalizeUsername(username);
  if (normalized.length < 3) {
    return { valid: false, normalized, reason: 'Mínimo 3 caracteres.' };
  }
  if (normalized.length > 24) {
    return { valid: false, normalized, reason: 'Máximo 24 caracteres.' };
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'Solo letras, números, puntos y guiones bajos.',
    };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.')) {
    return {
      valid: false,
      normalized,
      reason: 'No puede empezar ni terminar con punto.',
    };
  }
  if (normalized.includes('..')) {
    return {
      valid: false,
      normalized,
      reason: 'No uses dos puntos seguidos.',
    };
  }
  return { valid: true, normalized };
}

export function isSafeMediaUrl(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (value.startsWith('/api/uploads/')) {
    return /^\/api\/uploads\/[a-zA-Z0-9._-]+$/.test(value) && !value.includes('..');
  }
  if (value.length > 350_000) return false;
  if (value.startsWith('https://')) {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    return true;
  }
  return false;
}

export function isSafeAvatarUrl(value: string | null | undefined): boolean {
  return isSafeMediaUrl(value);
}

export function isValidHexColor(value: string | null | undefined): boolean {
  if (!value) return false;
  return HEX_COLOR_REGEX.test(value);
}

export function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function generateBotToken(): string {
  return `hbot_${crypto.randomBytes(24).toString('base64url')}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateOtpCode(): string {
  return crypto.randomInt(1000, 10000).toString();
}

export function generateInviteCode(): string {
  return crypto.randomBytes(5).toString('base64url').slice(0, 8);
}

export function hashOtpCode(code: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .createHash('sha256')
    .update(`${salt}:${code}`)
    .digest('hex');
  return `${salt}:${hash}`;
}

export function verifyOtpCode(code: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actual = crypto
    .createHash('sha256')
    .update(`${salt}:${code}`)
    .digest();
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0]?.trim() === 'https') {
    return true;
  }
  return req.secure;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function isTrustedMutationRequest(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'HiloApp') {
    return true;
  }
  const origin = req.headers.origin;
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0]?.trim()
      : undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') {
    return fwd.split(',')[0]?.trim() || 'unknown';
  }
  return req.socket.remoteAddress || 'unknown';
}
