import { useState } from 'react';
import { GROUPS } from '../lib/rules.js';
import { api } from '../lib/api.js';
import { useLive } from '../lib/useLive.js';
import { useStore } from '../lib/store.jsx';
import { Empty, ErrorNote, Group, Loading, Stat, Tag, when } from '../components/ui.jsx';
import Notifications from '../components/Notifications.jsx';

const iso = (d) => d.toISOString().slice(0, 10);

function Bars({ rows, label, value }) {
  const max = Math.max(1, ...rows.map((r) => r[value]));
  return rows.map((r) => <div key={r[label]} className="bar"><b>{r[label]}</b><i><em style={{ width: `${(r[value] / max) * 100}%` }} /></i><span>{r[value]}</span></div>);
}

function Reports() {
  const [range, setRange] = useState({ from: iso(new Date(Date.now() - 90 * 86400000)), to: iso(new Date()) });
  const tzOffset = -new Date().getTimezoneOffset();
  const qs = `from=${range.from}&to=${range.to}&tzOffset=${tzOffset}`;
  const { data: r, error, loading } = useLive('/admin/reports?' + qs);
  return (
    <section>
      <div className="head">
        <h2 className="grow">Reports</h2>
        <label className="field inline"><span>From</span><input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
        <label className="field inline"><span>To</span><input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
        <a className="btn small" href={`/api/admin/reports.csv?${qs}`}>Download CSV</a>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {loading && !r && <Loading />}
      {r && (
        <>
          <div className="stats">
            <Stat value={r.requests.total} label="requests in range" />
            <Stat value={`${r.requests.fulfilmentRate}%`} label="fulfilled" />
            <Stat value={r.donations} label="donations recorded" />
            <Stat value={r.requests.avgHoursToFulfil == null ? '-' : `${r.requests.avgHoursToFulfil} h`} label="avg time to fulfil" />
          </div>
          <div className="split even">
            <section className="panel"><h2>Units requested by group</h2>{r.demand.length ? <Bars rows={r.demand} label="group" value="units" /> : <p className="empty">No requests in this range.</p>}</section>
            <section className="panel"><h2>Donations by month</h2>{r.byMonth.length ? <Bars rows={r.byMonth} label="month" value="donations" /> : <p className="empty">No donations in this range.</p>}</section>
          </div>
          <div className="split even">
            <section className="panel"><h2>Donations by blood group</h2>{r.byGroup.length ? <Bars rows={r.byGroup} label="group" value="donations" /> : <p className="empty">None yet.</p>}</section>
            <section className="panel">
              <h2>Top hospitals</h2>
              {r.topHospitals.length === 0 && <p className="empty">None yet.</p>}
              {r.topHospitals.map((h) => <div key={h.name} className="bar"><b style={{ width: 'auto', flex: 1 }}>{h.name}</b><span>{h.requests} req · {h.donations} don.</span></div>)}
            </section>
          </div>
        </>
      )}
    </section>
  );
}

