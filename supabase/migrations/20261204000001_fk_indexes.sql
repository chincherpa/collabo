-- Indizes auf Fremdschlüsseln (Supabase Performance Advisor)
create index messages_user_id_idx on public.messages (user_id);
create index notifications_actor_id_idx on public.notifications (actor_id);
create index notifications_message_id_idx on public.notifications (message_id);
create index notifications_task_id_idx on public.notifications (task_id);
create index tasks_assignee_id_idx on public.tasks (assignee_id);
create index tasks_created_by_idx on public.tasks (created_by);
