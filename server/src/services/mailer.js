import nodemailer from 'nodemailer';
import { config } from '../config.js';

const { mail } = config;
let smtp = null;
if (!mail.resendKey && mail.smtpHost) {
  smtp = nodemailer.createTransport({
    host: mail.smtpHost,
    port: mail.smtpPort,
    secure: mail.smtpPort === 465,
    auth: mail.smtpUser ? { user: mail.smtpUser, pass: mail.smtpPass } : undefined,
  });
}

export const mailMode = mail.resendKey ? 'resend' : smtp ? 'smtp' : 'console';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function renderEmail({ title, body, link, linkText }) {
  return `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#14213d">
  <h2 style="color:#c8102e;margin-bottom:8px">${esc(title)}</h2>
  <p style="line-height:1.5">${esc(body)}</p>
  ${link ? `<p><a href="${esc(link)}" style="background:#c8102e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(linkText || 'Open BloodBridge')}</a></p>` : ''}
  <p style="color:#5b667a;font-size:12px">BloodBridge. Final donor screening is always done by medical staff.</p></div>`;
}

// Returns true if handed to a real provider, false if only logged
export async function sendMail({ to, subject, html, text }) {
  if (mailMode === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mail.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: mail.from, to: [to], subject, html, text }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    return true;
  }
  if (mailMode === 'smtp') {
    await smtp.sendMail({ from: mail.from, to, subject, html, text });
    return true;
  }
  console.log(`[mail:console] to=${to} subject="${subject}"\n${text || ''}`);
  return false;
}
