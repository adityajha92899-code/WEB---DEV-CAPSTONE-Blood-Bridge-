import { CountUp, Tilt } from './fx.jsx';
export const Group = ({ g, big }) => <span className={'drop' + (big ? ' big' : '')} aria-label={'Blood group ' + g}><b>{g}</b></span>;
export const Tag = ({ children }) => <span className={'tag ' + String(children).toLowerCase()}>{children}</span>;
export const Empty = ({ children }) => <p className="empty">{children}</p>;
export const Field = ({ label, children }) => <label className="field"><span>{label}</span>{children}</label>;
export const Stat = ({ value, label }) => (
  <Tilt className="stat"><strong>{typeof value === 'number' ? <CountUp value={value} /> : value}</strong><span>{label}</span></Tilt>
);
export const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const whenTime = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const Loading = () => <div className="skeleton" role="status" aria-label="Loading"><i /><i /><i /></div>;
export const ErrorNote = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);
