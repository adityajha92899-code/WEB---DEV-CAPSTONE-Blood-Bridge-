import pg from 'pg';
import { config } from '../config.js';

const clients = new Map(); // userId -> Set<res>
let listenerStarted = false;

function fanout(userId, event, data) {
  const set = clients.get(userId);
  if (!set) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(frame);
}

export async function startEventListener() {
  if (listenerStarted) return;
  listenerStarted = true;
  const connect = async () => {
    const client = new pg.Client({
      connectionString: config.databaseUrl,
      ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
    });
    client.on('notification', (msg) => {
      if (msg.channel !== 'bloodbridge_events' || !msg.payload) return;
      try {
        const { userId, event, data } = JSON.parse(msg.payload);
        fanout(userId, event, data);
      } catch {
        // ignore malformed payload
      }
    });
    client.on('error', () => {
      try { client.end(); } catch { /* ignore */ }
      setTimeout(connect, 3000);
    });
    try {
      await client.connect();
      await client.query('LISTEN bloodbridge_events');
    } catch {
      setTimeout(connect, 3000);
    }
  };
  connect();
}

export function addClient(userId, res) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);
  return () => {
    const set = clients.get(userId);
    if (!set) return;
    set.delete(res);
    if (!set.size) clients.delete(userId);
  };
}

export async function push(userId, event, data, db) {
  if (db?.query) {
    try {
      await db.query('SELECT pg_notify($1, $2)', ['bloodbridge_events', JSON.stringify({ userId, event, data })]);
      return;
    } catch {
      // fall back to local fanout
    }
  }
  fanout(userId, event, data);
}

export const onlineCount = () => clients.size;
