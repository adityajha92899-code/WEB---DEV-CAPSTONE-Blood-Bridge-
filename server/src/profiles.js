import { query } from './db.js';

const DONOR_SQL = `
  SELECT u.id, u.role, u.email, u.name, u.phone,
         u.email_verified AS "emailVerified", u.is_active AS "isActive",
         d.blood_group AS "group", d.sex, d.date_of_birth AS "dateOfBirth",
         date_part('year', age(d.date_of_birth))::int AS age,
         d.weight_kg AS weight, d.last_donation AS "lastDonation", d.available,
         d.lat, d.lng, d.address, d.radius_km AS "radiusKm"
  FROM users u JOIN donors d ON d.user_id = u.id`;

const HOSPITAL_SQL = `
  SELECT u.id, u.role, u.email, u.name, u.phone,
         u.email_verified AS "emailVerified", u.is_active AS "isActive",
         h.address, h.lat, h.lng, h.verified, h.registration_no AS "registrationNo",
         h.document_name AS "documentName", h.signatory_name AS "signatoryName"
  FROM users u JOIN hospitals h ON h.user_id = u.id`;

export async function getProfile(userId, role, db = { query }) {
  if (role === 'donor') return (await db.query(DONOR_SQL + ' WHERE u.id = $1', [userId])).rows[0];
  if (role === 'hospital') return (await db.query(HOSPITAL_SQL + ' WHERE u.id = $1', [userId])).rows[0];
  return (await db.query('SELECT id, role, email, name, phone, email_verified AS "emailVerified", is_active AS "isActive" FROM users WHERE id = $1', [userId])).rows[0];
}

export { DONOR_SQL, HOSPITAL_SQL };
