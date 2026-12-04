import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { tx, query } from '../db.js';
import { config } from '../config.js';
import { ah, HttpError, requireAuth, setSession, clearSession, recordAudit } from '../auth.js';
import {
  parse, registerSchema, loginSchema, passwordSchema,
  forgotPasswordSchema, resetPasswordSchema, verifyEmailSchema,
} from '../validation.js';
import { getProfile } from '../profiles.js';
import { notify } from '../services/notify.js';
import { renderEmail, sendMail } from '../services/mailer.js';

const r = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try again in a few minutes' } });
const DUMMY = bcrypt.hashSync('not-a-real-password', 12);
const hashTok = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

async function issueToken(db, userId, purpose, hours = 24) {
  const raw = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  await db.query(
    'INSERT INTO verification_tokens (user_id, token_hash, purpose, expires_at) VALUES ($1,$2,$3,$4)',
    [userId, hashTok(raw), purpose, expiresAt],
  );
  return raw;
}

r.post('/register', limiter, ah(async (req, res) => {
  const d = parse(registerSchema, req.body);
  const email = d.email.toLowerCase();
  const hash = await bcrypt.hash(d.password, 12);
  let out;
  try {
    out = await tx(async (c) => {
      const u = await c.query('INSERT INTO users (role, email, password_hash, name, phone) VALUES ($1,$2,$3,$4,$5) RETURNING id', [d.role, email, hash, d.name, d.phone]);
      const uid = u.rows[0].id;
      if (d.role === 'donor') {
        await c.query(
          `INSERT INTO donors (user_id, blood_group, sex, date_of_birth, weight_kg, last_donation, lat, lng, address, radius_km)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [uid, d.group, d.sex, d.dateOfBirth, d.weight, d.lastDonation || null, d.lat, d.lng, d.address, d.radiusKm],
        );
      } else {
        await c.query(
          'INSERT INTO hospitals (user_id, address, lat, lng, registration_no, document_name, document_data) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [uid, d.address, d.lat, d.lng, d.registrationNo || null, d.documentName || null, d.documentData || null],
        );
      }
      const verifyToken = await issueToken(c, uid, 'verify_email', 24);
      await recordAudit(c, uid, 'user_registered', 'user', uid, `role=${d.role}`);
      return { uid, verifyToken };
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That email is already registered. Log in instead.');
    throw e;
  }

  const verifyUrl = `${config.appUrl}/#/verify-email?token=${out.verifyToken}`;
  sendMail({
    to: email,
    subject: 'Verify your BloodBridge email',
    text: `Hello ${d.name},\n\nConfirm your email address:\n${verifyUrl}`,
    html: renderEmail({ title: 'Verify your BloodBridge email', body: `Hello ${d.name}, please confirm your email address.`, link: verifyUrl, linkText: 'Verify email' }),
  }).catch((e) => console.error('verify email failed:', e.message));

  if (d.role === 'hospital') {
    const admins = await query("SELECT id, email FROM users WHERE role = 'admin' AND is_active");
    for (const a of admins.rows) notify(a.id, { type: 'hospital_pending', title: 'Hospital awaiting verification', body: `${d.name} registered and needs review.`, email: a.email, linkText: 'Review hospitals' });
  }
  setSession(res, { id: out.uid, role: d.role });
  res.status(201).json({ user: await getProfile(out.uid, d.role) });
}));

r.post('/login', limiter, ah(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const { rows } = await query('SELECT id, role, password_hash, is_active AS "isActive" FROM users WHERE lower(email) = lower($1)', [email]);
  const ok = await bcrypt.compare(password, rows[0]?.password_hash || DUMMY);
  if (!rows[0] || !ok) throw new HttpError(401, 'Wrong email or password');
  if (!rows[0].isActive) throw new HttpError(403, 'This account has been disabled by an admin');
  setSession(res, rows[0]);
  res.json({ user: await getProfile(rows[0].id, rows[0].role) });
}));

r.post('/logout', (req, res) => { clearSession(res); res.status(204).end(); });

r.get('/me', requireAuth, ah(async (req, res) => {
  res.json({ user: await getProfile(req.user.id, req.user.role) });
}));

r.post('/verify-email', limiter, ah(async (req, res) => {
  const { token } = parse(verifyEmailSchema, req.body);
  const tok = (await query(
    "SELECT id, user_id, expires_at FROM verification_tokens WHERE token_hash = $1 AND purpose = 'verify_email' AND used_at IS NULL",
    [hashTok(token)],
  )).rows[0];
  if (!tok) throw new HttpError(400, 'Invalid or already used verification link');
  if (new Date(tok.expires_at) < new Date()) throw new HttpError(400, 'Verification link expired');
  await tx(async (c) => {
    await c.query('UPDATE users SET email_verified = true WHERE id = $1', [tok.user_id]);
    await c.query('UPDATE verification_tokens SET used_at = now() WHERE id = $1', [tok.id]);
    await recordAudit(c, tok.user_id, 'email_verified', 'user', tok.user_id);
  });
  res.json({ ok: true, message: 'Email verified successfully.' });
}));

r.post('/resend-verification', requireAuth, limiter, ah(async (req, res) => {
  if (req.user.emailVerified) return res.json({ ok: true, message: 'Email is already verified.' });
  const raw = await issueToken({ query }, req.user.id, 'verify_email', 24);
  const verifyUrl = `${config.appUrl}/#/verify-email?token=${raw}`;
  await sendMail({
    to: req.user.email,
    subject: 'Verify your BloodBridge email',
    text: `Hello ${req.user.name},\n\nConfirm your email address:\n${verifyUrl}`,
    html: renderEmail({ title: 'Verify your BloodBridge email', body: `Hello ${req.user.name}, please confirm your email address.`, link: verifyUrl, linkText: 'Verify email' }),
  }).catch((e) => console.error('resend verify failed:', e.message));
  res.json({ ok: true, message: 'Verification email sent.' });
}));

r.post('/forgot-password', limiter, ah(async (req, res) => {
  const { email } = parse(forgotPasswordSchema, req.body);
  const user = (await query('SELECT id, name, email, is_active FROM users WHERE lower(email) = lower($1)', [email])).rows[0];
  if (user && user.is_active) {
    const raw = await issueToken({ query }, user.id, 'reset_password', 2);
    await recordAudit({ query }, user.id, 'password_reset_requested', 'user', user.id);
    const resetUrl = `${config.appUrl}/#/reset-password?token=${raw}`;
    sendMail({
      to: user.email,
      subject: 'Reset your BloodBridge password',
      text: `Hello ${user.name},\n\nReset your password within 2 hours:\n${resetUrl}`,
      html: renderEmail({ title: 'Reset your password', body: `Hello ${user.name}, click below to choose a new password (valid for 2 hours).`, link: resetUrl, linkText: 'Reset password' }),
    }).catch((e) => console.error('reset email failed:', e.message));
  }
  res.json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' });
}));

r.post('/reset-password', limiter, ah(async (req, res) => {
  const { token, password } = parse(resetPasswordSchema, req.body);
  const tok = (await query(
    "SELECT id, user_id, expires_at FROM verification_tokens WHERE token_hash = $1 AND purpose = 'reset_password' AND used_at IS NULL",
    [hashTok(token)],
  )).rows[0];
  if (!tok) throw new HttpError(400, 'Invalid or already used password reset link');
  if (new Date(tok.expires_at) < new Date()) throw new HttpError(400, 'Password reset link expired');
  const hash = await bcrypt.hash(password, 12);
  await tx(async (c) => {
    await c.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, tok.user_id]);
    await c.query('UPDATE verification_tokens SET used_at = now() WHERE id = $1', [tok.id]);
    await recordAudit(c, tok.user_id, 'password_reset_completed', 'user', tok.user_id);
  });
  res.json({ ok: true, message: 'Password updated. You can now log in.' });
}));

r.post('/password', requireAuth, limiter, ah(async (req, res) => {
  const { current, next } = parse(passwordSchema, req.body);
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(current, rows[0].password_hash))) throw new HttpError(400, 'Current password is wrong');
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(next, 12), req.user.id]);
  await recordAudit({ query }, req.user.id, 'password_changed', 'user', req.user.id);
  res.status(204).end();
}));

export default r;
