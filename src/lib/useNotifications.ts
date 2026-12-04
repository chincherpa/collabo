import { useCallback, useMemo } from 'react';
import { supabase } from './supabase';
import { useLiveTable } from './useLiveTable';
import type { AppNotification } from './types';

export function useNotifications(userId: string, onNew: (n: AppNotification) => void) {
  const { rows, patch } = useLiveTable<AppNotification>('notifications', {
    eq: ['recipient_id', userId],
    orderBy: 'created_at',
    ascending: false,
    limit: 50,
    onInsert: (n) => {
      onNew(n);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Collabo', { body: n.body, tag: `collabo-${n.id}` });
      }
    },
  });

  const items = useMemo(() => [...rows].sort((a, b) => b.id - a.id), [rows]);
  const unread = useMemo(() => items.filter((n) => !n.read_at), [items]);

  const markRead = useCallback(
    async (ids: number[]) => {
      if (!ids.length) return;
      const now = new Date().toISOString();
      ids.forEach((id) => patch(id, { read_at: now }));
      await supabase.from('notifications').update({ read_at: now }).in('id', ids);
    },
    [patch],
  );

  return { items, unread, markRead };
}
