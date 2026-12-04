import { Router } from 'express';
import { query } from '../db.js';
import { ah, requireAuth } from '../auth.js';
import { addClient } from '../services/hub.js';

const r = Router();
r.use(requireAuth);

// Server-Sent Events stream: one long-lived connection per open browser tab
r.get('/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 4000\n\n');
  res.write('event: ready\ndata: {}\n\n');
  const remove = addClient(req.user.id, res);
  const beat = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(beat); remove(); });
});

r.get('/notifications', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT id, type, title, body, request_id AS "requestId", created_at AS "createdAt", read_at AS "readAt"
     FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user.id]);
  const unread = (await query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id])).rows[0].n;
  res.json({ notifications: rows, unread });
}));

r.post('/notifications/read', ah(async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.status(204).end();
}));

export default r;
