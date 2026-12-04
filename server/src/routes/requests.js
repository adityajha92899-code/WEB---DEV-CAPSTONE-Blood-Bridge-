import { Router } from 'express';
import { query, tx } from '../db.js';
import { ah, HttpError, requireAuth, requireRole, recordAudit } from '../auth.js';
import { CAN_RECEIVE, distanceKm, isEligible } from '../rules.js';
import { DONOR_SQL, getProfile } from '../profiles.js';
import { matchDonors } from '../matching.js';
import { parse, requestSchema, respondSchema, donationSchema } from '../validation.js';
import { notify } from '../services/notify.js';
import { push } from '../services/hub.js';

const r = Router();
r.use(requireAuth);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idParam = (req) => {
  if (!UUID.test(req.params.id)) throw new HttpError(400, 'Invalid id');
  return req.params.id;
};

// ---------- Hospital: list own requests with donors (includes coordinates for hospital map; phone masked until accepted) ----------
r.get('/mine', requireRole('hospital'), ah(async (req, res) => {
  const me = await getProfile(req.user.id, 'hospital');
  const reqs = (await query(
    `SELECT id, blood_group AS "group", units, urgency, note, status, created_at AS "createdAt"
     FROM requests WHERE hospital_id = $1 ORDER BY created_at DESC LIMIT 100`, [me.id])).rows;
  if (!reqs.length) return res.json({ requests: [] });

  const ids = reqs.map((x) => x.id);
  const resp = (await query('SELECT request_id, donor_id, status FROM responses WHERE request_id = ANY($1)', [ids])).rows;
  const donorIds = [...new Set(resp.map((x) => x.donor_id))];
  const donors = donorIds.length ? (await query(DONOR_SQL + ' WHERE u.id = ANY($1)', [donorIds])).rows : [];
  const byId = new Map(donors.map((d) => [d.id, d]));

  const out = [];
  for (const q of reqs) {
    const mine = resp.filter((x) => x.request_id === q.id);
    const people = mine.map((x) => {
      const d = byId.get(x.donor_id);
      const shared = x.status === 'accepted' || x.status === 'donated';
      return {
        id: d.id, name: d.name, group: d.group, response: x.status,
        lat: d.lat, lng: d.lng,
        km: d.lat != null ? distanceKm(me, d) : null,
        phone: shared ? d.phone : null,
        canRecord: x.status === 'accepted' && isEligible(d),
      };
    });
    if (q.status === 'Open') {
      const cands = await matchDonors(q, me);
      for (const d of cands) {
        if (people.some((p) => p.id === d.id)) continue;
        people.push({ id: d.id, name: d.name, group: d.group, response: null, lat: d.lat, lng: d.lng, km: distanceKm(me, d), phone: null, canRecord: false });
      }
    }
    people.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
    out.push({ ...q, received: mine.filter((x) => x.status === 'donated').length, people });
  }
  res.json({ requests: out });
}));

