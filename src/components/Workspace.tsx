import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveTable } from '../lib/useLiveTable';
import { useNotifications } from '../lib/useNotifications';
import type { AppNotification, Profile, Project, ProjectMember, Task, TaskDraft } from '../lib/types';
import Avatar from './Avatar';
import Kanban from './Kanban';
import Gantt from './Gantt';
import Chat from './Chat';
import Mindmap from './Mindmap';
import TaskModal from './TaskModal';
import ProfileModal from './ProfileModal';
import NotificationBell from './NotificationBell';
import ProjectSwitcher from './ProjectSwitcher';
import ProjectModal from './ProjectModal';
import SettingsModal from './SettingsModal';

const PROJECT_KEY = 'collabo:project';

type View = 'board' | 'gantt' | 'mindmap' | 'chat';
const VIEWS: { id: View; label: string }[] = [
  { id: 'board', label: 'Kanban' },
  { id: 'gantt', label: 'Gantt' },
  { id: 'mindmap', label: 'Mindmap' },
  { id: 'chat', label: 'Chat' },
];

interface Toast {
  id: number;
  text: string;
  error?: boolean;
}

export default function Workspace({ userId }: { userId: string }) {
  const [view, setView] = useState<View>(() => (localStorage.getItem('collabo:view') as View) || 'board');
  const [editing, setEditing] = useState<TaskDraft | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  /** 'new' → neues Projekt, 'edit' → aktuelles bearbeiten */
  const [projectModal, setProjectModal] = useState<'new' | 'edit' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    localStorage.setItem('collabo:view', view);
  }, [view]);

  const toast = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, error }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 7000 : 4000);
  }, []);

  const profilesTable = useLiveTable<Profile>('profiles', { orderBy: 'display_name' });
  const profiles = useMemo(() => new Map(profilesTable.rows.map((p) => [p.id, p])), [profilesTable.rows]);
  const me = profiles.get(userId);
  const isAdmin = !!me?.is_admin;

  // ---------------------------------------------------------------- Projekte
  const projectsTable = useLiveTable<Project>('projects', { orderBy: 'created_at' });
  // Mitgliedschaften (RLS: eigene Projekte; Admin: alle). Jede Änderung kann die sichtbaren Projekte ändern.
  const membersTable = useLiveTable<ProjectMember>('project_members', { onChange: projectsTable.reload });
  const [projectId, setProjectId] = useState<string | null>(() => localStorage.getItem(PROJECT_KEY));
  const project = projectsTable.rows.find((p) => p.id === projectId) ?? projectsTable.rows[0];
  useEffect(() => {
    if (project) localStorage.setItem(PROJECT_KEY, project.id);
  }, [project]);

  // Wer im aktuellen Projekt Karten zugewiesen bekommen kann
  const projectPeople = useMemo(
    () =>
      profilesTable.rows.filter(
        (p) => p.is_admin || membersTable.rows.some((m) => m.project_id === project?.id && m.user_id === p.id),
      ),
    [profilesTable.rows, membersTable.rows, project?.id],
  );

  const tasksTable = useLiveTable<Task>('tasks', {
    orderBy: 'position',
    eq: ['project_id', project?.id ?? ''],
    enabled: !!project,
  });

  const notifications = useNotifications(userId, (n) => {
    // Chat-Nachrichten nicht toasten, wenn der Chat dieses Projekts gerade offen ist
    if (!(n.kind === 'message' && view === 'chat' && n.project_id === project?.id && !document.hidden)) toast(n.body);
  });
  const unreadMessages = notifications.unread.filter((n) => n.kind === 'message' && n.project_id === project?.id);
  const unreadByProject = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notifications.unread) if (n.project_id) m.set(n.project_id, (m.get(n.project_id) ?? 0) + 1);
    return m;
  }, [notifications.unread]);

  // Chat offen → Chat-Benachrichtigungen als gelesen markieren
  const unreadMessageIds = unreadMessages.map((n) => n.id).join(',');
  useEffect(() => {
    if (view === 'chat' && unreadMessageIds) void notifications.markRead(unreadMessageIds.split(',').map(Number));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, unreadMessageIds]);

  useEffect(() => {
    const n = notifications.unread.length;
    document.title = n ? `(${n}) Collabo` : 'Collabo';
  }, [notifications.unread.length]);

  // ---------------------------------------------------------------- Tasks
  const { rows: tasks, patch, upsert, remove } = tasksTable;

  const endPosition = useCallback(
    (status: Task['status'], exceptId?: string) =>
      tasks.filter((t) => t.status === status && t.id !== exceptId).reduce((m, t) => Math.max(m, t.position), 0) + 1000,
    [tasks],
  );

  /** Legt eine Karte an (ohne id) oder speichert sie (mit id). */
  const saveTask = useCallback(
    async (draft: TaskDraft) => {
      const { id, created_at: _c, updated_at: _u, created_by: _b, ...fields } = draft;
      const existing = id ? tasks.find((t) => t.id === id) : undefined;
      // Neue Karte bzw. Spaltenwechsel über den Dialog → ans Ende der Spalte
      if (!existing ? fields.position === undefined : existing.status !== fields.status) {
        fields.position = endPosition(fields.status, id);
      }
      if (id) {
        patch(id, fields);
        const { error } = await supabase.from('tasks').update(fields).eq('id', id);
        if (error) toast(`Speichern fehlgeschlagen: ${error.message}`, true);
      } else {
        if (!project) return toast('Kein Projekt ausgewählt.', true);
        const { data, error } = await supabase
          .from('tasks')
          .insert({ ...fields, project_id: project.id })
          .select()
          .single();
        if (error) toast(`Anlegen fehlgeschlagen: ${error.message}`, true);
        else upsert(data as Task);
      }
    },
    [tasks, project, endPosition, patch, upsert, toast],
  );

  const patchTask = useCallback(
    async (id: string, changes: Partial<Task>) => {
      patch(id, changes);
      const { error } = await supabase.from('tasks').update(changes).eq('id', id);
      if (error) toast(`Speichern fehlgeschlagen: ${error.message}`, true);
    },
    [patch, toast],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      remove(id);
      const { error } = await supabase.from('tasks').delete().eq('id', id);
      if (error) toast(`Löschen fehlgeschlagen: ${error.message}`, true);
    },
    [remove, toast],
  );

  const openNotification = async (n: AppNotification) => {
    void notifications.markRead([n.id]);
    if (n.project_id && projectsTable.rows.some((p) => p.id === n.project_id)) setProjectId(n.project_id);
    if (n.kind === 'message') return setView('chat');
    if (!n.task_id) return;
    // Karte kann zu einem anderen Projekt gehören, dessen Karten (noch) nicht geladen sind
    const local = tasks.find((t) => t.id === n.task_id);
    if (local) return setEditing(local);
    const { data } = await supabase.from('tasks').select('*').eq('id', n.task_id).maybeSingle();
    if (data) {
      setProjectId((data as Task).project_id);
      if (view !== 'board' && view !== 'gantt') setView('board');
      setEditing(data as Task);
    } else toast('Die Karte gibt es nicht mehr.');
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Collabo</div>
        <ProjectSwitcher
          projects={projectsTable.rows}
          current={project}
          unread={unreadByProject}
          onSelect={setProjectId}
          onNew={() => setProjectModal('new')}
          onEdit={() => setProjectModal('edit')}
        />
        <nav className="tabs">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? 'active' : ''} onClick={() => setView(v.id)}>
              {v.label}
              {v.id === 'chat' && unreadMessages.length > 0 && <span className="badge inline">{unreadMessages.length}</span>}
            </button>
          ))}
        </nav>
        <div className="topbar-right">
          <NotificationBell
            items={notifications.items}
            unreadCount={notifications.unread.length}
            profiles={profiles}
            onOpen={(n) => void openNotification(n)}
            onMarkAllRead={() => void notifications.markRead(notifications.unread.map((n) => n.id))}
          />
          {isAdmin && (
            <button className="icon-btn" onClick={() => setSettingsOpen(true)} title="Einstellungen" aria-label="Einstellungen">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          )}
          <button className="me" onClick={() => setProfileOpen(true)} title="Profil">
            <Avatar profile={me} size={28} />
          </button>
        </div>
      </header>

      {(projectsTable.error || tasksTable.error) && (
        <div className="error banner">Fehler beim Laden: {projectsTable.error || tasksTable.error}</div>
      )}

      {!project ? (
        <main className="view">
          {projectsTable.loading ? (
            <div className="center-page muted">Lade …</div>
          ) : (
            <div className="center-page">
              <div className="panel narrow">
                <h2>Willkommen bei Collabo</h2>
                <p className="muted">
                  Du bist noch keinem Projekt zugeordnet – lege selbst eines an oder lass dich vom Admin hinzufügen. Jedes Projekt hat ein eigenes Kanban-Board,
                  Gantt-Diagramm, eigene Pinnwände und einen eigenen Chat.
                </p>
                <button className="primary" onClick={() => setProjectModal('new')}>
                  Erstes Projekt anlegen
                </button>
              </div>
            </div>
          )}
        </main>
      ) : (
        <main className={`view view-${view}`}>
          {view === 'board' && (
            <Kanban
              tasks={tasks}
              profiles={profiles}
              loading={tasksTable.loading}
              onOpen={setEditing}
              onCreate={(draft) => void saveTask(draft)}
              onNew={(status) => setEditing({ title: '', status })}
              onMove={(id, status, position) => void patchTask(id, { status, position })}
            />
          )}
          {view === 'gantt' && (
            <Gantt
              tasks={tasks}
              profiles={profiles}
              onOpen={setEditing}
              onChangeDates={(id, start_date, due_date) => void patchTask(id, { start_date, due_date })}
            />
          )}
          {view === 'mindmap' && (
            <Mindmap
              key={project.id}
              projectId={project.id}
              onError={(m) => toast(m, true)}
              onInfo={(m) => toast(m)}
              onCreateTask={(draft) => void saveTask(draft)}
            />
          )}
          {view === 'chat' && (
            <Chat key={project.id} projectId={project.id} userId={userId} profiles={profiles} onError={(m) => toast(m, true)} />
          )}
        </main>
      )}

      {editing && (
        <TaskModal
          task={editing}
          profiles={
            // Bisherige Zuständige behalten, auch wenn sie kein Mitglied mehr sind
            editing.assignee_id && !projectPeople.some((p) => p.id === editing.assignee_id) && profiles.get(editing.assignee_id)
              ? [...projectPeople, profiles.get(editing.assignee_id)!]
              : projectPeople
          }
          onClose={() => setEditing(null)}
          onSave={(draft) => {
            void saveTask(draft);
            setEditing(null);
          }}
          onDelete={(id) => {
            void deleteTask(id);
            setEditing(null);
          }}
        />
      )}
      {projectModal && (
        <ProjectModal
          project={projectModal === 'edit' ? project : undefined}
          canDelete={isAdmin}
          onClose={() => setProjectModal(null)}
          onSaved={(p) => {
            projectsTable.upsert(p);
            setProjectId(p.id);
            membersTable.reload();
          }}
          onDeleted={(id) => {
            projectsTable.remove(id);
            setEditing(null);
          }}
          onError={(m) => toast(m, true)}
        />
      )}
      {settingsOpen && isAdmin && (
        <SettingsModal
          profiles={profilesTable.rows}
          projects={projectsTable.rows}
          members={membersTable.rows}
          onAdded={membersTable.upsert}
          onRemoved={membersTable.remove}
          onClose={() => setSettingsOpen(false)}
          onError={(m) => toast(m, true)}
        />
      )}
      {profileOpen && me && (
        <ProfileModal
          profile={me}
          onClose={() => setProfileOpen(false)}
          onSaved={(p) => profilesTable.upsert(p)}
          onError={(m) => toast(m, true)}
        />
      )}

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.error ? 'error' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
