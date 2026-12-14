import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Project } from '../lib/types';

interface Props {
  projects: Project[];
  current: Project | undefined;
  /** Ungelesene Benachrichtigungen je Projekt-ID */
  unread: Map<string, number>;
  onSelect: (id: string) => void;
  onNew: () => void;
  onEdit: () => void;
}

export default function ProjectSwitcher({ projects, current, unread, onSelect, onNew, onEdit }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const otherUnread = projects.reduce((sum, p) => (p.id === current?.id ? sum : sum + (unread.get(p.id) ?? 0)), 0);

  return (
    <div className="project-switcher" ref={ref}>
      <button
        className="project-current"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={current?.description || 'Projekt wechseln'}
      >
        <span className="project-dot" style={{ '--c': current?.color ?? 'var(--muted)' } as CSSProperties} />
        <span className="project-name">{current?.name ?? 'Kein Projekt'}</span>
        {otherUnread > 0 && <span className="badge inline">{otherUnread}</span>}
        <span className="caret" aria-hidden>
          ▾
        </span>
      </button>
      {open && (
        <div className="dropdown project-menu" role="menu">
          <div className="dropdown-head">
            <strong>Projekte</strong>
            {current && (
              <button
                className="link"
                onClick={() => {
                  setOpen(false);
                  onEdit();
                }}
              >
                Bearbeiten
              </button>
            )}
          </div>
          <ul>
            {projects.length === 0 && <li className="muted empty">Noch keine Projekte.</li>}
            {projects.map((p) => {
              const n = unread.get(p.id) ?? 0;
              return (
                <li
                  key={p.id}
                  role="menuitemradio"
                  aria-checked={p.id === current?.id}
                  className={p.id === current?.id ? 'active' : ''}
                  onClick={() => {
                    onSelect(p.id);
                    setOpen(false);
                  }}
                >
                  <span className="project-dot" style={{ '--c': p.color } as CSSProperties} />
                  <div className="project-item">
                    <div className="project-name">{p.name}</div>
                    {p.description && <div className="muted small project-desc">{p.description}</div>}
                  </div>
                  {n > 0 && <span className="badge inline">{n}</span>}
                </li>
              );
            })}
          </ul>
          <button
            className="project-new"
            onClick={() => {
              setOpen(false);
              onNew();
            }}
          >
            + Neues Projekt
          </button>
        </div>
      )}
    </div>
  );
}
