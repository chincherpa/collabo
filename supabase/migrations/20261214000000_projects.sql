-- =====================================================================
-- Mehrere Projekte
-- Karten (tasks), Pinnwände (boards) und Chat (messages) gehören jetzt
-- zu einem Projekt. Bestehende Daten wandern in ein erstes Projekt.
-- Zugriff wie bisher: alle angemeldeten Nutzer sehen alle Projekte.
-- =====================================================================

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 100),
  description text not null default '' check (char_length(description) <= 1000),
  color       text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index projects_created_by_idx on public.projects (created_by);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- project_id an allen projektbezogenen Tabellen
-- ---------------------------------------------------------------------
alter table public.tasks         add column project_id uuid references public.projects (id) on delete cascade;
alter table public.boards        add column project_id uuid references public.projects (id) on delete cascade;
alter table public.messages      add column project_id uuid references public.projects (id) on delete cascade;
alter table public.notifications add column project_id uuid references public.projects (id) on delete cascade;

-- Bestehende Daten in ein erstes Projekt übernehmen (ohne Benachrichtigungen / updated_at-Änderung)
alter table public.tasks disable trigger tasks_notify;
alter table public.tasks disable trigger tasks_set_updated_at;
alter table public.boards disable trigger boards_set_updated_at;

do $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.tasks) or exists (select 1 from public.boards) or exists (select 1 from public.messages) then
    insert into public.projects (name, created_by)
    values (coalesce((select title from public.boards order by created_at limit 1), 'Erstes Projekt'), null)
    returning id into v_id;

    update public.tasks    set project_id = v_id;
    update public.boards   set project_id = v_id;
    update public.messages set project_id = v_id;
    update public.notifications set project_id = v_id where task_id is not null or message_id is not null;
  end if;
end;
$$;

alter table public.tasks enable trigger tasks_notify;
alter table public.tasks enable trigger tasks_set_updated_at;
alter table public.boards enable trigger boards_set_updated_at;

alter table public.tasks    alter column project_id set not null;
alter table public.boards   alter column project_id set not null;
alter table public.messages alter column project_id set not null;

drop index public.tasks_status_position_idx;
create index tasks_project_status_position_idx on public.tasks (project_id, status, position);
create index boards_project_id_idx on public.boards (project_id);
create index messages_project_created_at_idx on public.messages (project_id, created_at desc);
create index notifications_project_id_idx on public.notifications (project_id);

-- ---------------------------------------------------------------------
-- Benachrichtigungen: Projekt mitführen, Projektname im Text
-- ---------------------------------------------------------------------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'task_created', 'task_moved', 'task_assigned', 'task_deleted', 'message', 'project_created', 'project_deleted'
));

drop function public.notify_others(uuid, text, text, uuid, bigint);

create function public.notify_others(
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
  where p_actor is null or p.id <> p_actor;
$$;

create function public.project_name(p_project uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select name from public.projects where id = p_project), '?');
$$;

create or replace function public.on_task_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(auth.uid(), case when tg_op = 'DELETE' then null else new.created_by end);
  v_name  text := public.actor_name(v_actor);
begin
  if tg_op = 'INSERT' then
    perform public.notify_others(v_actor, 'task_created',
      format('[%s] %s hat die Karte „%s“ in %s angelegt',
             public.project_name(new.project_id), v_name, new.title, public.status_label(new.status)),
      new.id, null, new.project_id);
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      perform public.notify_others(v_actor, 'task_moved',
        format('[%s] %s hat „%s“ nach %s verschoben',
               public.project_name(new.project_id), v_name, new.title, public.status_label(new.status)),
        new.id, null, new.project_id);
    end if;
    if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null then
      perform public.notify_others(v_actor, 'task_assigned',
        format('[%s] %s hat „%s“ %s zugewiesen',
               public.project_name(new.project_id), v_name, new.title, public.actor_name(new.assignee_id)),
        new.id, null, new.project_id);
    end if;
  elsif tg_op = 'DELETE' then
    -- Karte wird mit ihrem Projekt gelöscht → keine Einzelmeldungen (das Projekt meldet sich selbst)
    if not exists (select 1 from public.projects where id = old.project_id) then
      return old;
    end if;
    perform public.notify_others(v_actor, 'task_deleted',
      format('[%s] %s hat die Karte „%s“ gelöscht', public.project_name(old.project_id), v_name, old.title),
      null, null, old.project_id);
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_others(new.user_id, 'message',
    format('[%s] %s: %s', public.project_name(new.project_id), public.actor_name(new.user_id),
           case when char_length(new.content) > 200 then left(new.content, 200) || '…' else new.content end),
    null, new.id, new.project_id);
  return new;
end;
$$;

create function public.on_project_change()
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
  perform public.notify_others(v_actor, 'project_deleted',
    format('%s hat das Projekt „%s“ gelöscht', public.actor_name(v_actor), old.name));
  return old;
end;
$$;

create trigger projects_notify
  after insert or delete on public.projects
  for each row execute function public.on_project_change();

revoke execute on function public.notify_others(uuid, text, text, uuid, bigint, uuid),
  public.project_name(uuid), public.on_project_change()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security & Rechte
-- ---------------------------------------------------------------------
alter table public.projects enable row level security;

create policy "projects: lesen" on public.projects for select to authenticated using (true);
create policy "projects: anlegen" on public.projects for insert to authenticated with check (true);
create policy "projects: bearbeiten" on public.projects for update to authenticated using (true) with check (true);
create policy "projects: löschen" on public.projects for delete to authenticated using (true);

revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

alter publication supabase_realtime add table public.projects;
