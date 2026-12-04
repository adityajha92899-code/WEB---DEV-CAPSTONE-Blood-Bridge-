import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { pool, query } from './db.js';
import { migrate } from './migrate.js';
import { mailMode } from './services/mailer.js';
import { geocoderName } from './services/geocode.js';
import { startEventListener } from './services/hub.js';
import { processEmailRetries } from './services/notify.js';
import { runRealertSweep } from './services/realert.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import geoRoutes from './routes/geo.js';
import liveRoutes from './routes/live.js';
import donorRoutes from './routes/donor.js';
import requestRoutes from './routes/requests.js';
import adminRoutes from './routes/admin.js';
import { publicRouter, certificateRouter } from './routes/public.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://*.tile.openstreetmap.org', 'https://*.basemaps.cartocdn.com', 'https://server.arcgisonline.com'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: config.isProd ? [] : null,
      frameAncestors: ["'self'"],
    },
  },
}));

const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 180,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path === '/events',
  message: { error: 'Too many requests, please slow down' },
});

app.use('/api/auth/register', express.json({ limit: '2500kb' }));
app.use('/api/profile', express.json({ limit: '2500kb' }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
app.use('/api', globalApiLimiter);

app.get('/api/health', async (req, res) => {
  try { await query('SELECT 1'); res.json({ ok: true, db: 'up', mail: mailMode, geocoder: geocoderName }); }
  catch { res.status(503).json({ ok: false, db: 'down' }); }
});

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/geo', geoRoutes);
app.use('/api/donor', donorRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/certificates', certificateRouter);
app.use('/api/public', publicRouter);
app.use('/api', liveRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === '22P02') return res.status(400).json({ error: 'Invalid id' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side' });
});

async function bootstrapAdmin() {
  if (!config.admin.email || !config.admin.password) return;
  const exists = (await query("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1")).rowCount > 0;
  if (exists) return;
  const hash = await bcrypt.hash(config.admin.password, 12);
  await query(
    "INSERT INTO users (role, email, password_hash, name, email_verified, is_active) VALUES ('admin', $1, $2, 'Administrator', true, true) ON CONFLICT DO NOTHING",
    [config.admin.email.toLowerCase(), hash],
  );
  console.log('bootstrapped admin:', config.admin.email);
}

await migrate();
await bootstrapAdmin();
await startEventListener();

const retryTimer = setInterval(() => processEmailRetries().catch(() => {}), 5 * 60 * 1000);
const realertTimer = setInterval(() => runRealertSweep().catch(() => {}), 60 * 60 * 1000);

const server = app.listen(config.port, () => {
  console.log(`BloodBridge API on :${config.port}  db=ok  mail=${mailMode}  geocoder=${geocoderName}`);
});

const stop = () => {
  clearInterval(retryTimer);
  clearInterval(realertTimer);
  server.close();
  pool.end().finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
