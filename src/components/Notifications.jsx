import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { Empty, whenTime } from './ui.jsx';

export default function Notifications() {
  const { notes, actions } = useStore();
  const [perm, setPerm] = useState('Notification' in window ? Notification.permission : 'unsupported');

  return (
    <section>
      <div className="head">
        <h2 className="grow">Live alerts {notes.unread > 0 && <span className="badge">{notes.unread} new</span>}</h2>
        {notes.unread > 0 && <button className="link" onClick={actions.markRead}>Mark all read</button>}
        {perm === 'default' && <button className="link" onClick={() => Notification.requestPermission().then(setPerm)}>Enable desktop alerts</button>}
      </div>
      <div className="list">
        {notes.list.length === 0 && <Empty>Nothing yet. New alerts appear here instantly and by email.</Empty>}
        {notes.list.slice(0, 8).map((n) => (
          <article key={n.id} className={'row' + (n.readAt ? '' : ' unread')}>
            <div className="grow"><strong>{n.title}</strong><span>{n.body}</span></div>
            <span className="hint">{whenTime(n.createdAt)}</span>
          </article>
        ))}
      </div>
    </section>
  );
}
