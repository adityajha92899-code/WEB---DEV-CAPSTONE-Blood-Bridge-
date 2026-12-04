import { lazy, Suspense, useState } from 'react';
import { cooldownDays, daysLeft, isEligible } from '../lib/rules.js';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useLive } from '../lib/useLive.js';
import { Empty, ErrorNote, Group, Loading, Tag, when } from '../components/ui.jsx';
import ProfileEditor from '../components/ProfileEditor.jsx';
import Notifications from '../components/Notifications.jsx';

const NearbyMap = lazy(() => import('../components/NearbyMap.jsx'));

export default function Donor() {
  const { user, actions, say } = useStore();
  const { data, error, loading, reload } = useLive('/donor/dashboard');
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState('');
  if (loading) return <Loading />;
  if (!data) return <ErrorNote>{error}</ErrorNote>;

  const me = user; // always the freshest profile (updated after edits)
  const { alerts, responses, donations, radiusKm } = data;
  const left = daysLeft(me);
  const eligible = isEligible(me);
  const done = 1 - left / cooldownDays(me.sex);
  const live = me.available && eligible;

  async function respond(id, answer) {
    setActionError('');
    try {
      await api.post(`/requests/${id}/respond`, { answer });
      say(answer === 'accepted' ? 'Accepted. The hospital can now see your number.' : 'Declined');
      reload();
    } catch (e) { setActionError(e.message); }
  }

  return (
    <>
      <div className="head">
        <Group g={me.group} big />
        <div className="grow"><h1>{me.name}</h1><p>{me.email} · {me.address}</p></div>
        <button className="btn ghost small" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit profile'}</button>
        <label className="switch">
          <input type="checkbox" checked={me.available} onChange={(e) => actions.setAvailable(e.target.checked)} />
          <span>{me.available ? 'Available to donate' : 'Not available'}</span>
        </label>
      </div>

      {editing && <div style={{ marginTop: 24 }}><ProfileEditor onDone={() => setEditing(false)} /></div>}

      <div className="split">
        <section className="panel center">
          <div className="ring" style={{ '--p': done * 100 }}><div><strong>{left || (eligible ? 'Ready' : 'Hold')}</strong>{left > 0 && <span>days to rest</span>}</div></div>
          <p>{left ? `Rest period is ${cooldownDays(me.sex)} days.` : eligible ? 'You can respond to alerts.' : 'Age or weight is outside donor limits.'}</p>
          {me.lastDonation && <p className="hint">Last donation {when(me.lastDonation)}</p>}
          {left > 0 && <p className="hint">Eligible again on {when(new Date(Date.now() + left * 86400000).toISOString())}</p>}
          <div className="impact">
            <strong>{donations.length}</strong>
            <span>{donations.length === 1 ? 'donation recorded' : 'donations recorded'}. One donation can help up to three patients.</span>
          </div>
        </section>

        <section>
          <h2>Requests within {radiusKm} km</h2>
          <ErrorNote>{actionError}</ErrorNote>
          <div className="list">
            {!live && <Empty>{!me.available ? 'Turn on availability to receive alerts.' : 'Alerts return when you are eligible.'}</Empty>}
            {live && alerts.length === 0 && <Empty>No matching requests nearby. You will be alerted here and by email the moment one appears.</Empty>}
            {live && alerts.map((r) => (
              <article key={r.id} className={'row' + (r.urgency === 'Critical' ? ' critical' : '')}>
                <Group g={r.group} />
                <div className="grow"><strong>{r.hospitalName}</strong><span>{r.km.toFixed(1)} km away. {r.units} unit(s). {r.note}</span></div>
                <Tag>{r.urgency}</Tag>
                {r.response ? <Tag>{r.response}</Tag> : (
                  <div className="actions">
                    <button className="btn small" onClick={() => respond(r.id, 'accepted')}>Accept</button>
                    <button className="btn ghost small" onClick={() => respond(r.id, 'declined')}>Decline</button>
                  </div>
                )}
              </article>
            ))}
          </div>

          {live && (
            <>
              <h2>Map</h2>
              <Suspense fallback={<Loading />}><NearbyMap me={me} alerts={alerts} radiusKm={radiusKm} /></Suspense>
            </>
          )}

          <h2>Your responses</h2>
          <div className="list">
            {responses.length === 0 && <Empty>Requests you answer appear here.</Empty>}
            {responses.map((r) => (
              <article key={r.id} className="row">
                <Group g={r.group} />
                <div className="grow"><strong>{r.hospitalName}</strong><span>{when(r.createdAt)} · request {r.requestStatus.toLowerCase()}</span></div>
                <Tag>{r.response}</Tag>
              </article>
            ))}
          </div>

          <h2>Donation certificates</h2>
          <div className="list">
            {donations.length === 0 && <Empty>After a hospital records your donation, your certificate appears here.</Empty>}
            {donations.map((d) => (
              <article key={d.id} className="row">
                <div className="grow"><strong>{d.hospitalName}</strong><span>{when(d.donatedAt)} · {d.certificateNo}</span></div>
                <a className="btn small" href={`/api/certificates/${d.id}`} target="_blank" rel="noreferrer">Download PDF</a>
              </article>
            ))}
          </div>
        </section>
      </div>
      <Notifications />
    </>
  );
}