export default function Admin() {
  const { say, user: me } = useStore();
  const overview = useLive('/admin/overview');
  const hospitals = useLive('/admin/hospitals');
  const requests = useLive('/admin/requests');
  const users = useLive('/admin/users');
  const audit = useLive('/admin/audit-logs');
  const [err, setErr] = useState('');
  const [docPreview, setDocPreview] = useState(null);
  const o = overview.data;

  async function verify(h, verified) {
    setErr('');
    try { await api.post(`/admin/hospitals/${h.id}/verify`, { verified }); say(verified ? 'Hospital verified' : 'Verification revoked'); hospitals.reload(); audit.reload(); }
    catch (e) { setErr(e.message); }
  }

  async function viewDoc(h) {
    setErr('');
    try { const doc = await api.get(`/admin/hospitals/${h.id}/document`); setDocPreview({ name: h.name, ...doc }); }
    catch (e) { setErr(e.message); }
  }

  async function toggleUser(u) {
    setErr('');
    try { await api.post(`/admin/users/${u.id}/status`, { isActive: !u.isActive }); say(u.isActive ? 'User disabled' : 'User enabled'); users.reload(); audit.reload(); }
    catch (e) { setErr(e.message); }
  }

  async function removeUser(u) {
    setErr('');
    try { await api.del(`/admin/users/${u.id}`); say('User deleted'); users.reload(); overview.reload(); audit.reload(); }
    catch (e) { setErr(e.message); }
  }

  return (
    <>
      <div className="head">
        <div className="grow"><h1>Control room</h1><p>Verify hospitals, manage users, run re-alerts and export reports.</p></div>
        <div className="actions">
          <button className="btn small" onClick={async () => {
            setErr('');
            try { const r = await api.post('/admin/re-alert'); say(`Re-alerted ${r.donorsAlerted} newly eligible donor(s)`); audit.reload(); }
            catch (e) { setErr(e.message); }
          }}>Re-alert eligible</button>
          <button className="btn ghost small" onClick={async () => {
            setErr('');
            try { const r = await api.post('/admin/notifications/retry'); say(`Retried ${r.processed} email(s), ${r.sent} sent`); }
            catch (e) { setErr(e.message); }
          }}>Retry emails</button>
        </div>
      </div>

      <ErrorNote>{err || overview.error}</ErrorNote>

      {docPreview && (
        <section className="panel" style={{ marginTop: 20 }}>
          <div className="row bare">
            <div className="grow">
              <h2>Document: {docPreview.name}</h2>
              <p className="hint">Registration No: {docPreview.registrationNo || 'Not provided'}</p>
            </div>
            <button className="btn ghost small" onClick={() => setDocPreview(null)}>Close</button>
          </div>
          {docPreview.documentData ? (
            <a className="btn small" style={{ marginTop: 12 }} href={docPreview.documentData} download={docPreview.documentName || 'hospital-doc'}>
              Download {docPreview.documentName || 'document'}
            </a>
          ) : <Empty>No document uploaded.</Empty>}
        </section>
      )}

      {!o ? <Loading /> : (
        <>
          <div className="stats">
            <Stat value={o.registered} label="registered donors" />
            <Stat value={o.ready} label="ready today" />
            <Stat value={o.open} label="open requests" />
            <Stat value={o.donations} label="donations recorded" />
          </div>
          <div className="split even">
            <section className="panel">
              <h2>Ready donors by group</h2>
              <Bars rows={GROUPS.map((g) => ({ group: g, n: o.readyByGroup[g] }))} label="group" value="n" />
            </section>
            <section>
              <h2>Hospitals</h2>
              <div className="list">
                {(hospitals.data?.hospitals || []).map((h) => (
                  <article key={h.id} className="row">
                    <div className="grow">
                      <strong>{h.name}</strong>
                      <span>{h.email} · {h.address}{h.registrationNo ? ` · Reg: ${h.registrationNo}` : ''}</span>
                    </div>
                    <Tag>{h.verified ? 'Verified' : 'Pending'}</Tag>
                    {h.hasDocument && <button className="btn ghost small" onClick={() => viewDoc(h)}>Doc</button>}
                    <button className="btn ghost small" onClick={() => verify(h, !h.verified)}>{h.verified ? 'Revoke' : 'Verify'}</button>
                  </article>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      <Reports />

      <section>
        <h2>Users</h2>
        <div className="list">
          {(users.data?.users || []).map((u) => (
            <article key={u.id} className="row">
              <div className="grow">
                <strong>{u.name}</strong>
                <span>{u.email} · {u.role}{u.emailVerified ? ' · verified' : ' · unverified'}</span>
              </div>
              <Tag>{u.isActive ? 'Active' : 'Disabled'}</Tag>
              {u.id !== me?.id && (
                <div className="actions">
                  <button className="btn ghost small" onClick={() => toggleUser(u)}>{u.isActive ? 'Disable' : 'Enable'}</button>
                  <button className="btn ghost small" onClick={() => removeUser(u)}>Delete</button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      <div className="split even">
        <section>
          <h2>All requests</h2>
          <div className="list">
            {(requests.data?.requests || []).map((r) => (
              <article key={r.id} className="row">
                <Group g={r.group} />
                <div className="grow"><strong>{r.hospitalName}</strong><span>{when(r.createdAt)}, {r.received} of {r.units} unit(s)</span></div>
                <Tag>{r.urgency}</Tag><Tag>{r.status}</Tag>
              </article>
            ))}
          </div>
        </section>
        <section>
          <h2>Audit log</h2>
          <div className="list">
            {(audit.data?.logs || []).length === 0 && <Empty>No audit events yet.</Empty>}
            {(audit.data?.logs || []).map((a) => (
              <article key={a.id} className="row">
                <div className="grow"><strong>{a.action}</strong><span>{a.targetType}:{a.targetId} {a.details}</span></div>
                <span className="hint">{when(a.createdAt)}</span>
              </article>
            ))}
          </div>
        </section>
      </div>
      <Notifications />
    </>
  );
}
