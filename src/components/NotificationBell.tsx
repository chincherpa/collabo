import { useEffect, useRef, useState } from 'react';
import type { AppNotification, Profile } from '../lib/types';
import { fmtRelative } from '../lib/dates';
import Avatar from './Avatar';

interface Props {
  items: AppNotification[];
  unreadCount: number;
  profiles: Map<string, Profile>;
  onOpen: (n: AppNotification) => void;
  onMarkAllRead: () => void;
}

export default function NotificationBell({ items, unreadCount, profiles, onOpen, onMarkAllRead }: Props) {
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState(() =>
    'Notification' in window ? Notification.permission : 'denied',
  );
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-label="Benachrichtigungen">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && <span className="badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="dropdown-head">
            <strong>Benachrichtigungen</strong>
            {unreadCount > 0 && (
              <button className="link" onClick={onMarkAllRead}>
                Alle gelesen
              </button>
            )}
          </div>
          {permission === 'default' && (
            <button
              className="enable-push"
              onClick={() => void Notification.requestPermission().then(setPermission)}
            >
              Desktop-Benachrichtigungen aktivieren
            </button>
          )}
          <ul>
            {items.length === 0 && <li className="muted empty">Noch nichts passiert.</li>}
            {items.map((n) => (
              <li
                key={n.id}
                className={n.read_at ? '' : 'unread'}
                onClick={() => {
                  onOpen(n);
                  setOpen(false);
                }}
              >
                <Avatar profile={n.actor_id ? profiles.get(n.actor_id) : undefined} size={22} />
                <div>
                  <div>{n.body}</div>
                  <div className="muted small">{fmtRelative(n.created_at)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
