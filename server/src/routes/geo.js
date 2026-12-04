import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { ah, HttpError } from '../auth.js';
import { parse, geoSearchSchema, geoReverseSchema } from '../validation.js';
import { search, reverse, geocoderName } from '../services/geocode.js';

const r = Router();
r.use(rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many location lookups, slow down' } }));

r.get('/search', ah(async (req, res) => {
  const { q } = parse(geoSearchSchema, req.query);
  try { res.json({ provider: geocoderName, results: await search(q) }); }
  catch (e) { console.error(e.message); throw new HttpError(502, 'Location service is unavailable right now. Use "Use my location" instead.'); }
}));

r.get('/reverse', ah(async (req, res) => {
  const { lat, lng } = parse(geoReverseSchema, req.query);
  try { res.json(await reverse(lat, lng)); }
  catch (e) { console.error(e.message); throw new HttpError(502, 'Location service is unavailable right now'); }
}));

export default r;
