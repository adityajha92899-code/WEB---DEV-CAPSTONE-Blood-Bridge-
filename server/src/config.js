import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function need(key) {
  if (!env[key]) throw new Error(`Missing required environment variable ${key}. See server/.env.example`);
  return env[key];
}

const jwtSecret = need('JWT_SECRET');
if (isProd && jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');

export const config = {
  isProd,
  port: Number(env.PORT || 4000),
  databaseUrl: need('DATABASE_URL'),
  pgSsl: env.PGSSL === 'true',
  jwtSecret,
  clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  appUrl: (env.APP_URL || env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  radiusKm: Number(env.MATCH_RADIUS_KM || 25),
  geo: {
    provider: (env.GEOCODER || 'nominatim').toLowerCase(),
    geoapifyKey: env.GEOAPIFY_API_KEY || '',
    country: env.GEO_COUNTRY || 'in',
    contact: env.GEO_CONTACT_EMAIL || '',
  },
  mail: {
    from: env.MAIL_FROM || 'BloodBridge <no-reply@localhost>',
    resendKey: env.RESEND_API_KEY || '',
    smtpHost: env.SMTP_HOST || '',
    smtpPort: Number(env.SMTP_PORT || 587),
    smtpUser: env.SMTP_USER || '',
    smtpPass: env.SMTP_PASS || '',
  },
  admin: { email: env.ADMIN_EMAIL || '', password: env.ADMIN_PASSWORD || '' },
  seedDemo: env.SEED_DEMO === 'true',
};
