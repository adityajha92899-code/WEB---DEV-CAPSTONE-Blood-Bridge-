import { lazy, Suspense, useState } from 'react';
import { GROUPS } from '../lib/rules.js';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useLive } from '../lib/useLive.js';
import { Empty, ErrorNote, Field, Group, Loading, Tag, when } from '../components/ui.jsx';
import ProfileEditor from '../components/ProfileEditor.jsx';
import Notifications from '../components/Notifications.jsx';

const NearbyMap = lazy(() => import('../components/NearbyMap.jsx'));
const blank = { group: 'O+', units: 1, urgency: 'Urgent', note: '' };

export default function Hospital() {
  const { user: me, say } = useStore();
  const { data, error, loading, reload } = useLive('/requests/mine');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  async function run(fn, ok) {
    setErr('');
    try { await fn(); if (ok) say(ok); reload(); } catch (e) { setErr(e.message); }
  }

  const create = (e) => {
    e.preventDefault();
    run(async () => {
      const d = await api.post('/requests', { ...form, units: Number(form.units) });
      say(`Request sent. ${d.alerted} matching donor(s) alerted live and by email.`);
      setForm(blank);
    });
  };

  const donorPins = [];
  const seen = new Set();
  (data?.requests || []).filter((r) => r.status === 'Open').forEach((r) => {
    (r.people || []).forEach((d) => {
      if (!seen.has(d.id) && d.lat != null && d.lng != null) {
        seen.add(d.id);
        donorPins.push(d);
      }
    });
  });

  return (
    <>
      <div className="head">
        <div className="grow"><h1>{me.name}</h1><p>{me.email} · {me.address}{me.registrationNo ? ` · Reg: ${me.registrationNo}` : ''}</p></div>
        <Tag>{me.verified ? 'Verified' : 'Pending'}</Tag>
        <button className="btn ghost small" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit profile'}</button>
      </div>
      {editing && <div style={{ marginTop: 24 }}><ProfileEditor onDone={() => setEditing(false)} /></div>}
      <div className="split">
        {me.verified ? (
          <form className="panel" onSubmit={create}>
            <h2>New request</h2>
            <Field label="Patient blood group"><select {...bind('group')}>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></Field>
            <Field label="Units"><input type="number" min="1" max="10" required {...bind('units')} /></Field>
            <Field label="Urgency"><select {...bind('urgency')}><option>Critical</option><option>Urgent</option><option>Routine</option></select></Field>
            <Field label="Note for donors"><input maxLength="100" placeholder="No patient names" {...bind('note')} /></Field>
            <button className="btn">Send request</button>
          </form>
        ) : <section className="panel"><h2>Waiting for verification</h2><p>An admin must verify this hospital before it can send requests. Upload your registration number and document in Edit profile.</p></section>}

        <section>
          <h2>Your requests</h2>
          <ErrorNote>{err || error}</ErrorNote>
          {loading && <Loading />}
          {data && data.requests.length === 0 && <Empty>Send your first request to see matching donors.</Empty>}
          {data?.requests.map((r) => (
            <article key={r.id} className="panel request">
              <div className="row bare">
                <Group g={r.group} />
                <div className="grow"><strong>{r.received} of {r.units} unit(s) received</strong><span>{when(r.createdAt)}. {r.note}</span></div>
                <Tag>{r.urgency}</Tag><Tag>{r.status}</Tag>
                {r.status === 'Open' && <button className="link" onClick={() => run(() => api.post(`/requests/${r.id}/cancel`), 'Request cancelled')}>Cancel request</button>}
              </div>
              {r.status === 'Open' && r.people.length === 0 && <Empty>No eligible donor within range yet. Contact a blood bank too.</Empty>}
              {r.status === 'Open' && r.people.map((d) => (
                <div key={d.id} className="person">
                  <span className="grow"><b>{d.name}</b> {d.group}{d.km != null && `, ${d.km.toFixed(1)} km`}</span>
                  <span>{d.phone || 'Number hidden'}</span>
                  <Tag>{d.response || 'Alerted'}</Tag>
                  {d.canRecord && <button className="btn small" onClick={() => run(() => api.post(`/requests/${r.id}/donations`, { donorId: d.id }), 'Donation recorded. Donor rest period started.')}>Record donation</button>}
                </div>
              ))}
            </article>
          ))}

          {me.lat != null && (
            <>
              <h2>Matched donors map</h2>
              <Suspense fallback={<Loading />}><NearbyMap me={me} donors={donorPins} radiusKm={25} /></Suspense>
            </>
          )}
        </section>
      </div>
      <Notifications />
    </>
  );
}
