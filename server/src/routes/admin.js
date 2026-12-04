import { Router } from 'express';
import { query } from '../db.js';
import { ah, HttpError, requireAuth, requireRole, recordAudit } from '../auth.js';
import { GROUPS, isEligible } from '../rules.js';
import { DONOR_SQL } from '../profiles.js';
import { parse, verifySchema, userStatusSchema, reportRange } from '../validation.js';
import { notify, processEmailRetries } from '../services/notify.js';
import { runRealertSweep } from '../services/realert.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

r.get('/hospitals', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.phone, h.address, h.registration_no AS "registrationNo",
            h.document_name AS "documentName", (h.document_data IS NOT NULL AND h.document_data <> '') AS "hasDocument",
            h.verified, u.created_at AS "createdAt"
     FROM hospitals h JOIN users u ON u.id = h.user_id ORDER BY h.verified, u.created_at DESC`);
  res.json({ hospitals: rows });
}));

r.get('/hospitals/:id/document', ah(async (req, res) => {
  const { rows } = await query(
    'SELECT registration_no AS "registrationNo", document_name AS "documentName", document_data AS "documentData" FROM hospitals WHERE user_id = $1',
    [req.params.id],
  ).catch(() => ({ rows: [] }));
  if (!rows[0]) throw new HttpError(404, 'Hospital not found');
  res.json(rows[0]);
}));

r.post('/hospitals/:id/verify', ah(async (req, res) => {
  const { verified } = parse(verifySchema, req.body);
  const { rows } = await query(
    'UPDATE hospitals SET verified = $1 WHERE user_id = $2 RETURNING user_id', [verified, req.params.id]).catch(() => ({ rows: [] }));
  if (!rows[0]) throw new HttpError(404, 'Hospital not found');
  await recordAudit({ query }, req.user.id, verified ? 'hospital_verified' : 'hospital_revoked', 'hospital', req.params.id);
  const u = (await query('SELECT email, name FROM users WHERE id = $1', [req.params.id])).rows[0];
  notify(req.params.id, {
    type: verified ? 'hospital_verified' : 'hospital_revoked',
    title: verified ? 'Your hospital is verified' : 'Your hospital verification was revoked',
    body: verified ? 'You can now send blood requests to nearby donors.' : 'You cannot send new requests until an admin verifies you again.',
    email: u.email,
  });
  res.status(204).end();
}));

r.get('/users', ah(async (req, res) => {
  const { rows } = await query(
    'SELECT id, name, email, role, email_verified AS "emailVerified", is_active AS "isActive", created_at AS "createdAt" FROM users ORDER BY created_at DESC LIMIT 200',
  );
  res.json({ users: rows });
}));

r.post('/users/:id/status', ah(async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(400, 'You cannot disable your own admin account');
  const { isActive } = parse(userStatusSchema, req.body);
  const { rows } = await query('UPDATE users SET is_active = $1 WHERE id = $2 RETURNING id', [isActive, req.params.id]).catch(() => ({ rows: [] }));
  if (!rows[0]) throw new HttpError(404, 'User not found');
  await recordAudit({ query }, req.user.id, isActive ? 'user_enabled' : 'user_disabled', 'user', req.params.id);
  res.json({ id: req.params.id, isActive });
}));

r.delete('/users/:id', ah(async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(400, 'You cannot delete your own admin account');
  const { rows } = await query('DELETE FROM users WHERE id = $1 RETURNING email', [req.params.id]).catch(() => ({ rows: [] }));
  if (!rows[0]) throw new HttpError(404, 'User not found');
  await recordAudit({ query }, req.user.id, 'user_deleted', 'user', req.params.id, `email=${rows[0].email}`);
  res.status(204).end();
}));

r.get('/audit-logs', ah(async (req, res) => {
  const { rows } = await query(
    'SELECT id, actor_id AS "actorId", action, target_type AS "targetType", target_id AS "targetId", details, created_at AS "createdAt" FROM audit_logs ORDER BY created_at DESC LIMIT 50',
  );
  res.json({ logs: rows });
}));

r.post('/re-alert', ah(async (req, res) => {
  const result = await runRealertSweep();
  await recordAudit({ query }, req.user.id, 'realert_sweep', 'system', 'requests', `alerted=${result.donorsAlerted}`);
  res.json(result);
}));

r.post('/notifications/retry', ah(async (req, res) => {
  const result = await processEmailRetries();
  res.json(result);
}));

r.get('/requests', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT r.id, r.blood_group AS "group", r.units, r.urgency, r.status, r.created_at AS "createdAt", u.name AS "hospitalName",
            (SELECT count(*)::int FROM donations d WHERE d.request_id = r.id) AS received
     FROM requests r JOIN users u ON u.id = r.hospital_id ORDER BY r.created_at DESC LIMIT 200`);
  res.json({ requests: rows });
}));

