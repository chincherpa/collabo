import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveTable } from '../lib/useLiveTable';
import { useNotifications } from '../lib/useNotifications';
import type { AppNotification, Profile, Task, TaskDraft } from '../lib/types';
import Avatar from './Avatar';
import Kanban from './Kanban';
import Gantt from './Gantt';
import Chat from './Chat';
import Mindmap from './Mindmap';
import TaskModal from './TaskModal';
import ProfileModal from './ProfileModal';
import NotificationBell from './NotificationBell';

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
  const tasksTable = useLiveTable<Task>('tasks', { orderBy: 'position' });
  const profiles = useMemo(() => new Map(profilesTable.rows.map((p) => [p.id, p])), [profilesTable.rows]);
  const me = profiles.get(userId);

  const notifications = useNotifications(userId, (n) => {
    // Chat-Nachrichten nicht toasten, wenn der Chat gerade offen ist
    if (!(n.kind === 'message' && view === 'chat' && !document.hidden)) toast(n.body);
  });
  const unreadMessages = notifications.unread.filter((n) => n.kind === 'message');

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
        const { data, error } = await supabase.from('tasks').insert(fields).select().single();
        if (error) toast(`Anlegen fehlgeschlagen: ${error.message}`, true);
        else upsert(data as Task);
      }
    },
    [tasks, endPosition, patch, upsert, toast],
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

  const openNotification = (n: AppNotification) => {
    void notifications.markRead([n.id]);
    if (n.kind === 'message') return setView('chat');
    const task = n.task_id && tasks.find((t) => t.id === n.task_id);
    if (task) setEditing(task);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Collabo</div>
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
            onOpen={openNotification}
            onMarkAllRead={() => void notifications.markRead(notifications.unread.map((n) => n.id))}
          />
          <button className="me" onClick={() => setProfileOpen(true)} title="Profil">
            <Avatar profile={me} size={28} />
          </button>
        </div>
      </header>

      {tasksTable.error && <div className="error banner">Fehler beim Laden: {tasksTable.error}</div>}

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
          <Mindmap onError={(m) => toast(m, true)} onInfo={(m) => toast(m)} onCreateTask={(draft) => void saveTask(draft)} />
        )}
        {view === 'chat' && <Chat userId={userId} profiles={profiles} onError={(m) => toast(m, true)} />}
      </main>

      {editing && (
        <TaskModal
          task={editing}
          profiles={profilesTable.rows}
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
