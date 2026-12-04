-- =====================================================================
-- Collabo – Grundschema
-- Kanban-Karten (tasks), Chat (messages), Benachrichtigungen (notifications)
-- Ausführen: Supabase SQL Editor ODER `supabase db push`
-- =====================================================================

-- ---------------------------------------------------------------------
-- Profile (1:1 zu auth.users, wird beim Signup automatisch angelegt)
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text not null check (char_length(display_name) between 1 and 50),
  color            text not null default '#6366f1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  telegram_chat_id text,  -- für den späteren Telegram-Bot
  created_at       timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Aufgaben / Kanban-Karten (auch Grundlage für das Gantt-Diagramm)
-- ---------------------------------------------------------------------
create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  status      text not null default 'todo'
              check (status in ('backlog', 'todo', 'in_progress', 'review', 'done')),
  color       text not null default '#64748b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position    double precision not null default 0,  -- Sortierung innerhalb der Spalte
  assignee_id uuid references public.profiles (id) on delete set null,
  start_date  date,
  due_date    date,
  progress    smallint not null default 0 check (progress between 0 and 100),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint tasks_dates_ok check (start_date is null or due_date is null or due_date >= start_date)
);

create index tasks_status_position_idx on public.tasks (status, position);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------
create table public.messages (
  id         bigint generated always as identity primary key,
  user_id    uuid default auth.uid() references public.profiles (id) on delete set null,
  content    text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index messages_created_at_idx on public.messages (created_at desc);

-- ---------------------------------------------------------------------
-- Benachrichtigungen – werden per Trigger befüllt, nie direkt vom Client
-- Später: Database Webhook (INSERT) → Edge Function telegram-notify
-- ---------------------------------------------------------------------
create table public.notifications (
  id               bigint generated always as identity primary key,
  recipient_id     uuid not null references public.profiles (id) on delete cascade,
  actor_id         uuid references public.profiles (id) on delete set null,
  kind             text not null check (kind in ('task_created', 'task_moved', 'task_assigned', 'task_deleted', 'message')),
  task_id          uuid references public.tasks (id) on delete set null,
  message_id       bigint references public.messages (id) on delete cascade,
  body             text not null,
  read_at          timestamptz,
  telegram_sent_at timestamptz,
  created_at       timestamptz not null default now()
);

create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

-- Legt für jeden Nutzer außer dem Auslöser eine Benachrichtigung an.
create function public.notify_others(
  p_actor uuid, p_kind text, p_body text, p_task uuid default null, p_message bigint default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (recipient_id, actor_id, kind, task_id, message_id, body)
  select p.id, p_actor, p_kind, p_task, p_message, p_body
  from public.profiles p
  where p_actor is null or p.id <> p_actor;
$$;

revoke execute on function public.notify_others(uuid, text, text, uuid, bigint) from public, anon, authenticated;

create function public.status_label(s text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case s
    when 'backlog' then 'Backlog'
    when 'todo' then 'To Do'
    when 'in_progress' then 'In Arbeit'
    when 'review' then 'Review'
    when 'done' then 'Erledigt'
    else s
  end;
$$;

create function public.actor_name(p_actor uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select display_name from public.profiles where id = p_actor), 'Jemand');
$$;

create function public.on_task_change()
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
      format('%s hat die Karte „%s“ in %s angelegt', v_name, new.title, public.status_label(new.status)), new.id);
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      perform public.notify_others(v_actor, 'task_moved',
        format('%s hat „%s“ nach %s verschoben', v_name, new.title, public.status_label(new.status)), new.id);
    end if;
    if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null then
      perform public.notify_others(v_actor, 'task_assigned',
        format('%s hat „%s“ %s zugewiesen', v_name, new.title, public.actor_name(new.assignee_id)), new.id);
    end if;
  elsif tg_op = 'DELETE' then
    perform public.notify_others(v_actor, 'task_deleted',
      format('%s hat die Karte „%s“ gelöscht', v_name, old.title));
    return old;
  end if;
  return new;
end;
$$;

create trigger tasks_notify
  after insert or update or delete on public.tasks
  for each row execute function public.on_task_change();

create function public.on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.notify_others(new.user_id, 'message',
    format('%s: %s', public.actor_name(new.user_id),
           case when char_length(new.content) > 200 then left(new.content, 200) || '…' else new.content end),
    null, new.id);
  return new;
end;
$$;

create trigger messages_notify
  after insert on public.messages
  for each row execute function public.on_message_insert();

-- ---------------------------------------------------------------------
-- Row Level Security
-- Alle angemeldeten Nutzer sind Teammitglieder. Nach der Registrierung
-- beider Personen sollte "Allow new users to sign up" deaktiviert werden!
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.tasks         enable row level security;
alter table public.messages      enable row level security;
alter table public.notifications enable row level security;

create policy "profiles: lesen" on public.profiles
  for select to authenticated using (true);
create policy "profiles: eigenes bearbeiten" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "tasks: lesen" on public.tasks
  for select to authenticated using (true);
create policy "tasks: anlegen" on public.tasks
  for insert to authenticated with check (true);
create policy "tasks: bearbeiten" on public.tasks
  for update to authenticated using (true) with check (true);
create policy "tasks: löschen" on public.tasks
  for delete to authenticated using (true);

create policy "messages: lesen" on public.messages
  for select to authenticated using (true);
create policy "messages: schreiben" on public.messages
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "messages: eigene löschen" on public.messages
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "notifications: eigene lesen" on public.notifications
  for select to authenticated using (recipient_id = (select auth.uid()));
create policy "notifications: eigene als gelesen markieren" on public.notifications
  for update to authenticated using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

-- Explizite Rechte (neuere Supabase-Projekte vergeben diese nicht mehr automatisch)
revoke all on public.profiles, public.tasks, public.messages, public.notifications from anon;
grant select, update                 on public.profiles      to authenticated;
grant select, insert, update, delete on public.tasks         to authenticated;
grant select, insert, delete         on public.messages      to authenticated;
grant select                         on public.notifications to authenticated;
-- Clients dürfen bei Benachrichtigungen nur read_at ändern
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Hilfs-/Triggerfunktionen nicht per RPC aufrufbar machen
revoke execute on function public.actor_name(uuid), public.status_label(text),
  public.handle_new_user(), public.on_task_change(), public.on_message_insert(), public.set_updated_at()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.profiles, public.tasks, public.messages, public.notifications;
