import { query } from './db.js';
import { CAN_RECEIVE, isEligible } from './rules.js';
import { DONOR_SQL } from './profiles.js';

// Donors who could give to this request: active, compatible group, available, eligible, within donor's radius.
export async function matchDonors(request, hospital, db = { query }) {
  const { rows } = await db.query(
    `${DONOR_SQL}
     WHERE u.is_active AND d.available AND d.lat IS NOT NULL AND d.blood_group = ANY($1)
       AND haversine_km($2, $3, d.lat, d.lng) <= d.radius_km`,
    [CAN_RECEIVE[request.group], hospital.lat, hospital.lng],
  );
  return rows.filter((d) => isEligible(d));
}