// ---------- Hospital: create ----------
r.post('/', requireRole('hospital'), ah(async (req, res) => {
  const d = parse(requestSchema, req.body);
  const me = await getProfile(req.user.id, 'hospital');
  if (!me.verified) throw new HttpError(403, 'An admin must verify this hospital before it can send requests');
  const created = (await query(
    `INSERT INTO requests (hospital_id, blood_group, units, urgency, note) VALUES ($1,$2,$3,$4,$5)
     RETURNING id, blood_group AS "group", units, urgency, note, status, created_at AS "createdAt"`,
    [me.id, d.group, d.units, d.urgency, d.note])).rows[0];

  const donors = await matchDonors(created, me);
  for (const donor of donors) {
    await query('INSERT INTO request_alerts (request_id, donor_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [created.id, donor.id]);
    const km = distanceKm(me, donor).toFixed(1);
    notify(donor.id, {
      type: 'new_request',
      title: `${created.urgency}: ${created.group} blood needed ${km} km away`,
      body: `${me.name} needs ${created.units} unit(s) of ${created.group}.${created.note ? ' ' + created.note : ''}`,
      requestId: created.id, email: donor.email, linkText: 'View and respond',
    });
  }
  res.status(201).json({ request: created, alerted: donors.length });
}));

// ---------- Hospital: cancel ----------
r.post('/:id/cancel', requireRole('hospital'), ah(async (req, res) => {
  const id = idParam(req);
  const out = await tx(async (c) => {
    const row = (await c.query('SELECT id, status, blood_group FROM requests WHERE id = $1 AND hospital_id = $2 FOR UPDATE', [id, req.user.id])).rows[0];
    if (!row) throw new HttpError(404, 'Request not found');
    if (row.status !== 'Open') throw new HttpError(409, `Request is already ${row.status.toLowerCase()}`);
    await c.query("UPDATE requests SET status = 'Cancelled', updated_at = now() WHERE id = $1", [id]);
    const accepted = (await c.query(
      "SELECT u.id, u.email FROM responses r JOIN users u ON u.id = r.donor_id WHERE r.request_id = $1 AND r.status = 'accepted'", [id])).rows;
    return { row, accepted };
  });
  for (const a of out.accepted) {
    notify(a.id, { type: 'request_cancelled', title: 'A request you accepted was cancelled', body: `${req.user.name} no longer needs ${out.row.blood_group} blood. Thank you for responding.`, requestId: id, email: a.email });
  }
  res.status(204).end();
}));

// ---------- Donor: accept / decline ----------
r.post('/:id/respond', requireRole('donor'), ah(async (req, res) => {
  const id = idParam(req);
  const { answer } = parse(respondSchema, req.body);
  const info = await tx(async (c) => {
    const q = (await c.query(
      `SELECT r.id, r.status, r.blood_group AS "group", r.hospital_id, h.lat, h.lng, h.verified, u.name AS "hospitalName", u.email AS "hospitalEmail"
       FROM requests r JOIN hospitals h ON h.user_id = r.hospital_id JOIN users u ON u.id = h.user_id
       WHERE r.id = $1 FOR UPDATE OF r`, [id])).rows[0];
    if (!q) throw new HttpError(404, 'Request not found');
    if (q.status !== 'Open') throw new HttpError(409, `This request is ${q.status.toLowerCase()}`);
    const prev = (await c.query('SELECT status FROM responses WHERE request_id = $1 AND donor_id = $2', [id, req.user.id])).rows[0];
    if (prev?.status === 'donated') throw new HttpError(409, 'Your donation for this request is already recorded');
    const me = await getProfile(req.user.id, 'donor', c);
    const radius = me.radiusKm || 25;
    if (answer === 'accepted') {
      if (!q.verified) throw new HttpError(403, 'This hospital is not verified');
      if (!me.available) throw new HttpError(403, 'Turn on availability first');
      if (!isEligible(me)) throw new HttpError(403, 'You are not eligible to donate right now');
      if (!CAN_RECEIVE[q.group].includes(me.group)) throw new HttpError(403, 'Your blood group is not compatible with this request');
      if (me.lat == null || distanceKm(q, me) > radius) throw new HttpError(403, `This hospital is outside your ${radius} km range`);
    }
    await c.query(
      `INSERT INTO responses (request_id, donor_id, status) VALUES ($1,$2,$3)
       ON CONFLICT (request_id, donor_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
      [id, req.user.id, answer]);
    return { q, me };
  });
  if (answer === 'accepted') {
    notify(info.q.hospital_id, {
      type: 'donor_accepted', title: `A ${info.me.group} donor accepted your ${info.q.group} request`,
      body: `${info.me.name} is willing to donate. Their phone number is now visible on your dashboard.`,
      requestId: id, email: info.q.hospitalEmail, linkText: 'See donor details',
    });
  } else {
    await push(info.q.hospital_id, 'refresh', { requestId: id }, { query });
  }
  res.status(204).end();
}));

// ---------- Hospital: record a donation ----------
r.post('/:id/donations', requireRole('hospital'), ah(async (req, res) => {
  const id = idParam(req);
  const { donorId } = parse(donationSchema, req.body);
  const out = await tx(async (c) => {
    const q = (await c.query('SELECT id, status, units, blood_group AS "group" FROM requests WHERE id = $1 AND hospital_id = $2 FOR UPDATE', [id, req.user.id])).rows[0];
    if (!q) throw new HttpError(404, 'Request not found');
    if (q.status !== 'Open') throw new HttpError(409, `Request is already ${q.status.toLowerCase()}`);
    await c.query('SELECT 1 FROM donors WHERE user_id = $1 FOR UPDATE', [donorId]);
    const resp = (await c.query('SELECT status FROM responses WHERE request_id = $1 AND donor_id = $2 FOR UPDATE', [id, donorId])).rows[0];
    if (resp?.status !== 'accepted') throw new HttpError(409, 'This donor has not accepted the request');
    const donor = await getProfile(donorId, 'donor', c);
    if (!isEligible(donor)) throw new HttpError(409, 'Donor is not eligible to donate right now');
    const don = (await c.query('INSERT INTO donations (request_id, donor_id, hospital_id) VALUES ($1,$2,$3) RETURNING id, certificate_no AS "certificateNo"', [id, donorId, req.user.id])).rows[0];
    await c.query("UPDATE responses SET status = 'donated', updated_at = now() WHERE request_id = $1 AND donor_id = $2", [id, donorId]);
    await c.query('UPDATE donors SET last_donation = current_date WHERE user_id = $1', [donorId]);
    const count = (await c.query('SELECT count(*)::int AS n FROM donations WHERE request_id = $1', [id])).rows[0].n;
    const fulfilled = count >= q.units;
    await c.query('UPDATE requests SET status = $2, updated_at = now() WHERE id = $1', [id, fulfilled ? 'Fulfilled' : 'Open']);
    await recordAudit(c, req.user.id, 'donation_recorded', 'donation', don.id, `donor=${donorId}`);
    const others = fulfilled
      ? (await c.query("SELECT u.id, u.email FROM responses r JOIN users u ON u.id = r.donor_id WHERE r.request_id = $1 AND r.status = 'accepted'", [id])).rows
      : [];
    return { q, donor, don, fulfilled, others, count };
  });
  notify(donorId, {
    type: 'donation_recorded', title: 'Thank you! Your donation was recorded',
    body: `Your rest period has started and your certificate (${out.don.certificateNo}) is ready to download on your dashboard.`,
    requestId: id, email: out.donor.email, linkText: 'Get your certificate',
  });
  for (const o of out.others) {
    notify(o.id, { type: 'request_fulfilled', title: 'A request you accepted is now fulfilled', body: 'Enough donors have given. Thank you for stepping up.', requestId: id, email: o.email });
  }
  res.status(201).json({ donation: out.don, fulfilled: out.fulfilled, received: out.count });
}));

export default r;
