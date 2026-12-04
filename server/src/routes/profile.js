import { Router } from 'express';
import { query } from '../db.js';
import { ah, HttpError, requireAuth, requireRole } from '../auth.js';
import { parse, donorProfileSchema, hospitalProfileSchema } from '../validation.js';
import { getProfile } from '../profiles.js';

const r = Router();
r.use(requireAuth);

r.put('/', requireRole('donor', 'hospital'), ah(async (req, res) => {
  const { id, role } = req.user;
  if (role === 'donor') {
    const d = parse(donorProfileSchema, req.body);
    const last = (await query('SELECT max(donated_at)::date::text AS d FROM donations WHERE donor_id = $1', [id])).rows[0].d;
    if (last && (!d.lastDonation || d.lastDonation < last)) throw new HttpError(400, `Last donation can't be earlier than ${last}, which a hospital recorded`);
    await query('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [d.name, d.phone, id]);
    await query(
      `UPDATE donors SET sex=$1, date_of_birth=$2, weight_kg=$3, last_donation=$4, available=$5, lat=$6, lng=$7, address=$8, radius_km=$9 WHERE user_id=$10`,
      [d.sex, d.dateOfBirth, d.weight, d.lastDonation || null, d.available, d.lat, d.lng, d.address, d.radiusKm, id],
    );
  } else {
    const d = parse(hospitalProfileSchema, req.body);
    await query('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [d.name, d.phone, id]);
    await query(
      `UPDATE hospitals
       SET address=$1, lat=$2, lng=$3, registration_no=$4,
           signatory_name=COALESCE($5, signatory_name),
           document_name=COALESCE($6, document_name),
           document_data=COALESCE($7, document_data)
       WHERE user_id=$8`,
      [
        d.address, d.lat, d.lng, d.registrationNo || null,
        d.signatoryName || null, d.documentName || null, d.documentData || null, id,
      ],
    );
  }
  res.json({ user: await getProfile(id, role) });
}));

r.post('/availability', requireRole('donor'), ah(async (req, res) => {
  if (typeof req.body?.available !== 'boolean') throw new HttpError(400, 'available must be true or false');
  await query('UPDATE donors SET available = $1 WHERE user_id = $2', [req.body.available, req.user.id]);
  res.json({ user: await getProfile(req.user.id, 'donor') });
}));

export default r;