r.get('/overview', ah(async (req, res) => {
  const donors = (await query(DONOR_SQL + " WHERE u.role = 'donor' AND u.is_active")).rows;
  const ready = donors.filter((d) => d.available && isEligible(d));
  const c = (await query(
    `SELECT (SELECT count(*)::int FROM requests WHERE status = 'Open') AS open,
            (SELECT count(*)::int FROM donations) AS donations`)).rows[0];
  res.json({
    registered: donors.length, ready: ready.length, open: c.open, donations: c.donations,
    readyByGroup: Object.fromEntries(GROUPS.map((g) => [g, ready.filter((d) => d.group === g).length])),
  });
}));

// ---------- Timezone-aware Reports ----------
const iso = (d) => d.toISOString().slice(0, 10);
function range(q) {
  const p = parse(reportRange, q);
  const to = p.to || iso(new Date());
  const from = p.from || iso(new Date(Date.now() - 90 * 86400000));
  if (from > to) throw new HttpError(400, '"from" must be before "to"');
  const offset = p.tzOffset || 0;
  const fromTs = new Date(Date.parse(`${from}T00:00:00Z`) - offset * 60000).toISOString();
  const toTs = new Date(Date.parse(`${to}T00:00:00Z`) + (86400 - offset * 60) * 1000).toISOString();
  return { from, to, fromTs, toTs, offset };
}
const W = (col) => `${col} >= $1::timestamptz AND ${col} < $2::timestamptz`;

r.get('/reports', ah(async (req, res) => {
  const { from, to, fromTs, toTs, offset } = range(req.query);
  const p = [fromTs, toTs];
  const reqStats = (await query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = 'Fulfilled')::int AS fulfilled,
            count(*) FILTER (WHERE status = 'Cancelled')::int AS cancelled,
            count(*) FILTER (WHERE status = 'Open')::int AS open,
            round(avg(extract(epoch FROM (updated_at - created_at)) / 3600) FILTER (WHERE status = 'Fulfilled')::numeric, 1)::float AS "avgHoursToFulfil"
     FROM requests WHERE ${W('created_at')}`, p)).rows[0];
  const donations = (await query(`SELECT count(*)::int AS n FROM donations WHERE ${W('donated_at')}`, p)).rows[0].n;
  const byMonth = (await query(
    `SELECT to_char((donated_at AT TIME ZONE 'UTC') + ($3 || ' minutes')::interval, 'YYYY-MM') AS month, count(*)::int AS donations
     FROM donations WHERE ${W('donated_at')} GROUP BY 1 ORDER BY 1`, [fromTs, toTs, offset])).rows;
  const byGroup = (await query(
    `SELECT dn.blood_group AS "group", count(*)::int AS donations
     FROM donations x JOIN donors dn ON dn.user_id = x.donor_id WHERE ${W('x.donated_at')} GROUP BY 1 ORDER BY 2 DESC`, p)).rows;
  const demand = (await query(
    `SELECT blood_group AS "group", sum(units)::int AS units FROM requests WHERE ${W('created_at')} GROUP BY 1 ORDER BY 2 DESC`, p)).rows;
  const topHospitals = (await query(
    `SELECT u.name, count(DISTINCT r.id)::int AS requests, count(d.id)::int AS donations
     FROM requests r JOIN users u ON u.id = r.hospital_id LEFT JOIN donations d ON d.request_id = r.id
     WHERE ${W('r.created_at')} GROUP BY u.name ORDER BY donations DESC, requests DESC LIMIT 10`, p)).rows;
  const donors = (await query(DONOR_SQL + " WHERE u.role = 'donor' AND u.is_active")).rows;
  const ready = donors.filter((d) => d.available && isEligible(d));
  const supply = GROUPS.map((g) => ({ group: g, ready: ready.filter((d) => d.group === g).length, registered: donors.filter((d) => d.group === g).length }));
  res.json({
    from, to, requests: { ...reqStats, fulfilmentRate: reqStats.total ? Math.round((reqStats.fulfilled / reqStats.total) * 100) : 0 },
    donations, byMonth, byGroup, demand, topHospitals, supply,
  });
}));

const cell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const fmtOffset = (date, offsetMin) => {
  const shifted = new Date(date.getTime() + offsetMin * 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const label = offsetMin === 0 ? 'UTC' : `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `${shifted.toISOString().slice(0, 16).replace('T', ' ')} ${label}`;
};

r.get('/reports.csv', ah(async (req, res) => {
  const { from, to, fromTs, toTs, offset } = range(req.query);
  const { rows } = await query(
    `SELECT r.created_at, u.name AS hospital, r.blood_group, r.units, r.urgency, r.status,
            (SELECT count(*) FROM donations d WHERE d.request_id = r.id) AS donations, r.updated_at
     FROM requests r JOIN users u ON u.id = r.hospital_id WHERE ${W('r.created_at')} ORDER BY r.created_at`, [fromTs, toTs]);
  const head = ['created_at', 'hospital', 'blood_group', 'units', 'urgency', 'status', 'donations_recorded', 'last_updated'];
  const lines = [head.join(',')].concat(rows.map((x) =>
    [fmtOffset(x.created_at, offset), x.hospital, x.blood_group, x.units, x.urgency, x.status, x.donations, fmtOffset(x.updated_at, offset)].map(cell).join(',')));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="bloodbridge-report-${from}-to-${to}.csv"` });
  res.send(lines.join('\n') + '\n');
}));

export default r;
