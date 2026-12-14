import { useState, type CSSProperties } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile, Project, ProjectMember } from '../lib/types';
import Avatar from './Avatar';
import Modal from './Modal';

interface Props {
  profiles: Profile[];
  projects: Project[];
  members: ProjectMember[];
  onAdded: (m: ProjectMember) => void;
  onRemoved: (id: number) => void;
  onClose: () => void;
  onError: (msg: string) => void;
}

/** Admin-Einstellungen: wer sieht welches Projekt */
export default function SettingsModal({ profiles, projects, members, onAdded, onRemoved, onClose, onError }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const memberOf = (projectId: string, userId: string) =>
    members.find((m) => m.project_id === projectId && m.user_id === userId);

  const toggle = async (project: Project, user: Profile) => {
    const key = `${project.id}:${user.id}`;
    setBusy(key);
    const existing = memberOf(project.id, user.id);
    if (existing) {
      const { error } = await supabase.from('project_members').delete().eq('id', existing.id);
      if (error) onError(`Entfernen fehlgeschlagen: ${error.message}`);
      else onRemoved(existing.id);
    } else {
      const { data, error } = await supabase
        .from('project_members')
        .insert({ project_id: project.id, user_id: user.id })
        .select()
        .single();
      if (error) onError(`Hinzufügen fehlgeschlagen: ${error.message}`);
      else onAdded(data as ProjectMember);
    }
    setBusy(null);
  };

  return (
    <Modal title="Einstellungen · Projektzugriff" onClose={onClose}>
      <p className="muted small">
        Haken = Person sieht und bearbeitet das Projekt (Kanban, Gantt, Mindmap, Chat) und bekommt dessen
        Benachrichtigungen. Admins sehen immer alle Projekte.
      </p>
      {projects.length === 0 ? (
        <p className="muted">Noch keine Projekte.</p>
      ) : (
        <div className="access-matrix-wrap">
          <table className="access-matrix">
            <thead>
              <tr>
                <th />
                {projects.map((p) => (
                  <th key={p.id} title={p.description || p.name}>
                    <span className="project-dot" style={{ '--c': p.color } as CSSProperties} />
                    <span className="project-name">{p.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profiles.map((u) => (
                <tr key={u.id}>
                  <th>
                    <Avatar profile={u} size={24} />
                    <span>{u.display_name}</span>
                    {u.is_admin && <span className="tag">Admin</span>}
                  </th>
                  {projects.map((p) => {
                    const key = `${p.id}:${u.id}`;
                    const checked = u.is_admin || !!memberOf(p.id, u.id);
                    return (
                      <td key={p.id}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={u.is_admin || busy === key}
                          title={u.is_admin ? 'Admins haben immer Zugriff' : `${u.display_name} – ${p.name}`}
                          aria-label={`${u.display_name} hat Zugriff auf ${p.name}`}
                          onChange={() => void toggle(p, u)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Neue Personen registrieren sich über die Login-Seite und erscheinen dann hier. Admin-Rechte werden in Supabase vergeben
        (<code>profiles.is_admin</code>).
      </p>
      <div className="modal-actions">
        <span className="spacer" />
        <button className="primary" onClick={onClose}>
          Fertig
        </button>
      </div>
    </Modal>
  );
}
