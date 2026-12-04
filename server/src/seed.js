import bcrypt from 'bcryptjs';
import { pool, tx } from './db.js';
import { config } from './config.js';
import { migrate } from './migrate.js';

const ago = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const dob = (years) => new Date(Date.now() - years * 365.25 * 86400000).toISOString().slice(0, 10);

async function addUser(c, role, email, name, phone, password) {
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await c.query(
    'INSERT INTO users (role,email,password_hash,name,phone) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id', [role, email, hash, name, phone]);
  return rows[0]?.id;
}

await migrate();
await tx(async (c) => {
  if (config.admin.email && config.admin.password) {
    if (await addUser(c, 'admin', config.admin.email.toLowerCase(), 'Administrator', null, config.admin.password)) console.log('admin created:', config.admin.email);
    else console.log('admin already exists');
  } else console.log('ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin created');

  if (!config.seedDemo) return;
  if (config.isProd) throw new Error('Refusing to seed demo data in production');
  const pw = 'Demo@12345';
  const donors = [
    ['riya@demo.test', 'Riya Sharma', 'O-', 'female', 28.6139, 77.209, ago(200)],
    ['arjun@demo.test', 'Arjun Nair', 'O+', 'male', 28.635, 77.225, ago(40)],
    ['meera@demo.test', 'Meera Iyer', 'A+', 'female', 28.57, 77.21, null],
    ['sameer@demo.test', 'Sameer Khan', 'B+', 'male', 28.65, 77.19, ago(120)],
    ['tanvi@demo.test', 'Tanvi Rao', 'AB-', 'female', 28.6, 77.23, null],
    ['dev@demo.test', 'Dev Malhotra', 'A-', 'male', 28.59, 77.16, null],
  ];
  for (const [email, name, group, sex, lat, lng, last] of donors) {
    const id = await addUser(c, 'donor', email, name, '+91 90000 0' + Math.floor(1000 + Math.random() * 8999), pw);
    if (id) await c.query('INSERT INTO donors (user_id,blood_group,sex,date_of_birth,weight_kg,last_donation,lat,lng,address) VALUES ($1,$2,$3,$4,62,$5,$6,$7,$8)', [id, group, sex, dob(26), last, lat, lng, 'Delhi (demo)']);
  }
  const hospitals = [
    ['sunrise@demo.test', 'Sunrise Care Hospital (demo)', 28.62, 77.215, true],
    ['lakeview@demo.test', 'Lakeview Clinic (demo)', 28.58, 77.2, false],
  ];
  for (const [email, name, lat, lng, verified] of hospitals) {
    const id = await addUser(c, 'hospital', email, name, '+91 11 5555 0100', pw);
    if (id) await c.query('INSERT INTO hospitals (user_id,address,lat,lng,verified) VALUES ($1,$2,$3,$4,$5)', [id, 'Delhi (demo)', lat, lng, verified]);
  }
  const sun = (await c.query("SELECT id FROM users WHERE email = 'sunrise@demo.test'")).rows[0];
  const has = (await c.query('SELECT 1 FROM requests WHERE hospital_id = $1', [sun.id])).rowCount;
  if (!has) {
    await c.query("INSERT INTO requests (hospital_id,blood_group,units,urgency,note) VALUES ($1,'A+',2,'Critical','Surgery this evening'),($1,'B+',1,'Routine','Planned transfusion')", [sun.id]);
  }
  console.log('demo data ready. Logins: meera@demo.test (donor), sunrise@demo.test (hospital); password', pw);
});
await pool.end();
