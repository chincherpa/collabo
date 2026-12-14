import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { CARD_COLORS, type Project } from '../lib/types';
import Modal from './Modal';

interface Props {
  /** undefined → neues Projekt anlegen */
  project?: Project;
  /** Nur Admins dürfen Projekte löschen */
  canDelete: boolean;
  onClose: () => void;
  onSaved: (p: Project) => void;
  onDeleted: (id: string) => void;
  onError: (msg: string) => void;
}

const DEFAULT_COLOR = '#3b82f6';

export default function ProjectModal({ project, canDelete, onClose, onSaved, onDeleted, onError }: Props) {
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [color, setColor] = useState(project?.color ?? DEFAULT_COLOR);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fields = { name: name.trim(), description: description.trim(), color };
    if (!fields.name) return;
    setBusy(true);
    // Neue Projekte per RPC: legt Projekt und Mitgliedschaft des Erstellers gemeinsam an
    const { data, error } = project
      ? await supabase.from('projects').update(fields).eq('id', project.id).select().single()
      : await supabase
          .rpc('create_project', { p_name: fields.name, p_description: fields.description, p_color: fields.color })
          .single();
    setBusy(false);
    if (error) return onError(`Projekt speichern fehlgeschlagen: ${error.message}`);
    onSaved(data as Project);
    onClose();
  };

  const remove = async () => {
    if (!project) return;
    if (
      !confirm(
        `Projekt „${project.name}“ mit allen Karten, Pinnwänden und Chat-Nachrichten endgültig löschen?\n\nDas lässt sich nicht rückgängig machen.`,
      )
    )
      return;
    setBusy(true);
    const { error } = await supabase.from('projects').delete().eq('id', project.id);
    setBusy(false);
    if (error) return onError(`Projekt löschen fehlgeschlagen: ${error.message}`);
    onDeleted(project.id);
    onClose();
  };

  return (
    <Modal title={project ? 'Projekt bearbeiten' : 'Neues Projekt'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoFocus />
        </label>
        <label>
          Beschreibung <span className="muted small">(optional)</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
        </label>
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
        <div className="modal-actions">
          {project && canDelete && (
            <button type="button" className="danger" onClick={() => void remove()} disabled={busy}>
              Projekt löschen
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button className="primary" disabled={busy || !name.trim()}>
            {project ? 'Speichern' : 'Anlegen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
