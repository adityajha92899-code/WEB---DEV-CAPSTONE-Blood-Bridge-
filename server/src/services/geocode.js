import { config } from '../config.js';

const { provider, geoapifyKey, country, contact } = config.geo;
const cache = new Map(); // key -> { at, value }
const TTL = 6 * 3600 * 1000;
let lastCall = 0;

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = await fn();
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), value });
  return value;
}

// Nominatim policy: max 1 request/second and an identifying User-Agent
async function nominatim(path) {
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const res = await fetch(`https://nominatim.openstreetmap.org/${path}`, {
    headers: { 'User-Agent': `BloodBridge/1.0 (${contact || 'contact-not-set'})`, 'Accept-Language': 'en' },
  });
  if (!res.ok) throw new Error(`Geocoder ${res.status}`);
  return res.json();
}

const useGeoapify = provider === 'geoapify' && geoapifyKey;

export const geocoderName = useGeoapify ? 'geoapify' : 'nominatim';

export function search(q) {
  const text = q.trim().toLowerCase();
  return cached('s:' + text, async () => {
    if (useGeoapify) {
      const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(q)}&format=json&limit=5&filter=countrycode:${country}&apiKey=${geoapifyKey}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Geocoder ${res.status}`);
      const data = await res.json();
      return (data.results || []).map((r) => ({ label: r.formatted, lat: r.lat, lng: r.lon }));
    }
    const data = await nominatim(`search?q=${encodeURIComponent(q)}&format=jsonv2&limit=5&countrycodes=${country}`);
    return data.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
  });
}

export function reverse(lat, lng) {
  const key = `r:${lat.toFixed(4)},${lng.toFixed(4)}`;
  return cached(key, async () => {
    if (useGeoapify) {
      const res = await fetch(`https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&format=json&apiKey=${geoapifyKey}`);
      if (!res.ok) throw new Error(`Geocoder ${res.status}`);
      const r = (await res.json()).results?.[0];
      return { label: r?.formatted || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng };
    }
    const r = await nominatim(`reverse?lat=${lat}&lon=${lng}&format=jsonv2`);
    return { label: r.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng };
  });
}
