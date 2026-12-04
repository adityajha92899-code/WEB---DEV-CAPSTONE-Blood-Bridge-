import { query } from '../db.js';
import { distanceKm } from '../rules.js';
import { matchDonors } from '../matching.js';
import { notify } from './notify.js';

// Re-alert donors whose rest period ended while verified requests remain open
export async function runRealertSweep() {
  const { rows: openReqs } = await query(
    `SELECT r.id, r.blood_group AS "group", r.units, r.urgency, r.note,
            h.user_id AS "hospitalId", h.lat, h.lng, u.name AS "hospitalName"
     FROM requests r
     JOIN hospitals h ON h.user_id = r.hospital_id
     JOIN users u ON u.id = h.user_id
     WHERE r.status = 'Open' AND h.verified AND u.is_active`,
  );

  let donorsAlerted = 0;
  for (const req of openReqs) {
    const cands = await matchDonors(req, { lat: req.lat, lng: req.lng });
    if (!cands.length) continue;

    const { rows: alerted } = await query('SELECT donor_id FROM request_alerts WHERE request_id = $1', [req.id]);
    const { rows: responded } = await query('SELECT donor_id FROM responses WHERE request_id = $1', [req.id]);
    const skip = new Set([...alerted.map((a) => a.donor_id), ...responded.map((r) => r.donor_id)]);

    for (const donor of cands) {
      if (skip.has(donor.id)) continue;
      await query('INSERT INTO request_alerts (request_id, donor_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.id, donor.id]);
      const km = distanceKm({ lat: req.lat, lng: req.lng }, donor).toFixed(1);
      await notify(donor.id, {
        type: 'new_request',
        title: `${req.urgency}: ${req.group} blood needed ${km} km away`,
        body: `You are eligible again! ${req.hospitalName} needs ${req.units} unit(s) of ${req.group}.${req.note ? ' ' + req.note : ''}`,
        requestId: req.id,
        email: donor.email,
        linkText: 'View and respond',
      });
      donorsAlerted += 1;
    }
  }
  return { requestsChecked: openReqs.length, donorsAlerted };
}
