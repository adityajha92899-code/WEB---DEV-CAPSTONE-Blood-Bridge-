import { useEffect, useState } from 'react';
import { GROUPS } from '../lib/rules.js';
import { useStore } from '../lib/store.jsx';
import { Field, ErrorNote } from '../components/ui.jsx';
import LocationPicker from '../components/LocationPicker.jsx';

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 1_500_000) { reject(new Error('Verification document must be under 1.5 MB.')); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function Auth({ mode }) {
  const { actions } = useStore();
  const isLogin = mode === 'login';
  const [role, setRole] = useState('donor');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loc, setLoc] = useState(null);
  const [form, setForm] = useState({
    name: '', email: '', password: '', phone: '', group: 'O+', sex: 'female',
    dateOfBirth: '', weight: 55, lastDonation: '', radiusKm: 25,
    registrationNo: '', documentName: '', documentData: '',
  });
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  async function onDocChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, documentName: file.name, documentData: dataUrl }));
    } catch (err) { setError(err.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!isLogin && !loc) { setError('Please set your location so we can match you with nearby requests.'); return; }
    setBusy(true);
    try {
      if (isLogin) await actions.login(form.email, form.password);
      else {
        const common = { role, name: form.name, email: form.email, password: form.password, phone: form.phone, ...loc };
        await actions.register(role === 'donor'
          ? { ...common, group: form.group, sex: form.sex, dateOfBirth: form.dateOfBirth, weight: Number(form.weight), lastDonation: form.lastDonation || null, radiusKm: Number(form.radiusKm) }
          : { ...common, registrationNo: form.registrationNo || undefined, documentName: form.documentName || undefined, documentData: form.documentData || undefined });
      }
      location.hash = '/dashboard';
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel auth" onSubmit={submit}>
      <h1>{isLogin ? 'Welcome back' : 'Join BloodBridge'}</h1>
      {!isLogin && (
        <div className="chips" role="group" aria-label="Account type">
          {['donor', 'hospital'].map((r) => <button type="button" key={r} aria-pressed={r === role} onClick={() => { setRole(r); setError(''); }}>{r[0].toUpperCase() + r.slice(1)}</button>)}
        </div>
      )}
      {!isLogin && <Field label={role === 'donor' ? 'Full name' : 'Hospital name'}><input required autoComplete="name" {...bind('name')} /></Field>}
      <Field label="Email"><input type="email" required autoComplete="email" {...bind('email')} /></Field>
      <Field label={isLogin ? 'Password' : 'Password (8+ characters)'}><input type="password" required minLength={isLogin ? 1 : 8} autoComplete={isLogin ? 'current-password' : 'new-password'} {...bind('password')} /></Field>
      {!isLogin && <Field label="Phone"><input required autoComplete="tel" {...bind('phone')} /></Field>}
      {!isLogin && role === 'donor' && (
        <div className="two">
          <Field label="Blood group"><select {...bind('group')}>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></Field>
          <Field label="Sex (sets rest period)"><select {...bind('sex')}><option value="female">Female</option><option value="male">Male</option></select></Field>
          <Field label="Date of birth"><input type="date" required max={new Date().toISOString().slice(0, 10)} {...bind('dateOfBirth')} /></Field>
          <Field label="Weight (kg)"><input type="number" min="45" max="300" step="0.5" required {...bind('weight')} /></Field>
          <Field label="Alert radius (km)"><input type="number" min="1" max="200" required {...bind('radiusKm')} /></Field>
          <Field label="Last donation, if any"><input type="date" max={new Date().toISOString().slice(0, 10)} {...bind('lastDonation')} /></Field>
        </div>
      )}
      {!isLogin && role === 'hospital' && (
        <>
          <Field label="Registration number"><input maxLength="60" placeholder="License / registration number" {...bind('registrationNo')} /></Field>
          <Field label="Verification document (PDF or image, max 1.5 MB)"><input type="file" accept=".pdf,image/*" onChange={onDocChange} /></Field>
          {form.documentName && <p className="hint">Attached: {form.documentName}</p>}
        </>
      )}
      {!isLogin && <LocationPicker value={loc} onChange={setLoc} />}
      <ErrorNote>{error}</ErrorNote>
      <button className="btn" disabled={busy}>{busy ? 'Please wait…' : isLogin ? 'Log in' : 'Create account'}</button>
      <p className="hint" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        {isLogin ? (
          <>
            <span>New here? <a href="#/register"><u>Create an account</u></a></span>
            <a href="#/forgot-password"><u>Forgot password?</u></a>
          </>
        ) : 'Hospitals are reviewed by an admin before they can send requests.'}
      </p>
    </form>
  );
}

export function ForgotPassword() {
  const { actions } = useStore();
  const [email, setEmail] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const r = await actions.forgotPassword(email); setDone(r.message); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel auth" onSubmit={submit}>
      <h1>Reset password</h1>
      <p className="hint">Enter your email and we will send a password reset link.</p>
      <Field label="Email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <ErrorNote>{err}</ErrorNote>
      {done && <p className="hint" style={{ color: 'var(--teal)' }}>{done}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      <p className="hint"><a href="#/login"><u>Back to login</u></a></p>
    </form>
  );
}

export function ResetPassword({ token }) {
  const { actions } = useStore();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const r = await actions.resetPassword(token, password); setDone(r.message); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  }

  return (
    <form className="panel auth" onSubmit={submit}>
      <h1>Choose a new password</h1>
      <Field label="New password (8+ characters)"><input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <ErrorNote>{err}</ErrorNote>
      {done && <p className="hint" style={{ color: 'var(--teal)' }}>{done}</p>}
      <button className="btn" disabled={busy || !token}>{busy ? 'Updating…' : 'Update password'}</button>
      <p className="hint"><a href="#/login"><u>Go to login</u></a></p>
    </form>
  );
}

export function VerifyEmail({ token }) {
  const { actions } = useStore();
  const [msg, setMsg] = useState('Verifying your email…');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!token) { setErr('Missing verification token.'); return; }
    actions.verifyEmail(token).then((r) => setMsg(r.message)).catch((ex) => setErr(ex.message));
  }, [actions, token]);
  return (
    <section className="panel auth">
      <h1>Email verification</h1>
      <ErrorNote>{err}</ErrorNote>
      {!err && <p style={{ marginTop: 12, color: 'var(--teal)' }}>{msg}</p>}
      <p className="hint" style={{ marginTop: 16 }}><a className="btn small" href="#/dashboard">Go to dashboard</a></p>
    </section>
  );
}
