import { query } from '../db.js';
import { config } from '../config.js';
import { push } from './hub.js';
import { renderEmail, sendMail } from './mailer.js';

const MAX_ATTEMPTS = 3;

async function attemptEmail(notificationId, email, title, body, link, linkText, currentAttempts = 0) {
  const attempts = currentAttempts + 1;
  try {
    const sent = await sendMail({
      to: email,
      subject: title,
      text: `${title}\n\n${body}\n\n${config.appUrl}${link}`,
      html: renderEmail({ title, body, link: config.appUrl + link, linkText }),
    });
    if (sent) {
      await query(
        'UPDATE notifications SET emailed = true, attempts = $1, next_retry_at = NULL, last_error = \'\' WHERE id = $2',
        [attempts, notificationId],
      );
      return true;
    }
    await query('UPDATE notifications SET attempts = $1 WHERE id = $2', [attempts, notificationId]);
    return false;
  } catch (e) {
    const backoffMins = 2 ** attempts;
    const nextRetry = attempts < MAX_ATTEMPTS ? new Date(Date.now() + backoffMins * 60000).toISOString() : null;
    await query(
      'UPDATE notifications SET attempts = $1, next_retry_at = $2, last_error = $3 WHERE id = $4',
      [attempts, nextRetry, String(e.message || e).slice(0, 250), notificationId],
    ).catch(() => {});
    console.error('email failed:', e.message);
    return false;
  }
}

// Store a notification, push it live, and (optionally) email it with retry queue. Never throws.
export async function notify(userId, { type, title, body = '', requestId = null, email = null, link = '/#/dashboard', linkText }) {
  try {
    const { rows } = await query(
      `INSERT INTO notifications (user_id, type, title, body, request_id) VALUES ($1,$2,$3,$4,$5)
       RETURNING id, type, title, body, request_id AS "requestId", created_at AS "createdAt", read_at AS "readAt"`,
      [userId, type, title, body, requestId],
    );
    const n = rows[0];
    await push(userId, 'notification', n, { query });
    if (email) {
      attemptEmail(n.id, email, title, body, link, linkText, 0);
    }
    return n;
  } catch (e) {
    console.error('notify failed:', e.message);
    return null;
  }
}

export async function processEmailRetries() {
  const { rows } = await query(
    `SELECT n.id, n.title, n.body, n.attempts, u.email
     FROM notifications n
     JOIN users u ON u.id = n.user_id
     WHERE n.emailed = false AND n.next_retry_at IS NOT NULL AND n.next_retry_at <= now() AND n.attempts < $1
     ORDER BY n.created_at ASC LIMIT 25`,
    [MAX_ATTEMPTS],
  );
  let sent = 0;
  for (const row of rows) {
    const ok = await attemptEmail(row.id, row.email, row.title, row.body, '/#/dashboard', 'Open BloodBridge', row.attempts);
    if (ok) sent += 1;
  }
  return { processed: rows.length, sent };
}
