import { useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store.jsx';
import Landing from './pages/Landing.jsx';
import Auth, { ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth.jsx';
import Donor from './pages/Donor.jsx';
import Hospital from './pages/Hospital.jsx';
import Admin from './pages/Admin.jsx';

const PAGES = { donor: Donor, hospital: Hospital, admin: Admin };

function parseHash() {
  const raw = location.hash.slice(1) || '/';
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

function Shell() {
  const { user, booting, actions, toast, notes, live } = useStore();
  const [loc, setLoc] = useState(parseHash);
  useEffect(() => {
    const on = () => { setLoc(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const role = user?.role;
  const route = loc.path;
  let page = <Landing />;
  if (route === '/login' || route === '/register') page = <Auth key={route} mode={route.slice(1)} />;
  else if (route === '/forgot-password') page = <ForgotPassword />;
  else if (route === '/reset-password') page = <ResetPassword token={loc.params.get('token') || ''} />;
  else if (route === '/verify-email') page = <VerifyEmail token={loc.params.get('token') || ''} />;
  else if (route === '/dashboard') {
    const Dash = PAGES[role];
    page = booting ? <p className="empty" role="status">Loading…</p> : Dash ? <Dash /> : <Auth mode="login" />;
  }

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="nav">
        <a href="#/" className="brand"><span className="mark" />BloodBridge</a>
        <nav aria-label="Main navigation">
          {role ? (
            <>
              <span className={'livepill' + (live ? ' on' : '')} title={live ? 'Receiving alerts in real time' : 'Reconnecting…'}><i />{live ? 'Live' : 'Offline'}</span>
              <a href="#/dashboard">Dashboard{notes.unread > 0 && <span className="badge" aria-label={`${notes.unread} unread alerts`}>{notes.unread}</span>}</a>
              <button className="link" onClick={async () => { await actions.logout(); location.hash = '/'; }}>Log out</button>
            </>
          ) : (
            <>
              <a href="#/login">Log in</a>
              <a href="#/register" className="btn small">Join</a>
            </>
          )}
        </nav>
      </header>
      <main id="main-content">
        {user && !user.emailVerified && route === '/dashboard' && (
          <div className="verify-banner" role="status">
            <span>Please verify your email address ({user.email}).</span>
            <button className="btn ghost small" onClick={() => actions.resendVerification()}>Resend verification email</button>
          </div>
        )}
        {page}
      </main>
      <footer>
        <p>In a real emergency, contact a hospital or licensed blood bank. Basic checks here do not replace screening by medical staff.</p>
      </footer>
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
