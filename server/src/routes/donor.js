import { Router } from 'express';
import { query } from '../db.js';
import { ah, requireAuth, requireRole } from '../auth.js';
import { canDonateTo, isEligible } from '../rules.js';
import { getProfile } from '../profiles.js';

const r = Router();
r.use(requireAuth, requireRole('donor'));

// Everything the donor dashboard needs, in one call (respects donor's personal radiusKm)
r.get('/dashboard', ah(async (req, res) => {
  const me = await getProfile(req.user.id, 'donor');
  const ready = me.available && isEligible(me) && me.lat != null;
  const radiusKm = me.radiusKm || 25;

  const alerts = ready ? (await query(
    `SELECT r.id, r.blood_group AS "group", r.units, r.urgency, r.note, r.created_at AS "createdAt",
            u.name AS "hospitalName", h.address, h.lat, h.lng,
            haversine_km($3, $4, h.lat, h.lng) AS km, resp.status AS response
     FROM requests r
     JOIN hospitals h ON h.user_id = r.hospital_id
     JOIN users u ON u.id = h.user_id
     LEFT JOIN responses resp ON resp.request_id = r.id AND resp.donor_id = $1
     WHERE r.status = 'Open' AND h.verified AND u.is_active AND r.blood_group = ANY($2)
       AND haversine_km($3, $4, h.lat, h.lng) <= $5
     ORDER BY CASE r.urgency WHEN 'Critical' THEN 0 WHEN 'Urgent' THEN 1 ELSE 2 END, km`,
    [me.id, canDonateTo(me.group), me.lat, me.lng, radiusKm],
  )).rows : [];

  const responses = (await query(
    `SELECT r.id, r.blood_group AS "group", r.created_at AS "createdAt", r.status AS "requestStatus",
            u.name AS "hospitalName", resp.status AS response
     FROM responses resp JOIN requests r ON r.id = resp.request_id
     JOIN users u ON u.id = r.hospital_id
     WHERE resp.donor_id = $1 ORDER BY resp.updated_at DESC LIMIT 50`, [me.id])).rows;

  const donations = (await query(
    `SELECT d.id, d.certificate_no AS "certificateNo", d.donated_at AS "donatedAt", u.name AS "hospitalName"
     FROM donations d JOIN users u ON u.id = d.hospital_id
     WHERE d.donor_id = $1 ORDER BY d.donated_at DESC`, [me.id])).rows;

  res.json({ me, ready, radiusKm, alerts, responses, donations });
}));

export default r;
