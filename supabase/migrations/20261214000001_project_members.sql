-- =====================================================================
-- Projekt-Mitglieder & Admin
-- - profiles.is_admin: Admins sehen alle Projekte und verwalten die Mitglieder.
--   Admin-Rechte nur per SQL vergeben:
--     update public.profiles set is_admin = true where id = '<user-uuid>';
-- - project_members: wer welches Projekt sehen/bearbeiten darf.
-- - Karten, Pinnwände, Chat und Benachrichtigungen nur noch für Mitglieder.
-- - Projekte anlegen per RPC create_project (Ersteller wird Mitglied),
--   löschen nur durch Admins.
-- =====================================================================

alter table public.profiles add column is_admin boolean not null default false;

-- Nutzer dürfen ihr eigenes Profil bearbeiten, aber sich nicht selbst zum Admin machen
revoke update on public.profiles from authenticated;
grant update (display_name, color, telegram_chat_id) on public.profiles to authenticated;

create table public.project_members (
  id         bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  added_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create index project_members_user_id_idx on public.project_members (user_id);
create index project_members_added_by_idx on public.project_members (added_by);

-- Bisher hatten alle Zugriff auf alles → alle bestehenden Nutzer werden Mitglied aller bestehenden Projekte
insert into public.project_members (project_id, user_id, added_by)
select pr.id, p.id, null from public.projects pr cross join public.profiles p;

-- ---------------------------------------------------------------------
-- Hilfsfunktionen für RLS (security definer → keine Rekursion in den Policies)
-- ---------------------------------------------------------------------
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select is_admin from public.profiles where id = (select auth.uid())), false);
$$;

