import { Router } from 'express';
import { query } from '../db.js';
import { ah, requireAuth, HttpError } from '../auth.js';
import { writeCertificate } from '../services/certificate.js';

export const publicRouter = Router();

publicRouter.get('/open-requests', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT r.id, r.blood_group AS "group", r.units, r.urgency, u.name AS "hospitalName"
     FROM requests r JOIN hospitals h ON h.user_id = r.hospital_id JOIN users u ON u.id = h.user_id
     WHERE r.status = 'Open' AND h.verified AND u.is_active
     ORDER BY CASE r.urgency WHEN 'Critical' THEN 0 WHEN 'Urgent' THEN 1 ELSE 2 END, r.created_at DESC LIMIT 20`);
  res.json({ requests: rows });
}));

publicRouter.get('/stats', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT (SELECT count(*)::int FROM donors d JOIN users u ON u.id = d.user_id WHERE u.is_active) AS donors,
            (SELECT count(*)::int FROM donations) AS donations,
            (SELECT count(*)::int FROM hospitals h JOIN users u ON u.id = h.user_id WHERE h.verified AND u.is_active) AS hospitals,
            (SELECT count(*)::int FROM requests r JOIN hospitals h ON h.user_id = r.hospital_id WHERE r.status = 'Open' AND h.verified) AS open`);
  res.json(rows[0]);
}));

export const certificateRouter = Router();
certificateRouter.get('/:id', requireAuth, ah(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new HttpError(400, 'Invalid id');
  const { rows } = await query(
    `SELECT d.id, d.donor_id, d.hospital_id, d.donated_at AS "donatedAt", d.certificate_no AS "certificateNo",
            du.name AS "donorName", hu.name AS "hospitalName",
            h.signatory_name AS "signatoryName", h.registration_no AS "registrationNo"
     FROM donations d
     JOIN users du ON du.id = d.donor_id
     JOIN users hu ON hu.id = d.hospital_id
     JOIN hospitals h ON h.user_id = d.hospital_id
     WHERE d.id = $1`, [req.params.id]);
  const d = rows[0];
  if (!d) throw new HttpError(404, 'Certificate not found');
  const { id, role } = req.user;
  if (!(role === 'admin' || id === d.donor_id || id === d.hospital_id)) throw new HttpError(403, 'Not your certificate');
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${d.certificateNo}.pdf"` });
  writeCertificate(res, d);
}));
