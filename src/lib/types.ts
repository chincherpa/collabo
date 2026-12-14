export type Status = 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';

export const STATUSES: { id: Status; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Arbeit' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Erledigt' },
];

export const statusLabel = (s: Status) => STATUSES.find((x) => x.id === s)?.label ?? s;

export const CARD_COLORS: { name: string; value: string }[] = [
  { name: 'Grau', value: '#64748b' },
  { name: 'Blau', value: '#3b82f6' },
  { name: 'Türkis', value: '#14b8a6' },
  { name: 'Grün', value: '#22c55e' },
  { name: 'Gelb', value: '#eab308' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Rot', value: '#ef4444' },
  { name: 'Lila', value: '#a855f7' },
  { name: 'Pink', value: '#ec4899' },
];

export interface Profile {
  id: string;
  display_name: string;
  color: string;
  telegram_chat_id: string | null;
  is_admin: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: number;
  project_id: string;
  user_id: string;
  added_by: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: Status;
  color: string;
  position: number;
  assignee_id: string | null;
  start_date: string | null; // YYYY-MM-DD
  due_date: string | null;
  progress: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TaskDraft = Partial<Task> & Pick<Task, 'title' | 'status'>;

export interface Message {
  id: number;
  project_id: string;
  user_id: string | null;
  content: string;
  created_at: string;
}

export interface AppNotification {
  id: number;
  recipient_id: string;
  actor_id: string | null;
  kind: 'task_created' | 'task_moved' | 'task_assigned' | 'task_deleted' | 'message' | 'project_created' | 'project_deleted' | 'project_member_added';
  task_id: string | null;
  project_id: string | null;
  message_id: number | null;
  body: string;
  read_at: string | null;
  created_at: string;
}

// ------------------------------------------------------------ Mindmap / Pinnwand

export const CATEGORY_COLOR = '#f5873b';

export const NOTE_COLORS: { name: string; value: string }[] = [
  { name: 'Hellblau', value: '#bfe6e0' },
  { name: 'Grün', value: '#a9e46f' },
  { name: 'Gelb', value: '#fbe983' },
  { name: 'Rosa', value: '#f9b8c8' },
  { name: 'Lila', value: '#d3c2f5' },
  { name: 'Weiß', value: '#f8f8f4' },
  { name: 'Orange', value: '#f5873b' },
];

export interface Board {
  id: string;
  project_id: string;
  title: string;
  subtitle: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** parent_id = null → Kategorie (Zeile), sonst Notiz in dieser Kategorie */
export interface BoardItem {
  id: string;
  board_id: string;
  parent_id: string | null;
  text: string;
  color: string;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}
