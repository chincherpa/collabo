-- =====================================================================
-- Mindmap / Pinnwand: Pinnwände (boards) mit Kategorien und Notizen
-- board_items.parent_id = null  → Kategorie (Zeile, orange Karte links)
-- board_items.parent_id = <id>  → Notiz in dieser Kategorie
-- =====================================================================

create table public.boards (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 200),
  subtitle   text not null default '' check (char_length(subtitle) <= 200),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.board_items (
  id         uuid primary key default gen_random_uuid(),
  board_id   uuid not null references public.boards (id) on delete cascade,
  parent_id  uuid references public.board_items (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 1000),
  color      text not null default '#bfe6e0' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position   double precision not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint board_items_not_self check (parent_id is distinct from id)
);

create index board_items_board_idx on public.board_items (board_id, parent_id, position);
create index board_items_parent_id_idx on public.board_items (parent_id);
create index board_items_created_by_idx on public.board_items (created_by);
create index boards_created_by_idx on public.boards (created_by);

create trigger boards_set_updated_at
  before update on public.boards
  for each row execute function public.set_updated_at();
create trigger board_items_set_updated_at
  before update on public.board_items
  for each row execute function public.set_updated_at();

alter table public.boards      enable row level security;
alter table public.board_items enable row level security;

create policy "boards: lesen" on public.boards for select to authenticated using (true);
create policy "boards: anlegen" on public.boards for insert to authenticated with check (true);
create policy "boards: bearbeiten" on public.boards for update to authenticated using (true) with check (true);
create policy "boards: löschen" on public.boards for delete to authenticated using (true);

create policy "board_items: lesen" on public.board_items for select to authenticated using (true);
create policy "board_items: anlegen" on public.board_items for insert to authenticated with check (true);
create policy "board_items: bearbeiten" on public.board_items for update to authenticated using (true) with check (true);
create policy "board_items: löschen" on public.board_items for delete to authenticated using (true);

revoke all on public.boards, public.board_items from anon;
grant select, insert, update, delete on public.boards, public.board_items to authenticated;

alter publication supabase_realtime add table public.boards, public.board_items;
