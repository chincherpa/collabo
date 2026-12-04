import { useMemo, useState, type CSSProperties, type DragEvent } from 'react';
import { CARD_COLORS, STATUSES, type Profile, type Status, type Task, type TaskDraft } from '../lib/types';
import { fmtShort, toDay, today } from '../lib/dates';
import Avatar from './Avatar';

interface Props {
  tasks: Task[];
  profiles: Map<string, Profile>;
  loading: boolean;
  onOpen: (task: Task) => void;
  onCreate: (draft: TaskDraft) => void;
  onNew: (status: Status) => void;
  onMove: (id: string, status: Status, position: number) => void;
}

/** Ablageziel: vor/nach Karte `overId` oder (overId=null) ans Spaltenende */
interface DropTarget {
  status: Status;
  overId: string | null;
  after: boolean;
}

export default function Kanban({ tasks, profiles, loading, onOpen, onCreate, onNew, onMove }: Props) {
  const [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState<string>('all');
  const [color, setColor] = useState<string>('all');
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [adding, setAdding] = useState<Status | null>(null);
  const [newTitle, setNewTitle] = useState('');

  const columns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = tasks.filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)) &&
        (assignee === 'all' || (assignee === 'none' ? !t.assignee_id : t.assignee_id === assignee)) &&
        (color === 'all' || t.color === color),
    );
    return Object.fromEntries(
      STATUSES.map((s) => [s.id, visible.filter((t) => t.status === s.id).sort((a, b) => a.position - b.position)]),
    ) as Record<Status, Task[]>;
  }, [tasks, query, assignee, color]);

  const endDrag = () => {
    setDragId(null);
    setDrop(null);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!dragId || !drop) return endDrag();
    const dragged = tasks.find((t) => t.id === dragId);
    if (!dragged || drop.overId === dragId) return endDrag();

    const col = columns[drop.status].filter((t) => t.id !== dragId);
    let idx = drop.overId ? col.findIndex((t) => t.id === drop.overId) : col.length;
    if (idx === -1) idx = col.length;
    else if (drop.overId && drop.after) idx += 1;

    const prev = col[idx - 1]?.position;
    const next = col[idx]?.position;
    const position =
      prev === undefined && next === undefined
        ? 1000
        : prev === undefined
          ? next! - 1000
          : next === undefined
            ? prev + 1000
            : (prev + next) / 2;

    if (dragged.status !== drop.status || dragged.position !== position) onMove(dragId, drop.status, position);
    endDrag();
  };

  const submitNew = (status: Status) => {
    const title = newTitle.trim();
    if (title) onCreate({ title, status });
    setNewTitle('');
    setAdding(null);
  };

  const profileList = [...profiles.values()];
  const now = today();

  return (
    <div className="kanban">
      <div className="toolbar">
        <input
          className="search"
          placeholder="Suchen …"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="all">Alle Personen</option>
          <option value="none">Nicht zugewiesen</option>
          {profileList.map((p) => (
            <option key={p.id} value={p.id}>
              {p.display_name}
            </option>
          ))}
        </select>
        <div className="color-filter">
          <button className={color === 'all' ? 'swatch all active' : 'swatch all'} onClick={() => setColor('all')} title="Alle Farben">
            ∗
          </button>
          {CARD_COLORS.map((c) => (
            <button
              key={c.value}
              className={color === c.value ? 'swatch active' : 'swatch'}
              style={{ background: c.value }}
              title={c.name}
              onClick={() => setColor(color === c.value ? 'all' : c.value)}
            />
          ))}
        </div>
        {loading && <span className="muted">Lade …</span>}
      </div>

      <div className="columns">
        {STATUSES.map((s) => {
          const cards = columns[s.id];
          const isEndTarget = drop?.status === s.id && drop.overId === null;
          return (
            <section
              key={s.id}
              className={`column ${drop?.status === s.id ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                // Nur setzen, wenn nicht über einer Karte (die setzt ihr eigenes Ziel)
                if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('cards')) {
                  setDrop({ status: s.id, overId: null, after: false });
                }
              }}
              onDrop={handleDrop}
            >
              <header>
                <span>{s.label}</span>
                <span className="count">{cards.length}</span>
                <button className="icon-btn small" title="Neue Karte (Dialog)" onClick={() => onNew(s.id)}>
                  +
                </button>
              </header>
              <div className="cards">
                {cards.map((t) => {
                  const overdue = t.due_date && t.status !== 'done' && toDay(t.due_date) < now;
                  const dropCls =
                    drop?.overId === t.id && dragId !== t.id ? (drop.after ? 'drop-after' : 'drop-before') : '';
                  return (
                    <article
                      key={t.id}
                      className={`card ${dragId === t.id ? 'dragging' : ''} ${dropCls}`}
                      style={{ '--c': t.color } as CSSProperties}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', t.id);
                        setDragId(t.id);
                      }}
                      onDragEnd={endDrag}
                      onDragOver={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const r = e.currentTarget.getBoundingClientRect();
                        const after = e.clientY > r.top + r.height / 2;
                        if (drop?.overId !== t.id || drop.after !== after) setDrop({ status: s.id, overId: t.id, after });
                      }}
                      onDrop={handleDrop}
                      onClick={() => onOpen(t)}
                    >
                      <div className="card-title">{t.title}</div>
                      {t.description && <div className="card-desc">{t.description.split('\n')[0]}</div>}
                      <div className="card-meta">
                        {(t.start_date || t.due_date) && (
                          <span className={`date ${overdue ? 'overdue' : ''}`}>
                            {t.start_date && fmtShort(t.start_date)}
                            {t.start_date && t.due_date && ' – '}
                            {t.due_date && fmtShort(t.due_date)}
                          </span>
                        )}
                        {t.progress > 0 && (
                          <span className="progress" title={`${t.progress} %`}>
                            <span style={{ width: `${t.progress}%` }} />
                          </span>
                        )}
                        <span className="spacer" />
                        <Avatar profile={t.assignee_id ? profiles.get(t.assignee_id) : undefined} size={22} />
                      </div>
                    </article>
                  );
                })}
                {isEndTarget && <div className="drop-placeholder" />}
              </div>
              {adding === s.id ? (
                <form
                  className="quick-add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitNew(s.id);
                  }}
                >
                  <input
                    autoFocus
                    placeholder="Titel der Karte"
                    value={newTitle}
                    maxLength={200}
                    onChange={(e) => setNewTitle(e.target.value)}
                    onBlur={() => submitNew(s.id)}
                    onKeyDown={(e) => e.key === 'Escape' && (setNewTitle(''), setAdding(null))}
                  />
                </form>
              ) : (
                <button className="add-card" onClick={() => setAdding(s.id)}>
                  + Karte hinzufügen
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
