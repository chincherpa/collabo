-- =====================================================================
-- RLS-Hilfsfunktionen in ein nicht per API erreichbares Schema verschieben
-- (Supabase Security Advisor: security definer functions in exposed schema).
-- Policies referenzieren Funktionen per OID und bleiben gültig.
-- =====================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.is_admin() set schema private;
alter function public.has_project_access(uuid) set schema private;
alter function public.has_board_access(uuid) set schema private;

create or replace function private.has_project_access(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin()
      or exists (select 1 from public.project_members m
                 where m.project_id = p_project and m.user_id = (select auth.uid()));
$$;

create or replace function private.has_board_access(p_board uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_project_access((select project_id from public.boards where id = p_board));
$$;
