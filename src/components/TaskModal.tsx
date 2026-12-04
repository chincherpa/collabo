import { useState, type FormEvent } from 'react';
import { CARD_COLORS, STATUSES, type Profile, type Status, type TaskDraft } from '../lib/types';
import { fmtRelative } from '../lib/dates';
import Modal from './Modal';

interface Props {
  task: TaskDraft;
  profiles: Profile[];
  onClose: () => void;
  onSave: (draft: TaskDraft) => void;
  onDelete: (id: string) => void;
}

export default function TaskModal({ task, profiles, onClose, onSave, onDelete }: Props) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [status, setStatus] = useState<Status>(task.status);
  const [color, setColor] = useState(task.color ?? CARD_COLORS[0].value);
  const [assignee, setAssignee] = useState(task.assignee_id ?? '');
  const [start, setStart] = useState(task.start_date ?? '');
  const [due, setDue] = useState(task.due_date ?? '');
  const [progress, setProgress] = useState(task.progress ?? 0);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError('Titel fehlt.');
    if (start && due && due < start) return setError('Das Enddatum liegt vor dem Startdatum.');
    onSave({
      ...(task.id ? { id: task.id } : {}),
      title: title.trim(),
      description,
      status,
      color,
      assignee_id: assignee || null,
      start_date: start || null,
      due_date: due || null,
      progress,
    });
  };

  return (
    <Modal title={task.id ? 'Karte bearbeiten' : 'Neue Karte'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          Titel
          <input autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Beschreibung
          <textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="row">
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Zuständig
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">– niemand –</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field">
          <span>Farbe</span>
          <div className="swatches">
            {CARD_COLORS.map((c) => (
              <button
                type="button"
                key={c.value}
                className={color === c.value ? 'swatch active' : 'swatch'}
                style={{ background: c.value }}
                title={c.name}
                onClick={() => setColor(c.value)}
              />
            ))}
          </div>
        </div>
        <div className="row">
          <label>
            Start
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Ende
            <input type="date" value={due} min={start || undefined} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label>
            Fortschritt: {progress} %
            <input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(+e.target.value)} />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {task.id && (
            <button
              type="button"
              className="danger"
              onClick={() => confirm(`Karte „${task.title}“ wirklich löschen?`) && onDelete(task.id!)}
            >
              Löschen
            </button>
          )}
          {task.updated_at && <span className="muted small">geändert {fmtRelative(task.updated_at)}</span>}
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button className="primary">Speichern</button>
        </div>
      </form>
    </Modal>
  );
}
