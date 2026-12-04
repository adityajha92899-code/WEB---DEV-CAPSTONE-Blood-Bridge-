import { useState } from 'react';
import { api } from '../lib/api.js';

// Real location input: browser GPS or an address search (geocoded on the server).
// value = { lat, lng, address } or null
export default function LocationPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function search() {
    if (q.trim().length < 3) { setMsg('Type at least 3 characters'); return; }
    setBusy(true); setMsg('');
    try {
      const d = await api.get('/geo/search?q=' + encodeURIComponent(q));
      setResults(d.results);
      if (!d.results.length) setMsg('No match. Try a landmark, area or PIN code.');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }

  function gps() {
    if (!navigator.geolocation) { setMsg('This browser has no location support. Search an address instead.'); return; }
    setBusy(true); setMsg('');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const { latitude: lat, longitude: lng } = coords;
      try {
        const d = await api.get(`/geo/reverse?lat=${lat}&lng=${lng}`);
        onChange({ lat, lng, address: d.label });
      } catch { onChange({ lat, lng, address: `${lat.toFixed(4)}, ${lng.toFixed(4)}` }); }
      setResults([]); setBusy(false);
    }, (err) => {
      setBusy(false);
      setMsg(err.code === 1 ? 'Location permission was denied. Search an address instead.' : 'Could not get your position. Search an address instead.');
    }, { enableHighAccuracy: true, timeout: 12000 });
  }

  return (
    <div className="field">
      <span>Location</span>
      <div className="locrow">
        <input value={q} placeholder="Search area, landmark or PIN code" onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} />
        <button type="button" className="btn ghost small" onClick={search} disabled={busy}>Search</button>
        <button type="button" className="btn ghost small" onClick={gps} disabled={busy}>Use my location</button>
      </div>
      {results.length > 0 && (
        <ul className="geo-results">
          {results.map((r) => (
            <li key={r.lat + ',' + r.lng}><button type="button" onClick={() => { onChange({ lat: r.lat, lng: r.lng, address: r.label }); setResults([]); setQ(''); }}>{r.label}</button></li>
          ))}
        </ul>
      )}
      {msg && <p className="hint" role="status">{msg}</p>}
      {value?.lat != null
        ? <p className="hint">Selected: <b>{value.address}</b> ({Number(value.lat).toFixed(4)}, {Number(value.lng).toFixed(4)})</p>
        : <p className="hint">Required. Used only to find requests and donors within range.</p>}
    </div>
  );
}
