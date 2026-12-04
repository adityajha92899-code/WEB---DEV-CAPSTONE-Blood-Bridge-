import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Field, ErrorNote } from './ui.jsx';
import LocationPicker from './LocationPicker.jsx';

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 1_500_000) { reject(new Error('Verification document must be under 1.5 MB.')); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function ProfileEditor({ onDone }) {
  const { user, actions, say } = useStore();
  const isDonor = user.role === 'donor';
  const [f, setF] = useState({
    name: user.name, phone: user.phone || '', sex: user.sex, dateOfBirth: user.dateOfBirth, weight: user.weight,
    lastDonation: user.lastDonation || '', radiusKm: user.radiusKm || 25,
    registrationNo: user.registrationNo || '', signatoryName: user.signatoryName || 'Medical Officer',
    documentName: null, documentData: null, available: user.available,
  });
  const [loc, setLoc] = useState({ lat: user.lat, lng: user.lng, address: user.address });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bind = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) });

  async function onDocChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setF((prev) => ({ ...prev, documentName: file.name, documentData: dataUrl }));
    } catch (err) { setError(err.message); }
  }

  async function save(e) {
    e.preventDefault();
    setError('');
    if (loc.lat == null) { setError('Please set your location'); return; }
    setBusy(true);
    try {
      const base = { name: f.name, phone: f.phone, ...loc };
      await actions.saveProfile(isDonor
        ? { ...base, sex: f.sex, dateOfBirth: f.dateOfBirth, weight: Number(f.weight), lastDonation: f.lastDonation || null, available: f.available, radiusKm: Number(f.radiusKm) }
        : { ...base, registrationNo: f.registrationNo || null, signatoryName: f.signatoryName || 'Medical Officer', documentName: f.documentName, documentData: f.documentData });
      onDone?.();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel" onSubmit={save}>
      <h2>Edit profile</h2>
      <Field label={isDonor ? 'Full name' : 'Hospital name'}><input required {...bind('name')} /></Field>
      <Field label="Phone"><input required {...bind('phone')} /></Field>
      {isDonor ? (
        <div className="two">
          <Field label="Sex (sets rest period)"><select {...bind('sex')}><option value="female">Female</option><option value="male">Male</option></select></Field>
          <Field label="Date of birth"><input type="date" required max={new Date().toISOString().slice(0, 10)} {...bind('dateOfBirth')} /></Field>
          <Field label="Weight (kg)"><input type="number" min="20" max="300" step="0.5" required {...bind('weight')} /></Field>
          <Field label="Alert radius (km)"><input type="number" min="1" max="200" required {...bind('radiusKm')} /></Field>
          <Field label="Last donation, if any"><input type="date" max={new Date().toISOString().slice(0, 10)} {...bind('lastDonation')} /></Field>
        </div>
      ) : (
        <>
          <div className="two">
            <Field label="Registration number"><input maxLength="60" {...bind('registrationNo')} /></Field>
            <Field label="Certificate signatory"><input maxLength="100" {...bind('signatoryName')} /></Field>
          </div>
          <Field label="Upload verification document (PDF or image, max 1.5 MB)"><input type="file" accept=".pdf,image/*" onChange={onDocChange} /></Field>
          {f.documentName && <p className="hint">Selected: {f.documentName}</p>}
        </>
      )}
      <LocationPicker value={loc} onChange={setLoc} />
      <ErrorNote>{error}</ErrorNote>
      <div className="actions" style={{ marginTop: 18 }}>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        {onDone && <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>}
      </div>
      <PasswordChange say={say} />
    </form>
  );
}

function PasswordChange({ say }) {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  if (!open) return <p className="hint"><button type="button" className="link" onClick={() => setOpen(true)}>Change password</button></p>;
  return (
    <div className="pw">
      <Field label="Current password"><input type="password" autoComplete="current-password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /></Field>
      <Field label="New password (8+ characters)"><input type="password" autoComplete="new-password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} /></Field>
      <ErrorNote>{err}</ErrorNote>
      <button type="button" className="btn ghost small" onClick={async () => {
        try { await api.post('/auth/password', p); setP({ current: '', next: '' }); setOpen(false); setErr(''); say('Password changed'); } catch (e) { setErr(e.message); }
      }}>Update password</button>
    </div>
  );
}