create function public.has_project_access(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or exists (select 1 from public.project_members m
                 where m.project_id = p_project and m.user_id = (select auth.uid()));
$$;

create function public.has_board_access(p_board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_project_access((select project_id from public.boards where id = p_board));
$$;

revoke execute on function public.is_admin(), public.has_project_access(uuid), public.has_board_access(uuid) from public, anon;
grant execute on function public.is_admin(), public.has_project_access(uuid), public.has_board_access(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Projekt anlegen: Projekt + Mitgliedschaft des Erstellers in einem Schritt
-- ---------------------------------------------------------------------
create function public.create_project(p_name text, p_description text default '', p_color text default '#6366f1')
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.projects;
begin
  if auth.uid() is null then
    raise exception 'nicht angemeldet';
  end if;
  insert into public.projects (name, description, color, created_by)
  values (p_name, coalesce(p_description, ''), coalesce(p_color, '#6366f1'), auth.uid())
  returning * into v;
  insert into public.project_members (project_id, user_id, added_by) values (v.id, auth.uid(), auth.uid());
  return v;
end;
$$;

revoke execute on function public.create_project(text, text, text) from public, anon;
grant execute on function public.create_project(text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Benachrichtigungen nur an Personen mit Zugriff aufs Projekt
-- ---------------------------------------------------------------------
create or replace function public.notify_others(
  p_actor uuid, p_kind text, p_body text, p_task uuid default null, p_message bigint default null, p_project uuid default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (recipient_id, actor_id, kind, task_id, message_id, project_id, body)
  select p.id, p_actor, p_kind, p_task, p_message, p_project, p_body
  from public.profiles p
  where (p_actor is null or p.id <> p_actor)
    and (p_project is null
         or p.is_admin
         or exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p.id));
$$;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'task_created', 'task_moved', 'task_assigned', 'task_deleted', 'message',
  'project_created', 'project_deleted', 'project_member_added'
));

-- Löschen: vor dem Löschen benachrichtigen, solange die Mitglieder noch bekannt sind
drop trigger projects_notify on public.projects;

create or replace function public.on_project_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(auth.uid(), case when tg_op = 'DELETE' then null else new.created_by end);
begin
  if tg_op = 'INSERT' then
    perform public.notify_others(v_actor, 'project_created',
      format('%s hat das Projekt „%s“ angelegt', public.actor_name(v_actor), new.name), null, null, new.id);
    return new;
  end if;
  -- project_id bleibt leer, sonst würde die Meldung per Kaskade gleich mitgelöscht
  insert into public.notifications (recipient_id, actor_id, kind, body)
  select p.id, v_actor, 'project_deleted', format('%s hat das Projekt „%s“ gelöscht', public.actor_name(v_actor), old.name)
  from public.profiles p
  where (v_actor is null or p.id <> v_actor)
    and (p.is_admin or exists (select 1 from public.project_members m where m.project_id = old.id and m.user_id = p.id));
  return old;
end;
$$;

create trigger projects_notify
  after insert on public.projects
  for each row execute function public.on_project_change();
create trigger projects_notify_delete
  before delete on public.projects
  for each row execute function public.on_project_change();

create function public.on_member_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is distinct from new.user_id then
    insert into public.notifications (recipient_id, actor_id, kind, project_id, body)
    values (new.user_id, v_actor, 'project_member_added', new.project_id,
            format('%s hat dich zum Projekt „%s“ hinzugefügt', public.actor_name(v_actor), public.project_name(new.project_id)));
  end if;
  return new;
end;
$$;

create trigger project_members_notify
  after insert on public.project_members
  for each row execute function public.on_member_added();

revoke execute on function public.on_member_added() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.project_members enable row level security;

create policy "project_members: lesen" on public.project_members
  for select to authenticated using (public.has_project_access(project_id));
create policy "project_members: anlegen (Admin)" on public.project_members
  for insert to authenticated with check (public.is_admin());
create policy "project_members: löschen (Admin)" on public.project_members
  for delete to authenticated using (public.is_admin());

revoke all on public.project_members from anon;
grant select, insert, delete on public.project_members to authenticated;

-- Projekte
drop policy "projects: lesen" on public.projects;
drop policy "projects: anlegen" on public.projects;
drop policy "projects: bearbeiten" on public.projects;
drop policy "projects: löschen" on public.projects;
create policy "projects: lesen" on public.projects
  for select to authenticated using (public.has_project_access(id));
create policy "projects: bearbeiten" on public.projects
  for update to authenticated using (public.has_project_access(id)) with check (public.has_project_access(id));
create policy "projects: löschen (Admin)" on public.projects
  for delete to authenticated using (public.is_admin());
revoke insert on public.projects from authenticated;  -- anlegen nur per create_project()

-- Karten
drop policy "tasks: lesen" on public.tasks;
drop policy "tasks: anlegen" on public.tasks;
drop policy "tasks: bearbeiten" on public.tasks;
drop policy "tasks: löschen" on public.tasks;
create policy "tasks: lesen" on public.tasks
  for select to authenticated using (public.has_project_access(project_id));
create policy "tasks: anlegen" on public.tasks
  for insert to authenticated with check (public.has_project_access(project_id));
create policy "tasks: bearbeiten" on public.tasks
  for update to authenticated using (public.has_project_access(project_id)) with check (public.has_project_access(project_id));
create policy "tasks: löschen" on public.tasks
  for delete to authenticated using (public.has_project_access(project_id));

-- Pinnwände
drop policy "boards: lesen" on public.boards;
drop policy "boards: anlegen" on public.boards;
drop policy "boards: bearbeiten" on public.boards;
drop policy "boards: löschen" on public.boards;
create policy "boards: lesen" on public.boards
  for select to authenticated using (public.has_project_access(project_id));
create policy "boards: anlegen" on public.boards
  for insert to authenticated with check (public.has_project_access(project_id));
create policy "boards: bearbeiten" on public.boards
  for update to authenticated using (public.has_project_access(project_id)) with check (public.has_project_access(project_id));
create policy "boards: löschen" on public.boards
  for delete to authenticated using (public.has_project_access(project_id));

drop policy "board_items: lesen" on public.board_items;
drop policy "board_items: anlegen" on public.board_items;
drop policy "board_items: bearbeiten" on public.board_items;
drop policy "board_items: löschen" on public.board_items;
create policy "board_items: lesen" on public.board_items
  for select to authenticated using (public.has_board_access(board_id));
create policy "board_items: anlegen" on public.board_items
  for insert to authenticated with check (public.has_board_access(board_id));
create policy "board_items: bearbeiten" on public.board_items
  for update to authenticated using (public.has_board_access(board_id)) with check (public.has_board_access(board_id));
create policy "board_items: löschen" on public.board_items
  for delete to authenticated using (public.has_board_access(board_id));

-- Chat
drop policy "messages: lesen" on public.messages;
drop policy "messages: schreiben" on public.messages;
create policy "messages: lesen" on public.messages
  for select to authenticated using (public.has_project_access(project_id));
create policy "messages: schreiben" on public.messages
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_project_access(project_id));

alter publication supabase_realtime add table public.project_members;
