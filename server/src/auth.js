import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';
import { HttpError } from './errors.js';

const COOKIE = 'bb_token';
const CSRF_COOKIE = 'bb_csrf';
const WEEK = 7 * 86400 * 1000;

export function setSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });
  const csrf = crypto.randomBytes(24).toString('base64url');
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: WEEK, path: '/' });
  res.cookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'lax', secure: config.isProd, maxAge: WEEK, path: '/' });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
  res.clearCookie(CSRF_COOKIE, { path: '/' });
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) return res.status(401).json({ error: 'Please log in' });
    const payload = jwt.verify(token, config.jwtSecret);
    const { rows } = await query(
      'SELECT id, role, email, name, phone, email_verified AS "emailVerified", is_active AS "isActive" FROM users WHERE id = $1',
      [payload.sub],
    );
    if (!rows[0]) return res.status(401).json({ error: 'Account no longer exists' });
    if (!rows[0].isActive) return res.status(403).json({ error: 'This account has been disabled by an admin' });

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const cookieCsrf = req.cookies?.[CSRF_COOKIE];
      const headerCsrf = req.get('X-CSRF-Token');
      if (cookieCsrf && (!headerCsrf || headerCsrf !== cookieCsrf)) {
        return res.status(403).json({ error: 'Invalid or missing CSRF token' });
      }
    }

    req.user = rows[0];
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed for your account type' });

export async function recordAudit(db, actorId, action, targetType, targetId, details = '') {
  await db.query(
    'INSERT INTO audit_logs (actor_id, action, target_type, target_id, details) VALUES ($1,$2,$3,$4,$5)',
    [actorId || null, action, targetType, String(targetId), String(details).slice(0, 300)],
  );
}

export { HttpError };
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
