import { useRef, useState } from 'react';
import { CAN_RECEIVE, GROUPS } from '../lib/rules.js';
import { useLive } from '../lib/useLive.js';
import { Group, Stat, Tag } from '../components/ui.jsx';
import { reducedMotion } from '../components/fx.jsx';

// The signature piece: eight blood-group coins orbit a drop. Pick a patient group and
// the coins that can donate to them light up.
function Orbit() {
  const [need, setNeed] = useState('A+');
  const scene = useRef(null);
  const givers = CAN_RECEIVE[need];

  const move = (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return;
    const b = e.currentTarget.getBoundingClientRect();
    scene.current.style.setProperty('--ry', ((e.clientX - b.left) / b.width - 0.5) * 26 + 'deg');
    scene.current.style.setProperty('--rx', (0.5 - (e.clientY - b.top) / b.height) * 16 + 'deg');
  };
  const reset = () => { scene.current.style.setProperty('--ry', '0deg'); scene.current.style.setProperty('--rx', '0deg'); };

  return (
    <div className="orbit-wrap">
      <div className="stage" onPointerMove={move} onPointerLeave={reset} role="img"
        aria-label={`${need} patients can receive red cells from ${givers.join(', ')}`}>
        <div className="scene" ref={scene}>
          <div className="plane">
            <div className="orbit">
              {GROUPS.map((g, i) => (
                <div key={g} className="slot" style={{ '--a': `${i * 45}deg` }}>
                  <span className={'token ' + (givers.includes(g) ? 'on' : 'off')}>{g}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="core"><div className="gem"><b>{need}</b></div><i className="floor" /></div>
        </div>
      </div>
      <p className="orbit-title">Who can give to a patient?</p>
      <div className="chips" role="group" aria-label="Patient blood group">
        {GROUPS.map((g) => <button key={g} aria-pressed={g === need} onClick={() => setNeed(g)}>{g}</button>)}
      </div>
      <p className="orbit-note">Lit coins can give red cells to {need}. Plasma follows different rules.</p>
    </div>
  );
}

export default function Landing() {
  const open = useLive('/public/open-requests').data?.requests || [];
  const stats = useLive('/public/stats').data;
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1>The shortest path from a donor to a patient</h1>
          <p>BloodBridge shows hospitals the compatible, rested and available donors nearby, and alerts donors the moment they are needed.</p>
          <div className="actions">
            <a className="btn" href="#/register">Become a donor</a>
            <a className="btn ghost" href="#/login">Hospital log in</a>
          </div>
        </div>
        <Orbit />
      </section>

      {stats && (
        <section className="stats">
          <Stat value={stats.donors} label="registered donors" />
          <Stat value={stats.donations} label="donations recorded" />
          <Stat value={stats.hospitals} label="verified hospitals" />
          <Stat value={stats.open} label="open requests" />
        </section>
      )}

      <section>
        <h2>Open requests</h2>
        <div className="list">
          {open.length === 0 && <p className="empty">No open requests right now.</p>}
          {open.map((r) => (
            <article key={r.id} className={'row' + (r.urgency === 'Critical' ? ' critical' : '')}>
              <Group g={r.group} />
              <div className="grow">
                <strong>{r.hospitalName}</strong>
                <span>{r.units} unit(s) needed</span>
              </div>
              <Tag>{r.urgency}</Tag>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2>How a request travels</h2>
        <ol className="steps">
          <li><strong>Hospital asks</strong><span>A verified hospital posts the group, units and urgency.</span></li>
          <li><strong>Donors are matched</strong><span>Only compatible, rested and available donors within 25 km.</span></li>
          <li><strong>Donor accepts</strong><span>The phone number is shared with that hospital only then.</span></li>
          <li><strong>Donation is recorded</strong><span>The donor's rest period starts and a certificate is issued.</span></li>
        </ol>
      </section>
    </>
  );
}
